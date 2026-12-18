const {
  databaseRequest,
  getSession,
  methodNotAllowed,
  readBody,
  sendJson,
} = require("./_lib");

module.exports = async function handler(req, res) {
  try {
    const session = getSession(req);
    if (!session) return sendJson(res, 401, { error: "Masuk ke akun terlebih dahulu." });

    if (req.method === "GET") {
      const result = await databaseRequest("listConversations", { email: session.email });
      return sendJson(res, 200, { conversations: result.conversations || [] });
    }

    if (req.method === "POST") {
      const body = await readBody(req);
      if (!validConversation(body)) return sendJson(res, 400, { error: "Data percakapan tidak valid." });
      await databaseRequest("saveConversation", {
        email: session.email,
        conversationId: body.conversationId,
        title: body.title,
        message: body.message,
      });
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === "DELETE") {
      const body = await readBody(req);
      if (typeof body.conversationId !== "string") {
        return sendJson(res, 400, { error: "ID percakapan tidak valid." });
      }
      await databaseRequest("deleteConversation", {
        email: session.email,
        conversationId: body.conversationId,
      });
      return sendJson(res, 200, { ok: true });
    }

    return methodNotAllowed(res, ["GET", "POST", "DELETE"]);
  } catch (error) {
    console.error("Conversation request failed", error.message);
    const status = error.code === "FORBIDDEN"
      ? 403
      : error.code === "UNAUTHORIZED"
        ? 401
        : error.code && error.code.startsWith("INVALID_")
          ? 400
          : error.code === "NOT_CONFIGURED"
            ? 503
            : 500;
    return sendJson(res, status, { error: error.publicMessage || "Riwayat percakapan gagal disinkronkan." });
  }
};

function validConversation(body) {
  if (
    !body
    || typeof body.conversationId !== "string"
    || !/^[a-zA-Z0-9_-]{8,80}$/.test(body.conversationId)
    || typeof body.title !== "string"
    || !body.title.trim()
    || body.title.length > 60
  ) return false;
  if (body.message === undefined) return true;
  return Boolean(
    body.message
    && typeof body.message.id === "string"
    && /^[a-zA-Z0-9_-]{8,80}$/.test(body.message.id)
    && ["user", "assistant"].includes(body.message.role)
    && typeof body.message.content === "string"
    && body.message.content.length <= 12000
  );
}
