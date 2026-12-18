const models = Array.from(document.querySelectorAll("#model-select option"), (option) => option.value);
const promptInput = document.querySelector("#prompt");
const messagesEl = document.querySelector("#messages");
const welcomeEl = document.querySelector("#welcome");
const form = document.querySelector("#chat-form");
const sendButton = document.querySelector("#send-button");
const historyList = document.querySelector("#history-list");
const storageKey = "fadhillahgpt-conversations";
let conversations = loadConversations();
let activeConversation = null;
let loggedInUser = null;

function loadConversations() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function saveConversations() {
  localStorage.setItem(storageKey, JSON.stringify(conversations));
}

function renderHistory() {
  historyList.replaceChildren();
  conversations.forEach((conversation) => {
    const button = document.createElement("button");
    button.className = `history-item${conversation.id === activeConversation ? " active" : ""}`;
    button.textContent = conversation.title || "Percakapan baru";
    button.title = button.textContent;
    button.addEventListener("click", () => openConversation(conversation.id));
    historyList.append(button);
  });
}

function renderMessage(message) {
  const row = document.createElement("article");
  row.className = `message ${message.role}`;
  const body = document.createElement("div");
  body.className = "message-body";
  if (message.role === "assistant") {
    const label = document.createElement("div");
    label.className = "message-role";
    label.textContent = "FadhillahGPT";
    body.append(label);
  }
  const text = document.createElement("div");
  text.textContent = message.content;
  body.append(text);
  row.append(body);
  messagesEl.append(row);
}

function openConversation(id) {
  activeConversation = id;
  messagesEl.replaceChildren();
  const conversation = conversations.find((item) => item.id === id);
  if (conversation) conversation.messages.forEach(renderMessage);
  welcomeEl.hidden = Boolean(conversation && conversation.messages.length);
  renderHistory();
}

function createConversation() {
  const conversation = { id: crypto.randomUUID(), title: "Chat baru", messages: [] };
  conversations.unshift(conversation);
  activeConversation = conversation.id;
  messagesEl.replaceChildren();
  welcomeEl.hidden = false;
  saveConversations();
  renderHistory();
  promptInput.focus();
}

async function loadAccount() {
  try {
    const response = await fetch("/api/auth/me");
    if (response.status === 401) return;
    if (!response.ok) throw new Error("Gagal memverifikasi sesi.");
    const data = await response.json();
    loggedInUser = data.email;
    document.querySelector("#user-email").textContent = loggedInUser;
    document.querySelector("#avatar").textContent = loggedInUser.slice(0, 1).toUpperCase();
    document.querySelector("#account-link").textContent = "Keluar";
    document.querySelector("#account-link").href = "#logout";
    document.querySelector("#top-login").hidden = true;
    document.querySelector("#account-link").addEventListener("click", logout);
  } catch {
    document.querySelector("#user-email").textContent = "Sesi tidak tersedia";
  }
}

async function logout(event) {
  event.preventDefault();
  try {
    const response = await fetch("/api/auth/logout", { method: "POST" });
    if (!response.ok) throw new Error("Logout gagal.");
    window.location.reload();
  } catch {
    document.querySelector("#user-email").textContent = "Gagal keluar";
  }
}

function pushMessage(role, content) {
  const conversation = conversations.find((item) => item.id === activeConversation);
  if (!conversation) return;
  const message = { role, content };
  conversation.messages.push(message);
  if (role === "user" && conversation.title === "Chat baru") {
    conversation.title = content.slice(0, 42) || "Percakapan baru";
  }
  renderMessage(message);
  saveConversations();
  renderHistory();
}

async function sendMessage(content) {
  if (!loggedInUser) {
    window.location.assign("/login");
    return;
  }
  if (!activeConversation) createConversation();
  welcomeEl.hidden = true;
  pushMessage("user", content);
  const conversation = conversations.find((item) => item.id === activeConversation);
  const requestMessages = conversation.messages
    .filter((message) => message.role === "user" || message.role === "assistant")
    .slice(-30);
  sendButton.disabled = true;
  promptInput.disabled = true;
  const waiting = document.createElement("article");
  waiting.className = "message assistant";
  const waitingBody = document.createElement("div");
  waitingBody.className = "message-body thinking-indicator";
  waitingBody.textContent = "Sedang berpikir…";
  waiting.append(waitingBody);
  messagesEl.append(waiting);
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: document.querySelector("#model-select").value, messages: requestMessages }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Permintaan gagal. Coba lagi.");
    waiting.remove();
    const answer = data.reply;
    if (typeof answer !== "string" || !answer.trim()) throw new Error("Model mengembalikan jawaban kosong.");
    pushMessage("assistant", answer);
  } catch (error) {
    waiting.remove();
    const errorRow = document.createElement("article");
    errorRow.className = "message assistant";
    const errorBody = document.createElement("div");
    errorBody.className = "message-body message-error";
    errorBody.textContent = error.message || "Terjadi kesalahan.";
    errorRow.append(errorBody);
    messagesEl.append(errorRow);
  } finally {
    sendButton.disabled = false;
    promptInput.disabled = false;
    promptInput.focus();
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const content = promptInput.value.trim();
  if (!content || sendButton.disabled) return;
  promptInput.value = "";
  promptInput.style.height = "auto";
  sendMessage(content);
});
promptInput.addEventListener("input", () => {
  promptInput.style.height = "auto";
  promptInput.style.height = `${Math.min(promptInput.scrollHeight, 180)}px`;
});
promptInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    form.requestSubmit();
  }
});
document.querySelector("#new-chat").addEventListener("click", createConversation);
document.querySelectorAll(".suggestion").forEach((button) => {
  button.addEventListener("click", () => {
    promptInput.value = button.dataset.prompt;
    form.requestSubmit();
  });
});
document.querySelector("#mobile-menu").addEventListener("click", () => {
  document.querySelector("#sidebar").classList.toggle("open");
});

renderHistory();
if (conversations.length) openConversation(conversations[0].id);
loadAccount();
