const crypto = require("node:crypto");
const { promisify } = require("node:util");

const scrypt = promisify(crypto.scrypt);

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Server belum dikonfigurasi: ${name}`);
  return value;
}

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function methodNotAllowed(res, allowed) {
  res.setHeader("Allow", allowed.join(", "));
  sendJson(res, 405, { error: "Metode tidak didukung." });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    let tooLarge = false;
    req.on("data", (chunk) => {
      if (tooLarge) return;
      data += chunk;
      if (data.length > 32_000) {
        tooLarge = true;
        data = "";
        reject(Object.assign(new Error("Permintaan terlalu besar."), { statusCode: 413 }));
      }
    });
    req.on("end", () => {
      if (tooLarge) return;
      try {
        resolve(JSON.parse(data || "{}"));
      } catch {
        reject(Object.assign(new Error("Format permintaan tidak valid."), { statusCode: 400 }));
      }
    });
    req.on("error", reject);
  });
}

function base64url(value) {
  return Buffer.from(value).toString("base64url");
}

function sign(value, secret) {
  return crypto.createHmac("sha256", secret).update(value).digest("base64url");
}

function sessionCookie(email) {
  const secret = requiredEnv("SESSION_SECRET");
  const payload = base64url(JSON.stringify({ email, expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000 }));
  const value = `${payload}.${sign(payload, secret)}`;
  return `fadhillah_session=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=604800`;
}

function clearSessionCookie() {
  return "fadhillah_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0";
}

function getSession(req) {
  const cookies = (req.headers.cookie || "").split(";").map((part) => part.trim());
  const value = cookies.find((part) => part.startsWith("fadhillah_session="))?.slice("fadhillah_session=".length);
  if (!value) return null;
  const [payload, signature] = value.split(".");
  if (!payload || !signature) return null;
  const expected = Buffer.from(sign(payload, requiredEnv("SESSION_SECRET")));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return null;
  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return session.expiresAt > Date.now() && typeof session.email === "string" ? session : null;
  } catch {
    return null;
  }
}

async function databaseRequest(action, values = {}) {
  const response = await fetch(requiredEnv("GAS_WEB_APP_URL"), {
    method: "POST",
    redirect: "follow",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action,
      sharedSecret: requiredEnv("GAS_SHARED_SECRET"),
      ...values,
    }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result || result.ok !== true) {
    console.error("Google Apps Script database request failed", response.status, result?.code || "invalid_response");
    const error = new Error(result?.error || "Database Google Sheets tidak dapat diakses.");
<<<<<<< HEAD
    error.publicMessage = result?.error;
    if (result?.code) error.code = result.code;
=======
    if (result?.code === "EMAIL_EXISTS") error.code = "EMAIL_EXISTS";
>>>>>>> b01f7b2e1628ee29a222b637fe58d2ffe487e179
    throw error;
  }
  return result;
}

async function findUser(email) {
  const result = await databaseRequest("findUser", { email });
  return result.user || null;
}

async function createUser(email, passwordHash) {
  const result = await databaseRequest("createUser", { email, passwordHash });
  return result.user;
}

async function hashPassword(password, salt) {
  const actualSalt = salt || crypto.randomBytes(16).toString("hex");
  const derived = await scrypt(password, actualSalt, 64);
  return `${actualSalt}:${derived.toString("hex")}`;
}

async function verifyPassword(password, storedHash) {
  const [salt, expectedHex] = (storedHash || "").split(":");
  if (!salt || !/^[a-f0-9]{128}$/i.test(expectedHex || "")) return false;
  const actual = await scrypt(password, salt, 64);
  return crypto.timingSafeEqual(Buffer.from(expectedHex, "hex"), actual);
}

function validateCredentials(email, password) {
  return typeof email === "string"
    && email.length <= 254
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    && typeof password === "string"
    && password.length >= 10
    && Buffer.byteLength(password, "utf8") <= 1024;
}

module.exports = {
  clearSessionCookie,
  createUser,
<<<<<<< HEAD
  databaseRequest,
=======
>>>>>>> b01f7b2e1628ee29a222b637fe58d2ffe487e179
  findUser,
  getSession,
  hashPassword,
  methodNotAllowed,
  readBody,
  requiredEnv,
  sendJson,
  sessionCookie,
  validateCredentials,
  verifyPassword,
};
