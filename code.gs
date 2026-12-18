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
