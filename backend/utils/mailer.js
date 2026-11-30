// ==========================================================
// MAILER — SMTP config + nodemailer transport + error mapping (optimizeplan.md §6.3)
// ----------------------------------------------------------
// utils/sendEmail.js se nikala gaya taake jobs/email.js aur services/email/* bina
// circular dependency ke transport use kar saken. Behavior pehle jaisa.
// ==========================================================

const dns = require("node:dns");
const net = require("node:net");
const nodemailer = require("nodemailer");

const trimEnv = (value) => String(value || "").trim().replace(/^["']|["']$/g, "");

const getSmtpConfig = () => {
  let host = trimEnv(process.env.SMTP_HOST);
  // Gmail shorthand: SMTP_USER/SMTP_PASS
  const user =  trimEnv(process.env.SMTP_USER);
  const pass = trimEnv(process.env.SMTP_PASS).replace(/\s+/g, "");
  // If only credentials are provided, default to Gmail (smtp.gmail.com:587 STARTTLS)
  if (!host && user && pass) host = "smtp.gmail.com";
  const port = Number(trimEnv(process.env.SMTP_PORT)) || (user && pass ? 587 : NaN);
  const from = trimEnv(process.env.SMTP_FROM) || trimEnv(process.env.EMAIL_FROM);

  // Gmail host sirf env se aata hai (SMTP_HOST) — yahan koi hardcoded default nahi

  // Port 465 = implicit TLS (secure true), 587/25 = STARTTLS (secure false) — sirf env se
  let secure = String(process.env.SMTP_SECURE).toLowerCase();
  if (secure === "true") secure = true;
  else if (secure === "false") secure = false;
  else secure = port === 465;

  return { host, user, pass, port, secure, from };
};

const isSmtpConfigured = () => {
  const { host, user, pass } = getSmtpConfig();
  return Boolean(host && user && pass);
};

// 🌐 SMTP host ka IP OS resolver (dns.lookup → hosts file + Windows DNS cache) se.
// Nodemailer ka apna resolver seedha 8.8.8.8/1.1.1.1 ko A + AAAA query bhejta hai, jo
// kuch networks par drop hoti hai → "DNS lookup for smtp.gmail.com timed out".
// Lookup fail ho to hostname hi wapas — phir nodemailer khud try karega.
const LOOKUP_TIMEOUT_MS = 5000;
const lookupHost = (host) => new Promise((resolve) => {
  if (!host || net.isIP(host)) return resolve(host);
  const timer = setTimeout(() => resolve(host), LOOKUP_TIMEOUT_MS);
  dns.lookup(host, (err, address) => {
    clearTimeout(timer);
    resolve(err || !address ? host : address);
  });
});

let transporter = null;
let cachedKey = "";

// address = host ka resolved IP (optional). IP par connect, lekin TLS/SNI asal hostname se.
const getTransporter = (address) => {
  if (!isSmtpConfigured()) return null;
  const { host, user, pass, port, secure } = getSmtpConfig();
  const connectHost = address || host;
  const key = `${host}|${connectHost}|${port}|${secure}|${user}`;
  if (transporter && cachedKey === key) return transporter;
  const servername = net.isIP(host) ? undefined : host;
  transporter = nodemailer.createTransport({
    host: connectHost,
    port,
    secure,
    ...(servername ? { servername } : {}),
    auth: { user, pass },
    // ✅ Timeouts taake request hang na ho — fail fast aur clear error mile
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
    // ✅ Port 587 par STARTTLS force karo (Gmail/zyada providers ke liye zaroori)
    ...(secure === false && port === 587 ? { requireTLS: true } : {}),
    tls: { minVersion: "TLSv1.2", ...(servername ? { servername } : {}) },
  });
  cachedKey = key;
  return transporter;
};

// Send/verify ke liye: pehle OS se IP resolve, phir usi IP wala transporter
const getReadyTransporter = async () => {
  if (!isSmtpConfigured()) return null;
  return getTransporter(await lookupHost(getSmtpConfig().host));
};

// ✅ Server start / health check par SMTP login verify karne ke liye
const verifySmtpConnection = async () => {
  const mailer = await getReadyTransporter();
  if (!mailer) {
    const error = new Error(
      "SMTP is not configured. Set SMTP_HOST, SMTP_USER, SMTP_PASS in .env.",
    );
    error.code = "SMTP_NOT_CONFIGURED";
    throw error;
  }
  await mailer.verify();
  return true;
};

/**
 * Generic email sender.
 * SMTP error par friendly message ke saath throw karta hai
 * taake API user ko samajh aaye ke asal masla kya hai.
 * @returns {Promise<{delivered: boolean, reason?: string}>}
 */
const toFriendlySmtpError = (error) => {
  const code = String(error?.code || "").toUpperCase();
  const msg = String(error?.message || "");

  if (code === "EAUTH" || /invalid login|username and password|535/i.test(msg)) {
    const err = new Error(
      "Could not send email: SMTP username/password is incorrect. For Gmail, use a 16-character App Password (a normal password will not work).",
    );
    err.statusCode = 500;
    err.cause = error;
    return err;
  }
  if (code === "ESOCKET" || code === "ETIMEDOUT" || code === "ECONNECTION" || /timeout|timed out|connect/i.test(msg)) {
    const err = new Error(
      "Could not connect to the email server. Check SMTP_HOST/PORT and your internet/firewall settings.",
    );
    err.statusCode = 500;
    err.cause = error;
    return err;
  }
  if (code === "EENVELOPE" || /mailbox unavailable|recipient|sender/i.test(msg)) {
    const err = new Error(`Email address was rejected: ${msg.slice(0, 160)}`);
    err.statusCode = 500;
    err.cause = error;
    return err;
  }
  const err = new Error(`Could not send email: ${msg.slice(0, 200) || code || "unknown error"}`);
  err.statusCode = 500;
  err.cause = error;
  return err;
};


module.exports = {
  trimEnv, getSmtpConfig, isSmtpConfigured, getTransporter, getReadyTransporter, verifySmtpConnection, toFriendlySmtpError,
};
