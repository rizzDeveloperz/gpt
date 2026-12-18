<<<<<<< HEAD
const models = Array.from(document.querySelectorAll("#model-select option"), (option) => option.value);
const promptInput = document.querySelector("#prompt");
const messagesEl = document.querySelector("#messages");
const conversationEl = document.querySelector("#conversation");
const welcomeEl = document.querySelector("#welcome");
const form = document.querySelector("#chat-form");
const sendButton = document.querySelector("#send-button");
const historyList = document.querySelector("#history-list");
const legacyStorageKey = "fadhillahgpt-conversations";
const migrationStorageKey = "fadhillahgpt-cloud-migrated";
let storageKey = legacyStorageKey;
let conversations = loadConversations(storageKey);
let activeConversation = null;
let renamingConversationId = null;
let loggedInUser = null;
let currentUserStatus = "user";
let syncQueue = Promise.resolve();
let accountReady = Promise.resolve();

function loadConversations(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "[]");
    if (!Array.isArray(saved)) return [];
    return saved.map((conversation) => ({
      ...conversation,
      id: conversation.id || crypto.randomUUID(),
      title: typeof conversation.title === "string" ? conversation.title : "Percakapan baru",
      messages: Array.isArray(conversation.messages)
        ? conversation.messages.map((message) => ({ ...message, id: message.id || crypto.randomUUID() }))
        : [],
    }));
  } catch {
    return [];
  }
}

function saveConversations() {
  localStorage.setItem(storageKey, JSON.stringify(conversations));
}

function setHistoryStatus(message, failed = false) {
  const status = document.querySelector("#history-status");
  status.textContent = message;
  status.classList.toggle("sync-error", failed);
}

function queueDatabaseAction(action, values) {
  const operation = syncQueue.then(async () => {
    if (!loggedInUser) return true;
    const response = await fetch("/api/conversations", {
      method: action === "delete" ? "DELETE" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "Sinkronisasi riwayat gagal.");
    setHistoryStatus("Riwayat tersimpan di Google Sheets.");
    return true;
  }).catch((error) => {
    setHistoryStatus(error.message || "Riwayat gagal disinkronkan.", true);
    return false;
  });
  syncQueue = operation;
  return syncQueue;
}

function syncConversation(conversation, message) {
  return queueDatabaseAction("save", {
    conversationId: conversation.id,
    title: conversation.title || "Percakapan baru",
    ...(message ? { message: { ...message } } : {}),
  });
}

async function loadCloudConversations() {
  const legacyConversations = conversations;
  const accountStorageKey = `${legacyStorageKey}:${loggedInUser.toLowerCase()}`;
  const migrationPending = localStorage.getItem(migrationStorageKey) !== "true";
  storageKey = accountStorageKey;
  const localConversations = loadConversations(accountStorageKey);
  if (migrationPending) {
    const knownIds = new Set(localConversations.map((conversation) => conversation.id));
    legacyConversations.forEach((conversation) => {
      if (!knownIds.has(conversation.id)) localConversations.push(conversation);
    });
    localStorage.setItem(migrationStorageKey, "true");
    localStorage.removeItem(legacyStorageKey);
  }

  try {
    const response = await fetch("/api/conversations");
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "Tidak dapat memuat riwayat cloud.");

    const remoteConversations = Array.isArray(result.conversations) ? result.conversations : [];
    const merged = new Map(remoteConversations.map((conversation) => [conversation.id, conversation]));
    localConversations.forEach((local) => {
      const remote = merged.get(local.id);
      if (!remote) {
        merged.set(local.id, local);
        return;
      }
      const messages = new Map((remote.messages || []).map((message) => [message.id, message]));
      (local.messages || []).forEach((message) => messages.set(message.id, message));
      const mergedMessages = Array.from(messages.values())
        .sort((left, right) => (left.createdAt || "").localeCompare(right.createdAt || ""));
      merged.set(local.id, { ...remote, ...local, messages: mergedMessages });
    });
    conversations = Array.from(merged.values())
      .sort((left, right) => (right.updatedAt || "").localeCompare(left.updatedAt || ""));
    saveConversations();
    renderHistory();

    const remoteById = new Map(remoteConversations.map((conversation) => [conversation.id, conversation]));
    let migrationSucceeded = true;
    for (const local of localConversations) {
      const remote = remoteById.get(local.id);
      if ((!remote || remote.title !== local.title) && !(await syncConversation(local))) {
        migrationSucceeded = false;
      }
      const remoteMessageIds = new Set((remote && remote.messages || []).map((message) => message.id));
      for (const message of local.messages) {
        if (!remoteMessageIds.has(message.id) && !(await syncConversation(local, message))) {
          migrationSucceeded = false;
        }
      }
    }

    if (conversations.length) {
      const selected = conversations.some((conversation) => conversation.id === activeConversation)
        ? activeConversation
        : conversations[0].id;
      openConversation(selected);
    }
    if (!conversations.length) {
      activeConversation = null;
      messagesEl.replaceChildren();
      welcomeEl.hidden = false;
    }
    if (migrationSucceeded) setHistoryStatus("Riwayat tersimpan di Google Sheets.");
    else setHistoryStatus("Sebagian riwayat belum tersinkron. Muat ulang untuk mencoba lagi.", true);
  } catch (error) {
    conversations = localConversations;
    saveConversations();
    renderHistory();
    if (conversations.length) openConversation(conversations[0].id);
    else {
      activeConversation = null;
      messagesEl.replaceChildren();
      welcomeEl.hidden = false;
    }
    setHistoryStatus(error.message || "Riwayat cloud tidak tersedia.", true);
  }
}

function renderHistory() {
  historyList.replaceChildren();
  conversations.forEach((conversation) => {
    const title = conversation.title || "Percakapan baru";
    const row = document.createElement("div");
    row.className = `history-row${conversation.id === activeConversation ? " active" : ""}`;

    if (conversation.id === renamingConversationId) {
      const renameForm = document.createElement("form");
      renameForm.className = "history-rename-form";
      const input = document.createElement("input");
      input.className = "history-rename-input";
      input.type = "text";
      input.maxLength = 60;
      input.value = title;
      input.setAttribute("aria-label", "Nama baru percakapan");
      const saveButton = document.createElement("button");
      saveButton.className = "history-action";
      saveButton.type = "submit";
      saveButton.textContent = "✓";
      saveButton.title = "Simpan nama";
      saveButton.setAttribute("aria-label", "Simpan nama percakapan");
      const cancelButton = document.createElement("button");
      cancelButton.className = "history-action";
      cancelButton.type = "button";
      cancelButton.textContent = "×";
      cancelButton.title = "Batal";
      cancelButton.setAttribute("aria-label", "Batalkan rename");
      cancelButton.addEventListener("click", () => {
        renamingConversationId = null;
        renderHistory();
      });
      input.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          renamingConversationId = null;
          renderHistory();
        }
      });
      renameForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const newTitle = input.value.trim();
        if (!newTitle) {
          input.setCustomValidity("Nama chat tidak boleh kosong.");
          input.reportValidity();
          return;
        }
        conversation.title = newTitle.slice(0, 60);
        renamingConversationId = null;
        saveConversations();
        syncConversation(conversation);
        renderHistory();
      });
      input.addEventListener("input", () => input.setCustomValidity(""));
      renameForm.append(input, saveButton, cancelButton);
      row.append(renameForm);
      historyList.append(row);
      requestAnimationFrame(() => {
        input.focus();
        input.select();
      });
      return;
    }

    const openButton = document.createElement("button");
    openButton.className = "history-item";
    openButton.type = "button";
    openButton.textContent = title;
    openButton.title = title;
    openButton.addEventListener("click", () => openConversation(conversation.id));
    const actions = document.createElement("div");
    actions.className = "history-actions";
    const renameButton = document.createElement("button");
    renameButton.className = "history-action";
    renameButton.type = "button";
    renameButton.textContent = "✎";
    renameButton.title = `Ubah nama: ${title}`;
    renameButton.setAttribute("aria-label", `Ubah nama percakapan: ${title}`);
    renameButton.addEventListener("click", () => {
      renamingConversationId = conversation.id;
      renderHistory();
    });
    const deleteButton = document.createElement("button");
    deleteButton.className = "history-action history-delete";
    deleteButton.type = "button";
    deleteButton.textContent = "×";
    deleteButton.title = `Hapus: ${title}`;
    deleteButton.setAttribute("aria-label", `Hapus percakapan: ${title}`);
    deleteButton.addEventListener("click", () => deleteConversation(conversation.id));
    actions.append(renameButton, deleteButton);
    row.append(openButton, actions);
    historyList.append(row);
  });
}

async function deleteConversation(id) {
  const conversation = conversations.find((item) => item.id === id);
  if (!conversation) return;
  const title = conversation.title || "Percakapan baru";
  if (!window.confirm(`Hapus "${title}"? Percakapan ini tidak dapat dipulihkan.`)) return;
  if (loggedInUser) {
    const deleted = await queueDatabaseAction("delete", { conversationId: id });
    if (!deleted) return;
  }

  conversations = conversations.filter((item) => item.id !== id);
  if (renamingConversationId === id) renamingConversationId = null;
  saveConversations();

  if (activeConversation === id) {
    if (conversations.length) {
      openConversation(conversations[0].id);
    } else {
      activeConversation = null;
      messagesEl.replaceChildren();
      welcomeEl.hidden = false;
      renderHistory();
    }
    return;
  }
  renderHistory();
}

function renderInline(container, text) {
  const tokenPattern = /(\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|\*\*([^*\n]+)\*\*|__([^_\n]+)__|`([^`\n]+)`|\*([^*\n]+)\*|_([^_\n]+)_)/g;
  let cursor = 0;
  let match;

  while ((match = tokenPattern.exec(text)) !== null) {
    container.append(document.createTextNode(text.slice(cursor, match.index)));
    let node;
    if (match[2] && match[3]) {
      node = document.createElement("a");
      node.href = match[3];
      node.target = "_blank";
      node.rel = "noopener noreferrer";
      node.textContent = match[2];
    } else if (match[4] || match[5]) {
      node = document.createElement("strong");
      node.textContent = match[4] || match[5];
    } else if (match[6]) {
      node = document.createElement("code");
      node.textContent = match[6];
    } else {
      node = document.createElement("em");
      node.textContent = match[7] || match[8];
    }
    container.append(node);
    cursor = tokenPattern.lastIndex;
  }

  container.append(document.createTextNode(text.slice(cursor)));
}

function isMarkdownBlockStart(line) {
  return /^(?:#{1,3}\s|```|>\s?|(?:\d+[.)]|[-*+])\s+)/.test(line.trimStart());
}

function renderMarkdown(container, markdown) {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }

    if (/^```/.test(line.trim())) {
      index += 1;
      const codeLines = [];
      while (index < lines.length && !/^```/.test(lines[index].trim())) {
        codeLines.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      code.textContent = codeLines.join("\n");
      pre.append(code);
      container.append(pre);
      continue;
    }

    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      const headingEl = document.createElement(`h${heading[1].length + 1}`);
      renderInline(headingEl, heading[2]);
      container.append(headingEl);
      index += 1;
      continue;
    }

    const listMatch = /^\s*(\d+[.)]|[-*+])\s+(.+)$/.exec(line);
    if (listMatch) {
      const ordered = /^\d/.test(listMatch[1]);
      const list = document.createElement(ordered ? "ol" : "ul");
      while (index < lines.length) {
        const item = /^\s*(\d+[.)]|[-*+])\s+(.+)$/.exec(lines[index]);
        if (!item || /^\d/.test(item[1]) !== ordered) break;
        const listItem = document.createElement("li");
        renderInline(listItem, item[2]);
        list.append(listItem);
        index += 1;
      }
      container.append(list);
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const quote = document.createElement("blockquote");
      while (index < lines.length && /^\s*>\s?/.test(lines[index])) {
        const paragraph = document.createElement("p");
        renderInline(paragraph, lines[index].replace(/^\s*>\s?/, ""));
        quote.append(paragraph);
        index += 1;
      }
      container.append(quote);
      continue;
    }

    const paragraph = document.createElement("p");
    renderInline(paragraph, line);
    index += 1;
    while (index < lines.length && lines[index].trim() && !isMarkdownBlockStart(lines[index])) {
      paragraph.append(document.createElement("br"));
      renderInline(paragraph, lines[index]);
      index += 1;
    }
    container.append(paragraph);
  }
}

function scrollConversationToBottom() {
  requestAnimationFrame(() => {
    conversationEl.scrollTo({ top: conversationEl.scrollHeight, behavior: "smooth" });
  });
}

function renderMessage(message) {
  const row = document.createElement("article");
  row.className = `message ${message.role}`;
  const body = document.createElement("div");
  body.className = "message-body";
  if (message.role === "assistant") {
    const avatar = document.createElement("span");
    avatar.className = "message-avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = "✳";
    row.append(avatar);
    const label = document.createElement("div");
    label.className = "message-role";
    label.textContent = "FadhillahGPT";
    body.append(label);
  }
  const text = document.createElement("div");
  text.className = "message-content";
  if (message.role === "assistant") renderMarkdown(text, message.content);
  else text.textContent = message.content;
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
  if (conversation && conversation.messages.length) scrollConversationToBottom();
}

function createConversation() {
  const conversation = { id: crypto.randomUUID(), title: "Chat baru", messages: [] };
  conversations.unshift(conversation);
  activeConversation = conversation.id;
  messagesEl.replaceChildren();
  welcomeEl.hidden = false;
  saveConversations();
  renderHistory();
  syncConversation(conversation);
  promptInput.focus();
}

async function loadAccount() {
  try {
    const response = await fetch("/api/auth/me");
    if (response.status === 401) return;
    if (!response.ok) throw new Error("Gagal memverifikasi sesi.");
    const data = await response.json();
    loggedInUser = data.email;
    currentUserStatus = data.userStatus || "user";
    document.querySelector("#user-email").textContent = loggedInUser;
    document.querySelector("#avatar").textContent = loggedInUser.slice(0, 1).toUpperCase();
    document.querySelector("#account-link").textContent = "Keluar";
    document.querySelector("#account-link").href = "#logout";
    document.querySelector("#top-login").hidden = true;
    document.querySelector("#admin-link").hidden = !["admin", "owner"].includes(currentUserStatus);
    document.querySelector("#account-link").addEventListener("click", logout);
    await loadCloudConversations();
  } catch {
    document.querySelector("#user-email").textContent = "Sesi tidak tersedia";
    setHistoryStatus("Sesi belum dapat diverifikasi; riwayat cloud tidak dimuat.", true);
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
  const message = { id: crypto.randomUUID(), role, content, createdAt: new Date().toISOString() };
  conversation.messages.push(message);
  if (role === "user" && conversation.title === "Chat baru") {
    conversation.title = content.slice(0, 42) || "Percakapan baru";
  }
  renderMessage(message);
  saveConversations();
  renderHistory();
  syncConversation(conversation, message);
  scrollConversationToBottom();
}

async function sendMessage(content) {
  if (!loggedInUser) {
    await accountReady;
    if (!loggedInUser) {
      window.location.assign("/login");
      return;
    }
  }
  if (!activeConversation) createConversation();
  welcomeEl.hidden = true;
  pushMessage("user", content);
  const conversation = conversations.find((item) => item.id === activeConversation);
  const requestMessages = [];
  let contextLength = 0;
  for (const message of conversation.messages
    .filter((item) => item.role === "user" || item.role === "assistant")
    .slice(-30)
    .reverse()) {
    if (contextLength + message.content.length > 28000) break;
    requestMessages.unshift({ role: message.role, content: message.content });
    contextLength += message.content.length;
  }
  sendButton.disabled = true;
  promptInput.disabled = true;
  const waiting = document.createElement("article");
  waiting.className = "message assistant";
  const waitingBody = document.createElement("div");
  waitingBody.className = "message-body thinking-indicator";
  waitingBody.textContent = "Sedang berpikir…";
  waiting.append(waitingBody);
  messagesEl.append(waiting);
  scrollConversationToBottom();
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
    scrollConversationToBottom();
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
accountReady = loadAccount();
=======
const models = Array.from(document.querySelectorAll("#model-select option"), (option) => option.value);
const promptInput = document.querySelector("#prompt");
const messagesEl = document.querySelector("#messages");
const conversationEl = document.querySelector("#conversation");
const welcomeEl = document.querySelector("#welcome");
const form = document.querySelector("#chat-form");
const sendButton = document.querySelector("#send-button");
const historyList = document.querySelector("#history-list");
const storageKey = "fadhillahgpt-conversations";
let conversations = loadConversations();
let activeConversation = null;
let renamingConversationId = null;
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
    const title = conversation.title || "Percakapan baru";
    const row = document.createElement("div");
    row.className = `history-row${conversation.id === activeConversation ? " active" : ""}`;

    if (conversation.id === renamingConversationId) {
      const renameForm = document.createElement("form");
      renameForm.className = "history-rename-form";
      const input = document.createElement("input");
      input.className = "history-rename-input";
      input.type = "text";
      input.maxLength = 60;
      input.value = title;
      input.setAttribute("aria-label", "Nama baru percakapan");
      const saveButton = document.createElement("button");
      saveButton.className = "history-action";
      saveButton.type = "submit";
      saveButton.textContent = "✓";
      saveButton.title = "Simpan nama";
      saveButton.setAttribute("aria-label", "Simpan nama percakapan");
      const cancelButton = document.createElement("button");
      cancelButton.className = "history-action";
      cancelButton.type = "button";
      cancelButton.textContent = "×";
      cancelButton.title = "Batal";
      cancelButton.setAttribute("aria-label", "Batalkan rename");
      cancelButton.addEventListener("click", () => {
        renamingConversationId = null;
        renderHistory();
      });
      renameForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const newTitle = input.value.trim();
        if (!newTitle) {
          input.setCustomValidity("Nama chat tidak boleh kosong.");
          input.reportValidity();
          return;
        }
        conversation.title = newTitle.slice(0, 60);
        renamingConversationId = null;
        saveConversations();
        renderHistory();
      });
      input.addEventListener("input", () => input.setCustomValidity(""));
      renameForm.append(input, saveButton, cancelButton);
      row.append(renameForm);
      historyList.append(row);
      requestAnimationFrame(() => {
        input.focus();
        input.select();
      });
      return;
    }

    const openButton = document.createElement("button");
    openButton.className = "history-item";
    openButton.type = "button";
    openButton.textContent = title;
    openButton.title = title;
    openButton.addEventListener("click", () => openConversation(conversation.id));
    const actions = document.createElement("div");
    actions.className = "history-actions";
    const renameButton = document.createElement("button");
    renameButton.className = "history-action";
    renameButton.type = "button";
    renameButton.textContent = "✎";
    renameButton.title = `Ubah nama: ${title}`;
    renameButton.setAttribute("aria-label", `Ubah nama percakapan: ${title}`);
    renameButton.addEventListener("click", () => {
      renamingConversationId = conversation.id;
      renderHistory();
    });
    const deleteButton = document.createElement("button");
    deleteButton.className = "history-action history-delete";
    deleteButton.type = "button";
    deleteButton.textContent = "×";
    deleteButton.title = `Hapus: ${title}`;
    deleteButton.setAttribute("aria-label", `Hapus percakapan: ${title}`);
    deleteButton.addEventListener("click", () => deleteConversation(conversation.id));
    actions.append(renameButton, deleteButton);
    row.append(openButton, actions);
    historyList.append(row);
  });
}

function deleteConversation(id) {
  const conversation = conversations.find((item) => item.id === id);
  if (!conversation) return;
  const title = conversation.title || "Percakapan baru";
  if (!window.confirm(`Hapus "${title}"? Percakapan ini tidak dapat dipulihkan.`)) return;

  conversations = conversations.filter((item) => item.id !== id);
  if (renamingConversationId === id) renamingConversationId = null;
  saveConversations();

  if (activeConversation === id) {
    if (conversations.length) {
      openConversation(conversations[0].id);
    } else {
      activeConversation = null;
      messagesEl.replaceChildren();
      welcomeEl.hidden = false;
      renderHistory();
    }
    return;
  }
  renderHistory();
}

function renderInline(container, text) {
  const tokenPattern = /(\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|\*\*([^*\n]+)\*\*|__([^_\n]+)__|`([^`\n]+)`|\*([^*\n]+)\*|_([^_\n]+)_)/g;
  let cursor = 0;
  let match;

  while ((match = tokenPattern.exec(text)) !== null) {
    container.append(document.createTextNode(text.slice(cursor, match.index)));
    let node;
    if (match[2] && match[3]) {
      node = document.createElement("a");
      node.href = match[3];
      node.target = "_blank";
      node.rel = "noopener noreferrer";
      node.textContent = match[2];
    } else if (match[4] || match[5]) {
      node = document.createElement("strong");
      node.textContent = match[4] || match[5];
    } else if (match[6]) {
      node = document.createElement("code");
      node.textContent = match[6];
    } else {
      node = document.createElement("em");
      node.textContent = match[7] || match[8];
    }
    container.append(node);
    cursor = tokenPattern.lastIndex;
  }

  container.append(document.createTextNode(text.slice(cursor)));
}

function isMarkdownBlockStart(line) {
  return /^(?:#{1,3}\s|```|>\s?|(?:\d+[.)]|[-*+])\s+)/.test(line.trimStart());
}

function renderMarkdown(container, markdown) {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }

    if (/^```/.test(line.trim())) {
      index += 1;
      const codeLines = [];
      while (index < lines.length && !/^```/.test(lines[index].trim())) {
        codeLines.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      code.textContent = codeLines.join("\n");
      pre.append(code);
      container.append(pre);
      continue;
    }

    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      const headingEl = document.createElement(`h${heading[1].length + 1}`);
      renderInline(headingEl, heading[2]);
      container.append(headingEl);
      index += 1;
      continue;
    }

    const listMatch = /^\s*(\d+[.)]|[-*+])\s+(.+)$/.exec(line);
    if (listMatch) {
      const ordered = /^\d/.test(listMatch[1]);
      const list = document.createElement(ordered ? "ol" : "ul");
      while (index < lines.length) {
        const item = /^\s*(\d+[.)]|[-*+])\s+(.+)$/.exec(lines[index]);
        if (!item || /^\d/.test(item[1]) !== ordered) break;
        const listItem = document.createElement("li");
        renderInline(listItem, item[2]);
        list.append(listItem);
        index += 1;
      }
      container.append(list);
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const quote = document.createElement("blockquote");
      while (index < lines.length && /^\s*>\s?/.test(lines[index])) {
        const paragraph = document.createElement("p");
        renderInline(paragraph, lines[index].replace(/^\s*>\s?/, ""));
        quote.append(paragraph);
        index += 1;
      }
      container.append(quote);
      continue;
    }

    const paragraph = document.createElement("p");
    renderInline(paragraph, line);
    index += 1;
    while (index < lines.length && lines[index].trim() && !isMarkdownBlockStart(lines[index])) {
      paragraph.append(document.createElement("br"));
      renderInline(paragraph, lines[index]);
      index += 1;
    }
    container.append(paragraph);
  }
}

function scrollConversationToBottom() {
  requestAnimationFrame(() => {
    conversationEl.scrollTo({ top: conversationEl.scrollHeight, behavior: "smooth" });
  });
}

function renderMessage(message) {
  const row = document.createElement("article");
  row.className = `message ${message.role}`;
  const body = document.createElement("div");
  body.className = "message-body";
  if (message.role === "assistant") {
    const avatar = document.createElement("span");
    avatar.className = "message-avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = "✳";
    row.append(avatar);
    const label = document.createElement("div");
    label.className = "message-role";
    label.textContent = "FadhillahGPT";
    body.append(label);
  }
  const text = document.createElement("div");
  text.className = "message-content";
  if (message.role === "assistant") renderMarkdown(text, message.content);
  else text.textContent = message.content;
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
  if (conversation && conversation.messages.length) scrollConversationToBottom();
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
  scrollConversationToBottom();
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
  scrollConversationToBottom();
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
    scrollConversationToBottom();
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
>>>>>>> b01f7b2e1628ee29a222b637fe58d2ffe487e179
