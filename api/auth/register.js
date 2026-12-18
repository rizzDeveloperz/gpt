const {
  createUser,
  hashPassword,
  methodNotAllowed,
  readBody,
  sendJson,
  sessionCookie,
  validateCredentials,
} = require("../_lib");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return methodNotAllowed(res, ["POST"]);
  try {
    const { email, password } = await readBody(req);
    if (!validateCredentials(email, password)) {
      return sendJson(res, 400, { error: "Masukkan email valid dan kata sandi minimal 10 karakter." });
    }
    const normalizedEmail = email.trim().toLowerCase();
    const cookie = sessionCookie(normalizedEmail);
    const passwordHash = await hashPassword(password);
    try {
      await createUser(normalizedEmail, passwordHash);
    } catch (error) {
      if (error.code === "EMAIL_EXISTS") return sendJson(res, 409, { error: "Email sudah terdaftar." });
      throw error;
    }
    res.setHeader("Set-Cookie", cookie);
    return sendJson(res, 201, { email: normalizedEmail });
  } catch (error) {
    console.error("Register request failed", error.message);
    return sendJson(res, error.statusCode || 500, { error: error.statusCode ? error.message : "Pendaftaran gagal. Periksa konfigurasi server." });
  }
};
