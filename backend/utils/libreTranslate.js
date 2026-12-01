// ==========================================
// LIBRETRANSLATE CLIENT (self-hosted)
// ==========================================
// English -> supported locales via a self-hosted LibreTranslate instance
// (Argos Translate models). Koi paid API nahi — sirf ek local/own-server
// service jo `LIBRETRANSLATE_URL` par chal rahi hai.
//
// Why a client instead of calling the provider inline:
//   • Argos/LibreTranslate CPU-bound hai — parallel requests se queue khud
//     lambi ho jaati hai. Is liye calls ek serial queue se jaati hain.
//   • Rate limit (429) / network hiccup par retry-with-backoff chahiye.
//   • Service down ho to THROW karke caller ko English fallback karne dena
//     hai — is liye hard failure nahi, balki `null` return hota hai.
//
// All bridge/client configuration is required from backend/.env.

const log = require("./logger");

function requiredEnv(name, { allowEmpty = false } = {}) {
  if (process.env[name] === undefined || (!allowEmpty && !String(process.env[name]).trim())) {
    throw new Error(`Missing ${name} in backend/.env`);
  }
  return String(process.env[name]).trim();
}

function positiveIntegerEnv(name) {
  const value = Number(requiredEnv(name));
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} in backend/.env must be a positive integer`);
  }
  return value;
}

const API_URL = requiredEnv("LIBRETRANSLATE_URL").replace(/\/+$/, "");
const API_KEY = requiredEnv("LIBRETRANSLATE_API_KEY", { allowEmpty: true });
const TIMEOUT_MS = positiveIntegerEnv("TRANSLATE_TIMEOUT_MS");
const MAX_RETRIES = positiveIntegerEnv("TRANSLATE_MAX_RETRIES");
const BATCH_SIZE = positiveIntegerEnv("TRANSLATE_BATCH_SIZE");
const RETRY_BASE_DELAY_MS = positiveIntegerEnv("TRANSLATE_RETRY_BASE_DELAY_MS");
const SOURCE_LANG = requiredEnv("TRANSLATE_SOURCE_LANG").toLowerCase();
const TARGET_LOCALES = [...new Set(
  requiredEnv("TRANSLATE_TARGET_LOCALES")
    .split(",")
    .map((locale) => locale.trim().toLowerCase())
    .filter(Boolean)
)];
if (!TARGET_LOCALES.length) {
  throw new Error("TRANSLATE_TARGET_LOCALES in backend/.env must list at least one language");
}

// ✅ Serial queue — ek waqt me sirf ek request jaari ho.
let queue = Promise.resolve();

function enqueue(task) {
  const result = queue.then(task, task);
  // Chain ko resolve/reject dono par safal rakhte hain taake ek failed task
  // baad ke saare tasks ko block na kar de.
  queue = result.then(
    () => {},
    () => {}
  );
  return result;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* ── Insaan ke padhne layak errors ──
   Pehle raw Node message log hota tha ("Unexpected token '<', "<!DOCTYPE "... is not valid JSON")
   jis se pata nahi chalta tha ke asal masla kya hai. Ab har failure ek saaf jumla hai. */
class TranslateError extends Error {}

const NETWORK_REASONS = {
  ECONNREFUSED: "nothing is running at this address (connection refused)",
  ENOTFOUND: "this host name could not be found (check the URL)",
  EAI_AGAIN: "this host name could not be looked up (DNS / internet problem)",
  ETIMEDOUT: "the server did not respond (connection timed out)",
  UND_ERR_CONNECT_TIMEOUT: "the server did not respond (connection timed out)",
  ECONNRESET: "the server closed the connection",
  CERT_HAS_EXPIRED: "the server's HTTPS certificate has expired",
};

function readableReason(error) {
  if (error instanceof TranslateError) return error.message;
  if (error?.name === "AbortError") return `no answer within ${Math.round(TIMEOUT_MS / 1000)}s (service too slow or stuck)`;
  const code = error?.cause?.code || error?.code;
  if (code && NETWORK_REASONS[code]) return NETWORK_REASONS[code];
  if (code) return `network error (${code})`;
  return error?.message || "unknown error";
}

/** Response ko JSON ki tarah padho — HTML / khali / toota hua ho to saaf wajah ke saath TranslateError */
async function readJson(response) {
  const text = await response.text().catch(() => "");
  const trimmed = text.trim();
  if (/^</.test(trimmed)) {
    throw new TranslateError(
      `got a web page (HTML, HTTP ${response.status}) instead of a translation — this URL is not a working LibreTranslate API`
    );
  }
  if (!trimmed) throw new TranslateError(`got an empty reply (HTTP ${response.status})`);
  try {
    return JSON.parse(trimmed);
  } catch {
    throw new TranslateError(`got a reply that is not JSON (HTTP ${response.status}): ${trimmed.slice(0, 80)}`);
  }
}

// Same wajah har batch par log na ho (spam) — ek hi wajah 5 minute me ek baar
const lastLogged = new Map();
function logFailure(reason, count, target) {
  const now = Date.now();
  if (now - (lastLogged.get(reason) || 0) < 5 * 60 * 1000) return;
  lastLogged.set(reason, now);
  log.error(
    `[translation] Could not translate ${count} text(s) to "${target}": ${reason}. ` +
      `Service URL: ${API_URL}. Shoppers see English until this is fixed (similar errors are hidden for 5 minutes).`
  );
}

/** Configured hai? Nahi to translation silently skip ho jaati hai. */
function isEnabled() {
  return Boolean(API_URL);
}

// ⚠️ Project ka `logger` mute hai (saare logs band), jiski wajah se translation
// fail hone par KISI ko pata hi nahi chalta tha — UI par English dikhta rehta
// aur pata hi nahi chalta ke service chalu nahi hai. Ye ek misconfiguration hai,
// routine log nahi — is liye console par ek baar zaroor dikhate hain (per
// process, taake har request par spam na ho).
let warnedUnreachable = false;

function warnUnreachableOnce(reason) {
  if (warnedUnreachable) return;
  warnedUnreachable = true;
  console.warn(
    `\n\x1b[33m⚠️  [translation] LibreTranslate reachable nahi hai (${reason})\x1b[0m\n` +
      `    URL: ${API_URL || "(set nahi hai)"}\n` +
      `    Urdu abhi English fallback dikha raha hoga. Fix:\n` +
      `      1. Local translation bridge chalao: npm run argos:serve\n` +
      `      2. backend/.env me bridge URL/port aur Argos settings check karo\n` +
      `      3. ` + "`npm run backfill:translations`" + ` chalao\n` +
      `    Check: ` + "`npm run translation:check`" + `\n`
  );
}

/**
 * Ek batch translate karo.
 * @param {string[]} texts
 * @param {string} target
 * @returns {Promise<string[]|null>} translated texts, ya `null` agar service
 *          available nahi thi / fail hui. `null` ka matlab hai "English hi
 *          rakho" — is liye caller ko isko fail se alag treat karna chahiye.
 */
async function translateBatch(texts, target = TARGET_LOCALES[0]) {
  const batch = texts.map((t) => String(t ?? "").trim()).filter(Boolean);
  if (!batch.length) return [];

  if (!isEnabled()) {
    log.warn("[libreTranslate] LIBRETRANSLATE_URL set nahi — translation skip");
    warnUnreachableOnce("LIBRETRANSLATE_URL is not set");
    return null;
  }

  try {
    // Poori list ek sath nahi bhejte — `BATCH_SIZE` ke chunks me, aur har
    // chunk retry-aware hai. Saare chunks ek hi serial queue se guzarte hain.
    return await enqueue(async () => {
      const out = [];
      for (let i = 0; i < batch.length; i += BATCH_SIZE) {
        const slice = batch.slice(i, i + BATCH_SIZE);
        out.push(...(await requestWithRetry(slice, target)));
      }
      return out;
    });
  } catch (error) {
    // Service down / unreachable — caller English par fall back karega.
    const reason = readableReason(error);
    logFailure(reason, batch.length, target);
    warnUnreachableOnce(reason);
    return null;
  }
}

async function requestWithRetry(batch, target) {
  let lastError = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (attempt > 0) {
      // Exponential backoff: 1s, 2s, 4s ...
      await sleep(RETRY_BASE_DELAY_MS * 2 ** (attempt - 1));
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

    try {
      const payload = {
        q: batch,
        source: SOURCE_LANG,
        target,
        format: "text",
      };
      if (API_KEY) payload.api_key = API_KEY;

      const response = await fetch(`${API_URL}/translate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (response.status === 429 || response.status >= 500) {
        // Rate-limited ya server-side hiccup → retry worth hai.
        lastError = new TranslateError(
          response.status === 429
            ? "the service is rate-limiting us (HTTP 429, too many requests)"
            : `the service had an internal error (HTTP ${response.status})`
        );
        continue;
      }

      if (!response.ok) {
        // 4xx (bad key, unknown target) — retry se kuch nahi hoga.
        const body = await response.text().catch(() => "");
        const detail = /^s*</.test(body) ? "it answered with a web page, so this URL is probably wrong" : body.slice(0, 160);
        throw new TranslateError(
          response.status === 403 || response.status === 401
            ? `the service refused the request (HTTP ${response.status}) — API key missing or wrong`
            : `the service rejected the request (HTTP ${response.status}): ${detail}`
        );
      }

      const data = await readJson(response);
      const items = Array.isArray(data?.translations) ? data.translations : [];

      // LibreTranslate array input par array deta hai, string input par string.
      const out = items.map((entry) =>
        typeof entry === "string" ? entry : String(entry?.text ?? "")
      );

      if (out.length !== batch.length) {
        throw new TranslateError(
          `the service returned ${out.length} translations for ${batch.length} texts`
        );
      }

      return out;
    } catch (error) {
      lastError = error;
      // HTML / galat URL / bad key — retry se kuch nahi badlega
      if (error instanceof TranslateError) break;
      // Non-retryable (abort par bhi retry karte hain — network hiccup ho
      // sakta hai), lekin MAX_RETRIES ke baad give up.
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError || new TranslateError("the request failed for an unknown reason");
}

/**
 * Instance par `ur` model installed hai ya nahi — backfill script ke preflight
 * ke liye. `{ ok, targets, error }`
 */
async function checkAvailability() {
  if (!isEnabled()) {
    return { ok: false, targets: [], error: "LIBRETRANSLATE_URL is not set" };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const url = API_KEY
      ? `${API_URL}/languages?api_key=${encodeURIComponent(API_KEY)}`
      : `${API_URL}/languages`;
    const response = await fetch(url, { signal: controller.signal });

    if (!response.ok) {
      return { ok: false, targets: [], error: `${API_URL} answered HTTP ${response.status}` };
    }

    const data = await readJson(response);
    const languages = Array.isArray(data) ? data : [];
    const byCode = new Map(languages.map((l) => [String(l.code).toLowerCase(), l]));
    const english = byCode.get(SOURCE_LANG);
    const availableTargets = new Set(
      Array.isArray(english?.targets) ? english.targets : languages.map((l) => l.code)
    );

    // Har CONFIGURED target check karo — sirf `ur` nahi. Pehle yahan sirf Urdu
    // dekha jaata tha, to `ur,ar` me se Arabic missing hone par bhi check "OK"
    // aa jata tha aur backfill chup-chaap fail ho jata tha.
    const missing = TARGET_LOCALES.filter((locale) => !availableTargets.has(locale));

    if (missing.length) {
      return {
        ok: false,
        targets: [...availableTargets],
        error:
          `${SOURCE_LANG} → ${missing.join(", ")} model installed nahi hai ` +
          `(installed: ${[...availableTargets].join(", ") || "none"}). ` +
          "Bridge chalao: `py backend/scripts/argosTranslateServer.py` " +
          "(models `argospm install translate-ur` / `translate-ar` se install hote hain).",
      };
    }

    return {
      ok: true,
      targets: [...availableTargets],
      error: null,
    };
  } catch (error) {
    return { ok: false, targets: [], error: `${API_URL}: ${readableReason(error)}` };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  SOURCE_LANG,
  TARGET_LOCALES,
  BATCH_SIZE,
  isEnabled,
  translateBatch,
  checkAvailability,
};
