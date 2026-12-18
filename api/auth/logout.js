const { clearSessionCookie, methodNotAllowed, sendJson } = require("../_lib");

module.exports = function handler(req, res) {
  if (req.method !== "POST") return methodNotAllowed(res, ["POST"]);
  res.setHeader("Set-Cookie", clearSessionCookie());
  return sendJson(res, 200, { ok: true });
};
