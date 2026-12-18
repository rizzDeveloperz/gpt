const { findUser, getSession, sendJson } = require("../_lib");

async function requireAdmin(req, res) {
  try {
    const session = getSession(req);
    if (!session) {
      sendJson(res, 401, { error: "Masuk sebagai admin atau owner." });
      return null;
    }
    const user = await findUser(session.email);
    if (!user || !["admin", "owner"].includes(user.userStatus)) {
      sendJson(res, 403, { error: "Halaman ini hanya untuk admin dan owner." });
      return null;
    }
    return { email: user.email, userStatus: user.userStatus };
  } catch (error) {
    console.error("Admin access check failed", error.message);
    sendJson(res, 503, { error: "Role akun tidak dapat diverifikasi." });
    return null;
  }
}

module.exports = { requireAdmin };
