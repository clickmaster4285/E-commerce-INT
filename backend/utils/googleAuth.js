// ==========================================================
// GOOGLE ID TOKEN VERIFY — admin + customer "Sign in with Google"
// ----------------------------------------------------------
// Token ka payload khud decode karna kaafi NAHI (signature check nahi hota —
// koi bhi { email: "owner@store.com" } likh kar bhej sakta hai). Google ka
// tokeninfo endpoint signature + expiry verify karta hai; phir yahan:
//   aud === GOOGLE_CLIENT_ID · iss Google · exp future · email_verified
// ==========================================================

const log = require("./logger");

const GOOGLE_ISSUERS = new Set(["accounts.google.com", "https://accounts.google.com"]);

class GoogleTokenError extends Error {
  constructor(message = "Invalid Google token", reason = "") {
    super(message);
    this.name = "GoogleTokenError";
    this.reason = reason;
  }
}

// Asli wajah server log me (token khud kabhi log nahi) — sab cases ka message user ko ek hi jata hai
const reject = (reason, message) => {
  log.warn(`Google sign-in rejected: ${reason}`);
  return new GoogleTokenError(message, reason);
};
const tail = (v) => (v ? `…${String(v).slice(-24)}` : "(none)");

/**
 * @param {string} credential Google ID token (GIS button / One Tap)
 * @param {object} [deps] tests: { fetchImpl, clientId, now }
 * @returns {Promise<{ sub: string, email: string, name: string, picture: string }>}
 */
async function verifyGoogleIdToken(credential, deps = {}) {
  const fetchImpl = deps.fetchImpl || fetch;
  const clientId = deps.clientId !== undefined ? deps.clientId : process.env.GOOGLE_CLIENT_ID;
  const nowSeconds = Math.floor((deps.now ? deps.now() : Date.now()) / 1000);

  if (!credential || typeof credential !== "string") throw new GoogleTokenError("Google credential missing");
  if (!clientId) throw new GoogleTokenError("Google sign-in is not configured");

  let payload;
  try {
    const res = await fetchImpl(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw reject(`Google tokeninfo said ${res.status} ${body?.error_description || body?.error || ""}`.trim());
    }
    payload = await res.json();
  } catch (error) {
    throw error instanceof GoogleTokenError ? error : reject(`could not reach Google (${error?.cause?.code || error?.message || "network error"})`);
  }

  if (!payload || payload.aud !== clientId) {
    throw reject(`token is for client ${tail(payload?.aud)} but GOOGLE_CLIENT_ID is ${tail(clientId)}`);
  }
  if (!GOOGLE_ISSUERS.has(payload.iss)) throw reject(`unexpected issuer ${payload.iss}`);
  if (!(Number(payload.exp) > nowSeconds)) {
    throw reject(`token expired (exp ${payload.exp}, server time ${nowSeconds} — check the server clock)`, "Google token has expired");
  }
  if (!(payload.email_verified === true || payload.email_verified === "true")) {
    throw new GoogleTokenError("Google account email is not verified");
  }
  if (!payload.email) throw new GoogleTokenError("Google account did not return an email");

  return {
    sub: String(payload.sub || ""),
    email: String(payload.email).toLowerCase().trim(),
    name: payload.name || "",
    picture: payload.picture || "",
  };
}

module.exports = { verifyGoogleIdToken, GoogleTokenError };
