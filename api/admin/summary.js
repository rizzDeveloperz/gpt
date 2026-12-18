const { databaseRequest, methodNotAllowed, sendJson } = require("../_lib");
const { requireAdmin } = require("./_guard");

module.exports = async function handler(req, res) {
  if (req.method !== "GET") return methodNotAllowed(res, ["GET"]);
  const actor = await requireAdmin(req, res);
  if (!actor) return;
  try {
    const result = await databaseRequest("adminSummary", { actorEmail: actor.email });
    return sendJson(res, 200, { stats: result.stats });
  } catch (error) {
    console.error("Admin summary failed", error.message);
    return sendJson(res, 500, { error: "Ringkasan admin gagal dimuat." });
  }
};
