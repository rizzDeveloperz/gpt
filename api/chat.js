const { getSession, methodNotAllowed, readBody, requiredEnv, sendJson } = require("./_lib");

const allowedModels = new Set([
  "claude-fable-5.2",
  "claude-opus-5.5",
  "gpt-6.2-astra",
  "gpt-6.2-sol",
  "gemini-4-carbon",
  "deepseek-v4.1-flash-1017",
  "qwen4-max",
  "glm-5.4",
  "kimi-k3.1-pro",
  "minimax-m4",
]);

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return methodNotAllowed(res, ["POST"]);
  try {
    if (!getSession(req)) return sendJson(res, 401, { error: "Masuk ke akun terlebih dahulu untuk menggunakan chat." });
    const { model, messages } = await readBody(req);
    const baseUrl = requiredEnv("AI_BASE_URL").replace(/\/+$/, "");
    const apiKey = requiredEnv("AI_API_KEY");
    if (!allowedModels.has(model)) return sendJson(res, 400, { error: "Model tidak tersedia." });
    if (!Array.isArray(messages) || messages.length < 1 || messages.length > 30) {
      return sendJson(res, 400, { error: "Riwayat pesan tidak valid." });
    }
    const cleanMessages = messages.map((message) => {
      if (!message || !["user", "assistant"].includes(message.role) || typeof message.content !== "string") {
        throw Object.assign(new Error("Format pesan tidak valid."), { statusCode: 400 });
      }
      if (message.content.length > 12000) {
        throw Object.assign(new Error("Pesan terlalu panjang."), { statusCode: 400 });
      }
      return { role: message.role, content: message.content };
    });
    const upstream = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ model, messages: cleanMessages, stream: false }),
    });
    const result = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      console.error("AI provider request failed", upstream.status);
      return sendJson(res, upstream.status >= 500 ? 502 : 400, {
        error: result.error?.message || result.message || "Penyedia AI menolak permintaan.",
      });
    }
    const reply = result.choices?.[0]?.message?.content;
    if (typeof reply !== "string") {
      console.error("AI provider returned an unsupported response shape");
      return sendJson(res, 502, { error: "Format jawaban dari penyedia AI tidak dikenali." });
    }
    return sendJson(res, 200, { reply });
  } catch (error) {
    console.error("Chat request failed", error.message);
    return sendJson(res, error.statusCode || 500, {
      error: error.statusCode ? error.message : "Chat gagal. Periksa konfigurasi server atau endpoint AI.",
    });
  }
};
