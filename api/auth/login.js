const {
  findUser,
  methodNotAllowed,
  readBody,
  sendJson,
  sessionCookie,
  validateCredentials,
  verifyPassword,
} = require("../_lib");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return methodNotAllowed(res, ["POST"]);
  try {
    const { email, password } = await readBody(req);
    if (!validateCredentials(email, password)) return sendJson(res, 400, { error: "Email atau kata sandi tidak valid." });
    const normalizedEmail = email.trim().toLowerCase();
    const user = await findUser(normalizedEmail);
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      return sendJson(res, 401, { error: "Email atau kata sandi salah." });
    }
    res.setHeader("Set-Cookie", sessionCookie(normalizedEmail));
    return sendJson(res, 200, { email: normalizedEmail });
  } catch (error) {
    console.error("Login request failed", error.message);
    return sendJson(res, error.statusCode || 500, { error: error.statusCode ? error.message : "Login gagal. Periksa konfigurasi server." });
  }
};
