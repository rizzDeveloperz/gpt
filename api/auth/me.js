const { getSession, methodNotAllowed, sendJson } = require("../_lib");

module.exports = function handler(req, res) {
  if (req.method !== "GET") return methodNotAllowed(res, ["GET"]);
  try {
    const session = getSession(req);
    if (!session) return sendJson(res, 401, { error: "Belum masuk." });
    return sendJson(res, 200, { email: session.email });
  } catch (error) {
    console.error("Session lookup failed", error.message);
    return sendJson(res, 500, { error: "Konfigurasi sesi server tidak valid." });
  }
};
