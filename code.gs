<<<<<<< HEAD
const USERS_SHEET_NAME = "Users";
const USERS_HEADERS = ["email", "password_hash", "created_at", "user_status"];
const CONVERSATIONS_SHEET_NAME = "Conversations";
const CONVERSATIONS_HEADERS = ["conversation_id", "email", "title", "created_at", "updated_at"];
const MESSAGES_SHEET_NAME = "Messages";
const MESSAGES_HEADERS = ["message_id", "conversation_id", "email", "role", "content", "created_at"];
const MIN_SHARED_SECRET_LENGTH = 32;
const USER_ROLES = ["user", "admin", "owner"];

function setup() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  if (!spreadsheet) {
    throw new Error("Buka Apps Script dari spreadsheet melalui Extensions > Apps Script.");
  }

  const properties = PropertiesService.getScriptProperties();
  const sharedSecret = properties.getProperty("GAS_SHARED_SECRET");
  if (!sharedSecret || sharedSecret.length < MIN_SHARED_SECRET_LENGTH) {
    throw new Error("Sebelum setup, atur Script Property GAS_SHARED_SECRET minimal 32 karakter.");
  }
  const currentId = properties.getProperty("SPREADSHEET_ID");
  if (currentId && currentId !== spreadsheet.getId()) {
    throw new Error("Spreadsheet ID tersimpan berbeda. Hapus SPREADSHEET_ID di Script Properties jika ingin mengubah spreadsheet.");
  }

  const usersSheet = getOrCreateSheet_(spreadsheet, USERS_SHEET_NAME);
  const firstThree = usersSheet.getRange(1, 1, 1, 3).getDisplayValues()[0];
  if (firstThree.every((value) => value === "")) {
    usersSheet.getRange(1, 1, 1, USERS_HEADERS.length).setValues([USERS_HEADERS]);
  } else if (!USERS_HEADERS.slice(0, 3).every((header, index) => firstThree[index] === header)) {
    throw new Error("Header Users harus dimulai dengan email, password_hash, created_at.");
  }

  const roleHeader = usersSheet.getRange(1, 4).getDisplayValue();
  if (!roleHeader) {
    usersSheet.getRange(1, 4).setValue("user_status");
  } else if (roleHeader !== "user_status") {
    throw new Error("Kolom D tab Users harus bernama user_status.");
  }

  const userLastRow = usersSheet.getLastRow();
  if (userLastRow > 1) {
    const roleRange = usersSheet.getRange(2, 4, userLastRow - 1, 1);
    const roles = roleRange.getValues().map((row) => [normalizeRole_(row[0])]);
    roleRange.setValues(roles);
  }

  [USERS_HEADERS, CONVERSATIONS_HEADERS, MESSAGES_HEADERS].forEach((headers, index) => {
    const name = [USERS_SHEET_NAME, CONVERSATIONS_SHEET_NAME, MESSAGES_SHEET_NAME][index];
    const sheet = name === USERS_SHEET_NAME ? usersSheet : getOrCreateSheet_(spreadsheet, name);
    const existing = sheet.getRange(1, 1, 1, headers.length).getDisplayValues()[0];
    if (existing.every((value) => value === "")) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    } else if (!headers.every((header, headerIndex) => existing[headerIndex] === header)) {
      throw new Error(`Header tab ${name} tidak cocok: ${headers.join(", ")}.`);
    }
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers.length)
      .setFontWeight("bold")
      .setBackground("#171512")
      .setFontColor("#fbf6ea");
    sheet.setColumnWidths(1, headers.length, 220);
  });

  properties.setProperty("SPREADSHEET_ID", spreadsheet.getId());
  Logger.log("Setup selesai. Tab Users, Conversations, dan Messages siap digunakan.");
}

function doPost(event) {
  try {
    const request = parseRequest_(event);
    verifySharedSecret_(request.sharedSecret);

    const result = dispatchRequest_(request);
    return jsonOutput_(result);
  } catch (error) {
    console.error("FadhillahGPT database request failed: " + error.message);
    return jsonOutput_({
      ok: false,
      code: error.code || "DATABASE_ERROR",
      error: error.publicMessage || "Database tidak dapat memproses permintaan.",
    });
  }
}

function dispatchRequest_(request) {
  switch (request.action) {
    case "findUser":
      return { ok: true, user: findUser_(request.email) };
    case "createUser":
      return createUser_(request);
    case "saveConversation":
      return saveConversation_(request);
    case "listConversations":
      return { ok: true, conversations: listUserConversations_(request.email) };
    case "deleteConversation":
      return deleteOwnConversation_(request);
    case "adminSummary":
      requireAdmin_(request.actorEmail);
      return adminSummary_();
    case "adminListUsers":
      requireAdmin_(request.actorEmail);
      return { ok: true, users: listUsers_() };
    case "adminSetUserRole":
      return setUserRole_(request);
    case "adminDeleteUser":
      return deleteUser_(request);
    case "adminListConversations":
      requireAdmin_(request.actorEmail);
      return { ok: true, conversations: listAllConversations_() };
    case "adminGetConversation":
      requireAdmin_(request.actorEmail);
      return { ok: true, conversation: getConversation_(request.conversationId) };
    case "adminDeleteConversation":
      requireAdmin_(request.actorEmail);
      return deleteConversationById_(request.conversationId);
    default:
      throw requestError_("UNKNOWN_ACTION", "Operasi tidak didukung.");
  }
}

function parseRequest_(event) {
  if (!event || !event.postData || typeof event.postData.contents !== "string") {
    throw new Error("Request body kosong.");
  }
  if (event.postData.contents.length > 32000) {
    throw new Error("Request body terlalu besar.");
  }
  const request = JSON.parse(event.postData.contents);
  if (!request || typeof request !== "object" || Array.isArray(request)) {
    throw new Error("Request body tidak valid.");
  }
  return request;
}

function verifySharedSecret_(provided) {
  const expected = PropertiesService.getScriptProperties().getProperty("GAS_SHARED_SECRET");
  if (!expected || expected.length < MIN_SHARED_SECRET_LENGTH) {
    throw new Error("GAS_SHARED_SECRET belum disetel atau terlalu pendek.");
  }
  if (!constantTimeEqual_(expected, provided)) {
    throw new Error("Shared secret tidak valid.");
  }
}

function constantTimeEqual_(expected, provided) {
  if (typeof provided !== "string" || provided.length !== expected.length) return false;
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) {
    difference |= expected.charCodeAt(index) ^ provided.charCodeAt(index);
  }
  return difference === 0;
}

function createUser_(request) {
  const email = normalizeEmail_(request.email);
  const passwordHash = request.passwordHash;
  if (!isValidEmail_(email) || !isValidPasswordHash_(passwordHash)) {
    return { ok: false, code: "INVALID_USER", error: "Data akun tidak valid." };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    if (findUser_(email)) {
      return { ok: false, code: "EMAIL_EXISTS", error: "Email sudah terdaftar." };
    }

    const sheet = getUsersSheet_();
    sheet.appendRow([email, passwordHash, new Date().toISOString(), "user"]);
    return { ok: true, user: { email: email, userStatus: "user" } };
  } finally {
    lock.releaseLock();
  }
}

function findUser_(value) {
  const email = normalizeEmail_(value);
  if (!isValidEmail_(email)) return null;

  const sheet = getUsersSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;

  const match = sheet.getRange(2, 1, lastRow - 1, 1)
    .createTextFinder(email)
    .matchEntireCell(true)
    .matchCase(false)
    .findNext();
  if (!match) return null;

  const row = sheet.getRange(match.getRow(), 1, 1, USERS_HEADERS.length).getDisplayValues()[0];
  return {
    email: row[0],
    passwordHash: row[1],
    createdAt: row[2],
    userStatus: normalizeRole_(row[3]),
  };
}

function getUsersSheet_() {
  const spreadsheetId = PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID");
  if (!spreadsheetId) throw new Error("Jalankan setup() sebelum deploy.");

  const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  const sheet = spreadsheet.getSheetByName(USERS_SHEET_NAME);
  if (!sheet) throw new Error("Tab Users tidak ditemukan. Jalankan setup() kembali.");
  return sheet;
}

function getOrCreateSheet_(spreadsheet, name) {
  return spreadsheet.getSheetByName(name) || spreadsheet.insertSheet(name);
}

function saveConversation_(request) {
  const email = normalizeEmail_(request.email);
  const conversationId = request.conversationId;
  const title = typeof request.title === "string" ? request.title.trim().slice(0, 60) : "";
  if (!isValidEmail_(email) || !findUser_(email)) {
    throw requestError_("UNAUTHORIZED", "Akun tidak ditemukan.");
  }
  if (typeof conversationId !== "string" || !/^[a-zA-Z0-9_-]{8,80}$/.test(conversationId) || !title) {
    throw requestError_("INVALID_CONVERSATION", "Data percakapan tidak valid.");
  }

  const message = request.message;
  if (message !== undefined && (
    !message
    || typeof message.id !== "string"
    || !/^[a-zA-Z0-9_-]{8,80}$/.test(message.id)
    || !["user", "assistant"].includes(message.role)
    || typeof message.content !== "string"
    || message.content.length > 12000
  )) {
    throw requestError_("INVALID_MESSAGE", "Format pesan tidak valid.");
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const conversations = getConversationsSheet_();
    const rowIndex = findExactRow_(conversations, 1, conversationId);
    const now = new Date().toISOString();
    if (rowIndex) {
      const current = conversations.getRange(rowIndex, 1, 1, CONVERSATIONS_HEADERS.length).getValues()[0];
      if (normalizeEmail_(current[1]) !== email) {
        throw requestError_("FORBIDDEN", "Percakapan bukan milik akun ini.");
      }
      conversations.getRange(rowIndex, 3, 1, 1).setValue(title);
      conversations.getRange(rowIndex, 5, 1, 1).setValue(now);
    } else {
      conversations.appendRow([conversationId, email, title, now, now]);
    }

    if (message) {
      const messages = getMessagesSheet_();
      const existingMessageRow = findExactRow_(messages, 1, message.id);
      if (!existingMessageRow) {
        messages.appendRow([
          message.id,
          conversationId,
          email,
          message.role,
          message.content,
          now,
        ]);
      } else {
        const existing = messages.getRange(existingMessageRow, 2, 1, 2).getValues()[0];
        if (existing[0] !== conversationId || normalizeEmail_(existing[1]) !== email) {
          throw requestError_("FORBIDDEN", "ID pesan sudah digunakan.");
        }
      }
    }
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function listUserConversations_(value) {
  const email = normalizeEmail_(value);
  if (!isValidEmail_(email) || !findUser_(email)) {
    throw requestError_("UNAUTHORIZED", "Akun tidak ditemukan.");
  }
  const sheet = getConversationsSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  const rows = sheet.getRange(2, 1, lastRow - 1, CONVERSATIONS_HEADERS.length).getDisplayValues()
    .filter((row) => normalizeEmail_(row[1]) === email)
    .sort((left, right) => right[4].localeCompare(left[4]))
    .slice(0, 100);
  const messageGroups = getMessageGroups_(new Set(rows.map((row) => row[0])));
  return rows.map((row) => ({
    id: row[0],
    email: row[1],
    title: row[2],
    createdAt: row[3],
    updatedAt: row[4],
    messages: (messageGroups[row[0]] || []).slice(-100),
  }));
}

function getMessageGroups_(conversationIds) {
  const groups = {};
  if (!conversationIds.size) return groups;
  const sheet = getMessagesSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return groups;

  sheet.getRange(2, 1, lastRow - 1, MESSAGES_HEADERS.length).getDisplayValues().forEach((row) => {
    if (!conversationIds.has(row[1])) return;
    if (!groups[row[1]]) groups[row[1]] = [];
    groups[row[1]].push({
      id: row[0],
      role: row[3],
      content: row[4],
      createdAt: row[5],
    });
  });
  return groups;
}

function getConversation_(conversationId) {
  if (typeof conversationId !== "string") {
    throw requestError_("INVALID_CONVERSATION", "ID percakapan tidak valid.");
  }
  const sheet = getConversationsSheet_();
  const rowIndex = findExactRow_(sheet, 1, conversationId);
  if (!rowIndex) throw requestError_("NOT_FOUND", "Percakapan tidak ditemukan.");
  const row = sheet.getRange(rowIndex, 1, 1, CONVERSATIONS_HEADERS.length).getDisplayValues()[0];
  const groups = getMessageGroups_(new Set([conversationId]));
  return {
    id: row[0],
    email: row[1],
    title: row[2],
    createdAt: row[3],
    updatedAt: row[4],
    messages: groups[conversationId] || [],
  };
}

function deleteOwnConversation_(request) {
  const email = normalizeEmail_(request.email);
  const conversationId = request.conversationId;
  if (!isValidEmail_(email) || typeof conversationId !== "string") {
    throw requestError_("INVALID_CONVERSATION", "Data percakapan tidak valid.");
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getConversationsSheet_();
    const rowIndex = findExactRow_(sheet, 1, conversationId);
    if (!rowIndex) return { ok: true };
    const rowEmail = normalizeEmail_(sheet.getRange(rowIndex, 2).getDisplayValue());
    if (rowEmail !== email) throw requestError_("FORBIDDEN", "Percakapan bukan milik akun ini.");
    deleteConversationRows_(conversationId);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function deleteConversationById_(conversationId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getConversationsSheet_();
    if (!findExactRow_(sheet, 1, conversationId)) {
      throw requestError_("NOT_FOUND", "Percakapan tidak ditemukan.");
    }
    deleteConversationRows_(conversationId);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function deleteConversationRows_(conversationId) {
  deleteRowsMatching_(getMessagesSheet_(), 2, conversationId);
  deleteRowsMatching_(getConversationsSheet_(), 1, conversationId);
}

function listUsers_() {
  const sheet = getUsersSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  return sheet.getRange(2, 1, lastRow - 1, USERS_HEADERS.length).getDisplayValues()
    .filter((row) => row[0])
    .map((row) => ({
      email: row[0],
      createdAt: row[2],
      userStatus: normalizeRole_(row[3]),
    }));
}

function listAllConversations_() {
  const sheet = getConversationsSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const messageCounts = {};
  const messages = getMessagesSheet_();
  if (messages.getLastRow() > 1) {
    messages.getRange(2, 2, messages.getLastRow() - 1, 1).getDisplayValues().forEach((row) => {
      messageCounts[row[0]] = (messageCounts[row[0]] || 0) + 1;
    });
  }
  return sheet.getRange(2, 1, lastRow - 1, CONVERSATIONS_HEADERS.length).getDisplayValues()
    .map((row) => ({
      id: row[0],
      email: row[1],
      title: row[2],
      createdAt: row[3],
      updatedAt: row[4],
      messageCount: messageCounts[row[0]] || 0,
    }))
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
    .slice(0, 500);
}

function adminSummary_() {
  const users = listUsers_();
  let messageCount = 0;
  const conversationsSheet = getConversationsSheet_();
  const conversationCount = Math.max(0, conversationsSheet.getLastRow() - 1);
  const sheet = getMessagesSheet_();
  if (sheet.getLastRow() > 1) messageCount = sheet.getLastRow() - 1;
  return {
    ok: true,
    stats: {
      users: users.length,
      admins: users.filter((user) => user.userStatus === "admin").length,
      owners: users.filter((user) => user.userStatus === "owner").length,
      conversations: conversationCount,
      messages: messageCount,
    },
  };
}

function setUserRole_(request) {
  const actor = requireAdmin_(request.actorEmail);
  const email = normalizeEmail_(request.email);
  const userStatus = typeof request.userStatus === "string" ? request.userStatus.toLowerCase() : "";
  if (!isValidEmail_(email) || !USER_ROLES.includes(userStatus)) {
    throw requestError_("INVALID_ROLE", "Role atau email tidak valid.");
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const target = findUser_(email);
    if (!target) throw requestError_("NOT_FOUND", "Pengguna tidak ditemukan.");
    if (actor.userStatus !== "owner" && (userStatus === "owner" || target.userStatus === "owner")) {
      throw requestError_("FORBIDDEN", "Hanya owner yang dapat mengelola role owner.");
    }
    if (target.userStatus === "owner" && userStatus !== "owner" && countOwners_() <= 1) {
      throw requestError_("LAST_OWNER", "Spreadsheet harus memiliki minimal satu owner.");
    }

    const rowIndex = findExactRow_(getUsersSheet_(), 1, email);
    getUsersSheet_().getRange(rowIndex, 4).setValue(userStatus);
    return { ok: true, user: { email: email, userStatus: userStatus } };
  } finally {
    lock.releaseLock();
  }
}

function deleteUser_(request) {
  const actor = requireAdmin_(request.actorEmail);
  const email = normalizeEmail_(request.email);
  if (!isValidEmail_(email)) throw requestError_("INVALID_EMAIL", "Email tidak valid.");
  if (actor.email === email) throw requestError_("FORBIDDEN", "Anda tidak dapat menghapus akun sendiri.");

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const target = findUser_(email);
    if (!target) throw requestError_("NOT_FOUND", "Pengguna tidak ditemukan.");
    if (target.userStatus === "owner" && actor.userStatus !== "owner") {
      throw requestError_("FORBIDDEN", "Admin tidak dapat menghapus owner.");
    }
    if (target.userStatus === "owner" && countOwners_() <= 1) {
      throw requestError_("LAST_OWNER", "Owner terakhir tidak dapat dihapus.");
    }

    deleteRowsMatching_(getMessagesSheet_(), 3, email);
    deleteRowsMatching_(getConversationsSheet_(), 2, email);
    const rowIndex = findExactRow_(getUsersSheet_(), 1, email);
    if (rowIndex) getUsersSheet_().deleteRow(rowIndex);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function requireAdmin_(emailValue) {
  const email = normalizeEmail_(emailValue);
  const user = findUser_(email);
  if (!user || !["admin", "owner"].includes(user.userStatus)) {
    throw requestError_("FORBIDDEN", "Akses khusus admin atau owner.");
  }
  return user;
}

function countOwners_() {
  return listUsers_().filter((user) => user.userStatus === "owner").length;
}

function deleteRowsMatching_(sheet, column, value) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;
  const rows = sheet.getRange(2, column, lastRow - 1, 1).getDisplayValues();
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    if (rows[index][0] === value) sheet.deleteRow(index + 2);
  }
}

function findExactRow_(sheet, column, value) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  const match = sheet.getRange(2, column, lastRow - 1, 1)
    .createTextFinder(String(value))
    .matchEntireCell(true)
    .matchCase(false)
    .findNext();
  return match ? match.getRow() : null;
}

function getConversationsSheet_() {
  return getNamedSheet_(CONVERSATIONS_SHEET_NAME);
}

function getMessagesSheet_() {
  return getNamedSheet_(MESSAGES_SHEET_NAME);
}

function getNamedSheet_(name) {
  const spreadsheetId = PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID");
  if (!spreadsheetId) throw requestError_("NOT_CONFIGURED", "Jalankan setup() sebelum memakai database.");
  const sheet = SpreadsheetApp.openById(spreadsheetId).getSheetByName(name);
  if (!sheet) throw requestError_("NOT_CONFIGURED", `Tab ${name} tidak ditemukan. Jalankan setup() kembali.`);
  return sheet;
}

function requestError_(code, message) {
  const error = new Error(message);
  error.code = code;
  error.publicMessage = message;
  return error;
}

function normalizeEmail_(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function normalizeRole_(value) {
  const role = typeof value === "string" ? value.trim().toLowerCase() : "";
  return USER_ROLES.includes(role) ? role : "user";
}

function isValidEmail_(email) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isValidPasswordHash_(value) {
  return typeof value === "string" && /^[a-f0-9]{32}:[a-f0-9]{128}$/i.test(value);
}

function jsonOutput_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
=======
const USERS_SHEET_NAME = "Users";
const USERS_HEADERS = ["email", "password_hash", "created_at"];
const MIN_SHARED_SECRET_LENGTH = 32;

function setup() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  if (!spreadsheet) {
    throw new Error("Buka Apps Script dari spreadsheet melalui Extensions > Apps Script.");
  }

  const properties = PropertiesService.getScriptProperties();
  const sharedSecret = properties.getProperty("GAS_SHARED_SECRET");
  if (!sharedSecret || sharedSecret.length < MIN_SHARED_SECRET_LENGTH) {
    throw new Error("Sebelum setup, atur Script Property GAS_SHARED_SECRET minimal 32 karakter.");
  }
  const currentId = properties.getProperty("SPREADSHEET_ID");
  if (currentId && currentId !== spreadsheet.getId()) {
    throw new Error("Spreadsheet ID tersimpan berbeda. Hapus SPREADSHEET_ID di Script Properties jika ingin mengubah spreadsheet.");
  }

  let sheet = spreadsheet.getSheetByName(USERS_SHEET_NAME);
  if (!sheet) sheet = spreadsheet.insertSheet(USERS_SHEET_NAME);

  const existingHeaders = sheet.getRange(1, 1, 1, USERS_HEADERS.length).getDisplayValues()[0];
  if (existingHeaders.every((value) => value === "")) {
    sheet.getRange(1, 1, 1, USERS_HEADERS.length).setValues([USERS_HEADERS]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, USERS_HEADERS.length)
      .setFontWeight("bold")
      .setBackground("#171512")
      .setFontColor("#fbf6ea");
    sheet.setColumnWidths(1, USERS_HEADERS.length, 220);
  } else if (!USERS_HEADERS.every((header, index) => existingHeaders[index] === header)) {
    throw new Error("Header tab Users tidak cocok. Baris pertama harus: email, password_hash, created_at.");
  }

  properties.setProperty("SPREADSHEET_ID", spreadsheet.getId());
  Logger.log("Setup selesai untuk spreadsheet: " + spreadsheet.getName());
}

function doPost(event) {
  try {
    const request = parseRequest_(event);
    verifySharedSecret_(request.sharedSecret);

    if (request.action === "findUser") {
      return jsonOutput_({ ok: true, user: findUser_(request.email) });
    }
    if (request.action === "createUser") {
      return jsonOutput_(createUser_(request));
    }
    return jsonOutput_({ ok: false, code: "UNKNOWN_ACTION", error: "Operasi tidak didukung." });
  } catch (error) {
    console.error("FadhillahGPT database request failed: " + error.message);
    return jsonOutput_({
      ok: false,
      code: "DATABASE_ERROR",
      error: "Database tidak dapat memproses permintaan.",
    });
  }
}

function parseRequest_(event) {
  if (!event || !event.postData || typeof event.postData.contents !== "string") {
    throw new Error("Request body kosong.");
  }
  if (event.postData.contents.length > 32000) {
    throw new Error("Request body terlalu besar.");
  }
  const request = JSON.parse(event.postData.contents);
  if (!request || typeof request !== "object" || Array.isArray(request)) {
    throw new Error("Request body tidak valid.");
  }
  return request;
}

function verifySharedSecret_(provided) {
  const expected = PropertiesService.getScriptProperties().getProperty("GAS_SHARED_SECRET");
  if (!expected || expected.length < MIN_SHARED_SECRET_LENGTH) {
    throw new Error("GAS_SHARED_SECRET belum disetel atau terlalu pendek.");
  }
  if (!constantTimeEqual_(expected, provided)) {
    throw new Error("Shared secret tidak valid.");
  }
}

function constantTimeEqual_(expected, provided) {
  if (typeof provided !== "string" || provided.length !== expected.length) return false;
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) {
    difference |= expected.charCodeAt(index) ^ provided.charCodeAt(index);
  }
  return difference === 0;
}

function createUser_(request) {
  const email = normalizeEmail_(request.email);
  const passwordHash = request.passwordHash;
  if (!isValidEmail_(email) || !isValidPasswordHash_(passwordHash)) {
    return { ok: false, code: "INVALID_USER", error: "Data akun tidak valid." };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    if (findUser_(email)) {
      return { ok: false, code: "EMAIL_EXISTS", error: "Email sudah terdaftar." };
    }

    const sheet = getUsersSheet_();
    sheet.appendRow([email, passwordHash, new Date().toISOString()]);
    return { ok: true, user: { email: email } };
  } finally {
    lock.releaseLock();
  }
}

function findUser_(value) {
  const email = normalizeEmail_(value);
  if (!isValidEmail_(email)) return null;

  const sheet = getUsersSheet_();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;

  const match = sheet.getRange(2, 1, lastRow - 1, 1)
    .createTextFinder(email)
    .matchEntireCell(true)
    .matchCase(false)
    .findNext();
  if (!match) return null;

  const row = sheet.getRange(match.getRow(), 1, 1, USERS_HEADERS.length).getDisplayValues()[0];
  return { email: row[0], passwordHash: row[1], createdAt: row[2] };
}

function getUsersSheet_() {
  const spreadsheetId = PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID");
  if (!spreadsheetId) throw new Error("Jalankan setup() sebelum deploy.");

  const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  const sheet = spreadsheet.getSheetByName(USERS_SHEET_NAME);
  if (!sheet) throw new Error("Tab Users tidak ditemukan. Jalankan setup() kembali.");
  return sheet;
}

function normalizeEmail_(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function isValidEmail_(email) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isValidPasswordHash_(value) {
  return typeof value === "string" && /^[a-f0-9]{32}:[a-f0-9]{128}$/i.test(value);
}

function jsonOutput_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
>>>>>>> b01f7b2e1628ee29a222b637fe58d2ffe487e179
