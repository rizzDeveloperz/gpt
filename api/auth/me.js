const { findUser, getSession, methodNotAllowed, sendJson } = require("../_lib");

module.exports = async function handler(req, res) {
  if (req.method !== "GET") return methodNotAllowed(res, ["GET"]);
  try {
    const session = getSession(req);
    if (!session) return sendJson(res, 401, { error: "Belum masuk." });
    const user = await findUser(session.email);
    if (!user) {
      res.setHeader("Set-Cookie", "fadhillah_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0");
      return sendJson(res, 401, { error: "Akun tidak ditemukan." });
    }
    return sendJson(res, 200, { email: user.email, userStatus: user.userStatus });
  } catch (error) {
    console.error("Session lookup failed", error.message);
    return sendJson(res, error.code === "NOT_CONFIGURED" ? 503 : 500, {
      error: "Sesi atau database belum dapat diverifikasi.",
    });
  }
};
