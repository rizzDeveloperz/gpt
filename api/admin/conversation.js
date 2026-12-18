const { databaseRequest, methodNotAllowed, readBody, sendJson } = require("../_lib");
const { requireAdmin } = require("./_guard");

module.exports = async function handler(req, res) {
  if (!["GET", "DELETE"].includes(req.method)) return methodNotAllowed(res, ["GET", "DELETE"]);
  const actor = await requireAdmin(req, res);
  if (!actor) return;

  try {
    if (req.method === "GET") {
      const result = await databaseRequest("adminGetConversation", {
        actorEmail: actor.email,
        conversationId: req.query.id,
      });
      return sendJson(res, 200, { conversation: result.conversation });
    }

    const body = await readBody(req);
    if (typeof body.conversationId !== "string") {
      return sendJson(res, 400, { error: "ID percakapan tidak valid." });
    }
    await databaseRequest("adminDeleteConversation", {
      actorEmail: actor.email,
      conversationId: body.conversationId,
    });
    return sendJson(res, 200, { ok: true });
  } catch (error) {
    console.error("Admin conversation operation failed", error.message);
    const status = error.code === "FORBIDDEN" ? 403 : error.code === "NOT_FOUND" ? 404 : 500;
    return sendJson(res, status, { error: error.publicMessage || "Operasi percakapan gagal." });
  }
};
