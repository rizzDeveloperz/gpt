const { databaseRequest, methodNotAllowed, readBody, sendJson } = require("../_lib");
const { requireAdmin } = require("./_guard");

module.exports = async function handler(req, res) {
  if (!["GET", "PATCH", "DELETE"].includes(req.method)) {
    return methodNotAllowed(res, ["GET", "PATCH", "DELETE"]);
  }
  const actor = await requireAdmin(req, res);
  if (!actor) return;

  try {
    if (req.method === "GET") {
      const result = await databaseRequest("adminListUsers", { actorEmail: actor.email });
      return sendJson(res, 200, { users: result.users || [], actorRole: actor.userStatus });
    }

    const body = await readBody(req);
    if (typeof body.email !== "string") return sendJson(res, 400, { error: "Email tidak valid." });

    if (req.method === "PATCH") {
      if (!["user", "admin", "owner"].includes(body.userStatus)) {
        return sendJson(res, 400, { error: "Role tidak valid." });
      }
      const result = await databaseRequest("adminSetUserRole", {
        actorEmail: actor.email,
        email: body.email,
        userStatus: body.userStatus,
      });
      return sendJson(res, 200, { user: result.user });
    }

    await databaseRequest("adminDeleteUser", { actorEmail: actor.email, email: body.email });
    return sendJson(res, 200, { ok: true });
  } catch (error) {
    console.error("Admin user operation failed", error.message);
    const status = error.code === "FORBIDDEN" || error.code === "LAST_OWNER" ? 403 : error.code === "NOT_FOUND" ? 404 : 500;
    return sendJson(res, status, { error: error.publicMessage || "Perubahan pengguna gagal." });
  }
};
