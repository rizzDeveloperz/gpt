const identityEl = document.querySelector("#admin-identity");
const roleEl = document.querySelector("#admin-role");
const noticeEl = document.querySelector("#admin-notice");
const usersTable = document.querySelector("#users-table");
const conversationsTable = document.querySelector("#conversations-table");
const conversationDialog = document.querySelector("#conversation-dialog");
let actorRole = "user";
let users = [];
let conversations = [];

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) window.location.assign("/login");
    throw new Error(result.error || "Permintaan gagal.");
  }
  return result;
}

function showNotice(message, failed = false) {
  noticeEl.hidden = !message;
  noticeEl.textContent = message;
  noticeEl.classList.toggle("error", failed);
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("id-ID");
}

function addCell(row, value, className = "") {
  const cell = document.createElement("td");
  cell.textContent = value;
  if (className) cell.className = className;
  row.append(cell);
  return cell;
}

function renderUsers() {
  const query = document.querySelector("#users-search").value.trim().toLowerCase();
  const visibleUsers = users.filter((user) => `${user.email} ${user.userStatus}`.toLowerCase().includes(query));
  usersTable.replaceChildren();

  visibleUsers.forEach((user) => {
    const row = document.createElement("tr");
    addCell(row, user.email, "user-email-cell");
    addCell(row, formatDate(user.createdAt));
    const roleCell = document.createElement("td");
    const roleSelect = document.createElement("select");
    roleSelect.className = "role-select";
    const availableRoles = actorRole === "owner" ? ["user", "admin", "owner"] : ["user", "admin"];
    availableRoles.forEach((role) => {
      const option = document.createElement("option");
      option.value = role;
      option.textContent = role;
      roleSelect.append(option);
    });
    roleSelect.value = user.userStatus;
    roleSelect.disabled = user.userStatus === "owner" && actorRole !== "owner";
    roleSelect.addEventListener("change", () => updateRole(user, roleSelect));
    roleCell.append(roleSelect);
    row.append(roleCell);

    const actions = document.createElement("td");
    const deleteButton = document.createElement("button");
    deleteButton.className = "admin-button danger small";
    deleteButton.type = "button";
    deleteButton.textContent = "Hapus";
    deleteButton.disabled = user.email === identityEl.dataset.email
      || (user.userStatus === "owner" && actorRole !== "owner");
    deleteButton.addEventListener("click", () => deleteUser(user));
    actions.append(deleteButton);
    row.append(actions);
    usersTable.append(row);
  });
  document.querySelector("#users-empty").hidden = visibleUsers.length > 0;
}

function renderConversations() {
  const query = document.querySelector("#conversations-search").value.trim().toLowerCase();
  const visibleConversations = conversations.filter((conversation) =>
    `${conversation.title} ${conversation.email}`.toLowerCase().includes(query));
  conversationsTable.replaceChildren();

  visibleConversations.forEach((conversation) => {
    const row = document.createElement("tr");
    addCell(row, conversation.title || "Percakapan baru", "user-email-cell");
    addCell(row, conversation.email);
    addCell(row, String(conversation.messageCount || 0));
    addCell(row, formatDate(conversation.updatedAt));
    const actions = document.createElement("td");
    const viewButton = document.createElement("button");
    viewButton.className = "admin-button secondary small";
    viewButton.type = "button";
    viewButton.textContent = "Lihat pesan";
    viewButton.addEventListener("click", () => viewConversation(conversation));
    const deleteButton = document.createElement("button");
    deleteButton.className = "admin-button danger small";
    deleteButton.type = "button";
    deleteButton.textContent = "Hapus";
    deleteButton.addEventListener("click", () => deleteConversation(conversation));
    actions.append(viewButton, deleteButton);
    row.append(actions);
    conversationsTable.append(row);
  });
  document.querySelector("#conversations-empty").hidden = visibleConversations.length > 0;
}

async function updateRole(user, select) {
  const nextRole = select.value;
  try {
    await requestJson("/api/admin/users", {
      method: "PATCH",
      body: JSON.stringify({ email: user.email, userStatus: nextRole }),
    });
    user.userStatus = nextRole;
    showNotice(`Role ${user.email} diubah menjadi ${nextRole}.`);
    renderUsers();
    await loadSummary();
  } catch (error) {
    select.value = user.userStatus;
    showNotice(error.message, true);
  }
}

async function deleteUser(user) {
  if (!window.confirm(`Hapus akun ${user.email} beserta semua percakapannya? Tindakan ini tidak dapat dibatalkan.`)) return;
  try {
    await requestJson("/api/admin/users", {
      method: "DELETE",
      body: JSON.stringify({ email: user.email }),
    });
    users = users.filter((item) => item.email !== user.email);
    conversations = conversations.filter((item) => item.email !== user.email);
    renderUsers();
    renderConversations();
    await loadSummary();
    showNotice(`Akun ${user.email} dan datanya telah dihapus.`);
  } catch (error) {
    showNotice(error.message, true);
  }
}

async function viewConversation(conversation) {
  try {
    const result = await requestJson(`/api/admin/conversation?id=${encodeURIComponent(conversation.id)}`);
    document.querySelector("#dialog-title").textContent = result.conversation.title || "Percakapan";
    document.querySelector("#dialog-owner").textContent = result.conversation.email;
    const messages = document.querySelector("#dialog-messages");
    messages.replaceChildren();
    result.conversation.messages.forEach((message) => {
      const article = document.createElement("article");
      article.className = `admin-message ${message.role}`;
      const label = document.createElement("strong");
      label.textContent = message.role === "user" ? "Pengguna" : "FadhillahGPT";
      const content = document.createElement("p");
      content.textContent = message.content;
      article.append(label, content);
      messages.append(article);
    });
    conversationDialog.showModal();
  } catch (error) {
    showNotice(error.message, true);
  }
}

async function deleteConversation(conversation) {
  if (!window.confirm(`Hapus percakapan "${conversation.title}" milik ${conversation.email}?`)) return;
  try {
    await requestJson("/api/admin/conversation", {
      method: "DELETE",
      body: JSON.stringify({ conversationId: conversation.id }),
    });
    conversations = conversations.filter((item) => item.id !== conversation.id);
    renderConversations();
    await loadSummary();
    showNotice("Percakapan telah dihapus.");
  } catch (error) {
    showNotice(error.message, true);
  }
}

async function loadSummary() {
  const result = await requestJson("/api/admin/summary");
  document.querySelector("#stat-users").textContent = result.stats.users;
  document.querySelector("#stat-admins").textContent = `${result.stats.admins} admin · ${result.stats.owners} owner`;
  document.querySelector("#stat-conversations").textContent = result.stats.conversations;
  document.querySelector("#stat-messages").textContent = result.stats.messages;
}

async function loadDashboard() {
  try {
    const account = await requestJson("/api/auth/me");
    if (!["admin", "owner"].includes(account.userStatus)) {
      showNotice("Akses ditolak. Akun Anda belum diberi role admin atau owner di kolom user_status.", true);
      document.querySelector(".admin-main").classList.add("access-denied");
      return;
    }

    actorRole = account.userStatus;
    identityEl.textContent = account.email;
    identityEl.dataset.email = account.email;
    roleEl.textContent = actorRole;
    const [summary, userResult, conversationResult] = await Promise.all([
      requestJson("/api/admin/summary"),
      requestJson("/api/admin/users"),
      requestJson("/api/admin/conversations"),
    ]);
    document.querySelector("#stat-users").textContent = summary.stats.users;
    document.querySelector("#stat-admins").textContent = `${summary.stats.admins} admin · ${summary.stats.owners} owner`;
    document.querySelector("#stat-conversations").textContent = summary.stats.conversations;
    document.querySelector("#stat-messages").textContent = summary.stats.messages;
    users = userResult.users || [];
    conversations = conversationResult.conversations || [];
    renderUsers();
    renderConversations();
  } catch (error) {
    showNotice(error.message || "Dashboard gagal dimuat.", true);
  }
}

document.querySelector("#users-tab").addEventListener("click", () => setActivePanel("users"));
document.querySelector("#conversations-tab").addEventListener("click", () => setActivePanel("conversations"));
document.querySelector("#users-search").addEventListener("input", renderUsers);
document.querySelector("#conversations-search").addEventListener("input", renderConversations);
document.querySelector("#dialog-close").addEventListener("click", () => conversationDialog.close());
document.querySelector("#logout-button").addEventListener("click", async () => {
  await fetch("/api/auth/logout", { method: "POST" });
  window.location.assign("/login");
});

function setActivePanel(name) {
  const usersActive = name === "users";
  document.querySelector("#users-panel").hidden = !usersActive;
  document.querySelector("#conversations-panel").hidden = usersActive;
  document.querySelector("#users-tab").classList.toggle("active", usersActive);
  document.querySelector("#conversations-tab").classList.toggle("active", !usersActive);
  document.querySelector("#users-tab").setAttribute("aria-selected", String(usersActive));
  document.querySelector("#conversations-tab").setAttribute("aria-selected", String(!usersActive));
}

loadDashboard();
