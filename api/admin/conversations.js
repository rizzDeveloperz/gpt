const { databaseRequest, methodNotAllowed, sendJson } = require("../_lib");
const { requireAdmin } = require("./_guard");

module.exports = async function handler(req, res) {
  if (req.method !== "GET") return methodNotAllowed(res, ["GET"]);
  const actor = await requireAdmin(req, res);
  if (!actor) return;
  try {
    const result = await databaseRequest("adminListConversations", { actorEmail: actor.email });
    return sendJson(res, 200, { conversations: result.conversations || [] });
  } catch (error) {
    console.error("Admin conversation list failed", error.message);
    return sendJson(res, 500, { error: "Daftar percakapan gagal dimuat." });
  }
};
