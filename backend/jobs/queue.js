// ==========================================================
// JOBS QUEUE (§6.3) — same API: register / add / whenIdle / size
// In-process queue (BullMQ hata diya). Turant wale jobs setImmediate se,
// delayed + retry (backoff) wale jobs node-cron ticker (har second) se
// chalte hain. Ticker sirf tab chalta hai jab koi delayed job pending ho.
// ==========================================================

const cron = require("node-cron");
const log = require("../utils/logger");

const handlers = new Map();
const localJobs = new Map();
const idleWaiters = [];

const keyOf = (name, jobId) => `${name}:${jobId}`;

let ticker = null;

function notifyIdle() {
  if (localJobs.size) return;
  while (idleWaiters.length) idleWaiters.shift()();
}

// Job apne add() wale tenant context me chale — cron tick ka async context
// us request ka nahi hota, aur tenantScope fail-closed hai.
function captureContext() {
  const { getStoreId, hasContext } = require("../utils/tenantContext");
  const storeId = getStoreId();
  if (storeId) return { storeId };
  if (hasContext()) return { unscoped: true };
  return null;
}

function runInContext(ctx, fn) {
  const { runWithStore, runUnscoped } = require("../utils/tenantContext");
  if (ctx?.storeId) return runWithStore(ctx.storeId, fn);
  if (ctx?.unscoped) return runUnscoped(fn);
  return fn();
}

function hasDelayedJobs() {
  for (const job of localJobs.values()) if (job.runAt) return true;
  return false;
}

function stopTicker() {
  if (!ticker) return;
  try { ticker.stop(); ticker.destroy?.(); } catch { /* ignore */ }
  ticker = null;
}

// Due delayed/retry jobs ko chalao; kuch baqi na ho to ticker band
function tick() {
  const now = Date.now();
  for (const job of localJobs.values()) {
    if (job.runAt && job.runAt <= now) {
      job.runAt = null;
      void runLocal(job);
    }
  }
  if (!hasDelayedJobs()) stopTicker();
}

function ensureTicker() {
  if (ticker) return;
  ticker = cron.schedule("* * * * * *", tick, { name: "jobs-queue-ticker" });
}

function scheduleAt(job, delayMs) {
  job.state = "pending";
  job.runAt = Date.now() + Math.max(0, Number(delayMs) || 0);
  ensureTicker();
}

function register(name, handler) {
  if (typeof handler !== "function") throw new Error("queue.register: handler must be a function");
  handlers.set(name, handler);
}

async function runLocal(job) {
  const handler = handlers.get(job.name);
  job.state = "running";
  job.attemptsMade += 1;
  try {
    if (!handler) throw new Error(`No handler registered for job "${job.name}"`);
    await runInContext(job.ctx, () => handler(job.payload, job));
  } catch (error) {
    if (job.attemptsMade < job.attempts) {
      scheduleAt(job, job.backoffMs * 2 ** (job.attemptsMade - 1));
      return;
    }
    log.error(`[jobs] ${job.name} (${job.jobId}) failed after ${job.attemptsMade} attempt(s):`, error?.message || error);
  }
  if (job.rerun) {
    job.rerun = false;
    job.attemptsMade = 0;
    job.state = "pending";
    setImmediate(() => runLocal(job));
    return;
  }
  localJobs.delete(job.key);
  notifyIdle();
}

/**
 * @param {string} name
 * @param {any} payload
 * @param {{ jobId?: string, attempts?: number, backoffMs?: number, delayMs?: number }} [opts]
 */
async function add(name, payload, opts = {}) {
  const jobId = String(opts.jobId || `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
  const attempts = Math.max(1, Number(opts.attempts) || 1);

  const key = keyOf(name, jobId);
  const existing = localJobs.get(key);
  if (existing) {
    if (existing.state === "running") {
      existing.payload = payload;
      existing.rerun = true;
    }
    return { queued: false, deduped: true, jobId };
  }
  const job = {
    key,
    name,
    jobId,
    payload,
    attempts,
    backoffMs: Math.max(1, Number(opts.backoffMs) || 1000),
    attemptsMade: 0,
    state: "pending",
    rerun: false,
    runAt: null,
    ctx: captureContext(),
  };
  localJobs.set(key, job);
  if (opts.delayMs > 0) scheduleAt(job, opts.delayMs);
  else setImmediate(() => runLocal(job));
  return { queued: true, deduped: false, jobId };
}

function whenIdle() {
  if (!localJobs.size) return Promise.resolve();
  return new Promise((resolve) => idleWaiters.push(resolve));
}

const size = () => localJobs.size;
const _hasHandler = (name) => handlers.has(name);

async function close() {
  stopTicker();
  localJobs.clear();
  notifyIdle();
}

function _reset() {
  stopTicker();
  localJobs.clear();
  handlers.clear();
  notifyIdle();
}

async function ping() {
  return { ok: true, driver: "memory" };
}

module.exports = { register, add, whenIdle, size, close, ping, _hasHandler, _reset };
