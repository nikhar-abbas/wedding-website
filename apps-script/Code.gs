var RESPONSE_SHEET_NAME = "Responses";
var RESPONSE_HEADER = ["timestamp", "name", "answer"];
var MAX_BODY_LENGTH = 3000;
var MAX_RECENT_ROWS = 50;
var DUPLICATE_WINDOW_MS = 60 * 1000;
var RATE_WINDOW_MS = 60 * 1000;
var RATE_LIMIT = 30;

function doPost(e) {
  var body = getRequestBody(e);
  if (!body.ok) return jsonResponse({ ok: false, error: body.error });

  var payload;
  try {
    payload = JSON.parse(body.value);
  } catch (error) {
    return jsonResponse({ ok: false, error: "invalid_json" });
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return jsonResponse({ ok: false, error: "invalid_payload" });
  }

  if (isNonEmptyHoneypot(payload.website)) {
    return jsonResponse({ ok: true });
  }

  var nameResult = validateName(payload.name);
  if (!nameResult.ok) return jsonResponse({ ok: false, error: nameResult.error });

  if (payload.type === "address") return handleAddress(nameResult.value, payload.address);

  var answer = typeof payload.answer === "string"
    ? payload.answer.trim().toLowerCase()
    : "";
  if (answer !== "yes" && answer !== "no") {
    return jsonResponse({ ok: false, error: "invalid_answer" });
  }

  var storedName = guardSpreadsheetFormula(nameResult.value);
  var lock;
  var lockAcquired = false;
  var timestamp;

  try {
    lock = LockService.getScriptLock();
    lockAcquired = lock.tryLock(5000);
    if (!lockAcquired) return jsonResponse({ ok: false, error: "busy" });

    var sheet = getResponsesSheet();
    var recentRows = getRecentRows(sheet);
    var now = new Date();

    if (isDuplicate(recentRows, storedName, answer, now)) {
      return jsonResponse({ ok: true });
    }

    if (countRecentRows(recentRows, now) >= RATE_LIMIT) {
      return jsonResponse({ ok: false, error: "rate_limited" });
    }

    timestamp = now;
    sheet.appendRow([timestamp, storedName, answer]);
  } catch (error) {
    console.error("RSVP storage failed", error);
    return jsonResponse({ ok: false, error: "server_error" });
  } finally {
    if (lockAcquired) {
      try {
        lock.releaseLock();
      } catch (error) {
        console.error("RSVP lock release failed", error);
      }
    }
  }

  notifyOwner(nameResult.value, answer, timestamp);
  return jsonResponse({ ok: true });
}

function handleAddress(name, rawAddress) {
  var addressResult = validateAddress(rawAddress);
  if (!addressResult.ok) return jsonResponse({ ok: false, error: "invalid_address" });
  var address = addressResult.value;

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return jsonResponse({ ok: false, error: "busy" });
  try {
    var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = spreadsheet.getSheetByName("Addresses") || spreadsheet.insertSheet("Addresses");
    if (sheet.getLastRow() === 0) sheet.appendRow(["timestamp", "name", "address"]);
    sheet.appendRow([new Date(), guardSpreadsheetFormula(name), guardSpreadsheetFormula(address)]);
  } catch (error) {
    console.error("Address storage failed", error);
    return jsonResponse({ ok: false, error: "server_error" });
  } finally {
    lock.releaseLock();
  }
  return jsonResponse({ ok: true });
}

function doGet() {
  return jsonResponse({ ok: true });
}

function getRequestBody(e) {
  var contents = e && e.postData && e.postData.contents;
  if (typeof contents !== "string" || contents.length === 0) {
    return { ok: false, error: "missing_body" };
  }
  if (contents.length > MAX_BODY_LENGTH) {
    return { ok: false, error: "body_too_large" };
  }
  return { ok: true, value: contents };
}

function isNonEmptyHoneypot(value) {
  return value !== undefined && value !== null && String(value).trim() !== "";
}

function validateName(value) {
  if (typeof value !== "string") {
    return { ok: false, error: "invalid_name" };
  }

  var cleaned = normalizeName(value);
  var length = Array.from(cleaned).length;

  if (length < 1 || length > 80) {
    return { ok: false, error: "invalid_name" };
  }
  return { ok: true, value: cleaned };
}

// Same rules as validateAddress in script.js: 5-300 characters, at least one
// digit and one letter, and at least two words. Keep the two in sync.
function validateAddress(value) {
  if (typeof value !== "string") {
    return { ok: false, error: "invalid_address" };
  }

  var address = normalizeAddress(value);
  var length = Array.from(address).length;
  var isValid = length >= 5 &&
    length <= 300 &&
    /\d/.test(address) &&
    /\p{L}/u.test(address) &&
    address.split(/\s+/).length >= 2;

  return isValid
    ? { ok: true, value: address }
    : { ok: false, error: "invalid_address" };
}

function normalizeName(value) {
  return value
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeAddress(value) {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, "")
    .split("\n")
    .map(function (line) { return line.replace(/\s+/g, " ").trim(); })
    .filter(function (line) { return line.length > 0; })
    .join("\n");
}

function guardSpreadsheetFormula(name) {
  return /^[=+\-@\t\r]/.test(name) ? "'" + name : name;
}

function getResponsesSheet() {
  var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = spreadsheet.getSheetByName(RESPONSE_SHEET_NAME);

  if (!sheet) {
    sheet = spreadsheet.insertSheet(RESPONSE_SHEET_NAME);
    sheet.getRange(1, 1, 1, RESPONSE_HEADER.length).setValues([RESPONSE_HEADER]);
    return sheet;
  }

  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, RESPONSE_HEADER.length).setValues([RESPONSE_HEADER]);
  } else if (!hasResponseHeader(sheet)) {
    sheet.insertRowBefore(1);
    sheet.getRange(1, 1, 1, RESPONSE_HEADER.length).setValues([RESPONSE_HEADER]);
  }
  return sheet;
}

function hasResponseHeader(sheet) {
  var values = sheet.getRange(1, 1, 1, RESPONSE_HEADER.length).getValues()[0];
  for (var i = 0; i < RESPONSE_HEADER.length; i += 1) {
    if (String(values[i]).toLowerCase() !== RESPONSE_HEADER[i]) return false;
  }
  return true;
}

function getRecentRows(sheet) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  var firstRow = Math.max(2, lastRow - MAX_RECENT_ROWS + 1);
  var rowCount = lastRow - firstRow + 1;
  return sheet.getRange(firstRow, 1, rowCount, RESPONSE_HEADER.length).getValues();
}

function timestampMillis(value) {
  var date = value instanceof Date ? value : new Date(value);
  var millis = date.getTime();
  return isFinite(millis) ? millis : null;
}

function isDuplicate(rows, name, answer, now) {
  var nowMillis = now.getTime();
  for (var i = 0; i < rows.length; i += 1) {
    var rowMillis = timestampMillis(rows[i][0]);
    if (rowMillis === null) continue;
    if (
      rows[i][1] === name &&
      rows[i][2] === answer &&
      nowMillis - rowMillis >= 0 &&
      nowMillis - rowMillis <= DUPLICATE_WINDOW_MS
    ) {
      return true;
    }
  }
  return false;
}

function countRecentRows(rows, now) {
  var nowMillis = now.getTime();
  var count = 0;
  for (var i = 0; i < rows.length; i += 1) {
    var rowMillis = timestampMillis(rows[i][0]);
    if (
      rowMillis !== null &&
      nowMillis - rowMillis >= 0 &&
      nowMillis - rowMillis <= RATE_WINDOW_MS
    ) {
      count += 1;
    }
  }
  return count;
}

function notifyOwner(name, answer, timestamp) {
  try {
    var recipient = String(
      PropertiesService.getScriptProperties().getProperty("NOTIFY_EMAIL") || ""
    ).trim();
    if (!recipient) return;

    var safeName = String(name).replace(/[\r\n]/g, " ");
    var upperAnswer = answer.toUpperCase();
    var subject = "Wedding RSVP: " + safeName + " said " + upperAnswer;
    var message = [
      "Name: " + safeName,
      "Answer: " + upperAnswer,
      "Timestamp: " + timestamp.toISOString()
    ].join("\n");
    MailApp.sendEmail(recipient, subject, message);
  } catch (error) {
    console.error("RSVP notification failed", error);
  }
}

function jsonResponse(value) {
  return ContentService
    .createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
