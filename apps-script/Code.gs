var ADDRESS_SHEET_NAME = "Addresses";
var ADDRESS_HEADER = [
  "Timestamp",
  "Name",
  "Address Line 1",
  "Address Line 2",
  "City",
  "State / Region",
  "Postal Code",
  "Country",
  "Email"
];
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

  if (payload.type !== "address") {
    return jsonResponse({ ok: false, error: "invalid_payload" });
  }

  return handleAddress(payload);
}

function handleAddress(payload) {
  var fields = validateAddressFields(payload);
  if (hasErrors(fields)) return jsonResponse({ ok: false, error: "invalid_address" });

  var lock;
  var lockAcquired = false;
  var now = new Date();

  try {
    lock = LockService.getScriptLock();
    lockAcquired = lock.tryLock(5000);
    if (!lockAcquired) return jsonResponse({ ok: false, error: "busy" });

    var sheet = getAddressesSheet();
    var recentRows = getRecentRows(sheet);

    if (isDuplicate(recentRows, fields, now)) {
      return jsonResponse({ ok: true });
    }

    if (countRecentRows(recentRows, now) >= RATE_LIMIT) {
      return jsonResponse({ ok: false, error: "rate_limited" });
    }

    sheet.appendRow([
      now,
      guardSpreadsheetFormula(fields.name.value),
      guardSpreadsheetFormula(fields.addressLine1.value),
      guardSpreadsheetFormula(fields.addressLine2.value),
      guardSpreadsheetFormula(fields.city.value),
      guardSpreadsheetFormula(fields.region.value),
      guardSpreadsheetFormula(fields.postalCode.value),
      guardSpreadsheetFormula(fields.country.value),
      guardSpreadsheetFormula(fields.email.value)
    ]);
  } catch (error) {
    console.error("Address storage failed", error);
    return jsonResponse({ ok: false, error: "server_error" });
  } finally {
    if (lockAcquired) {
      try {
        lock.releaseLock();
      } catch (error) {
        console.error("Address lock release failed", error);
      }
    }
  }

  notifyOwner(fields, now);
  return jsonResponse({ ok: true });
}

function getAddressesSheet() {
  var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = spreadsheet.getSheetByName(ADDRESS_SHEET_NAME) || spreadsheet.insertSheet(ADDRESS_SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, ADDRESS_HEADER.length).setValues([ADDRESS_HEADER]);
  }
  return sheet;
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

// Keep these rules identical to the validators in script.js.
var COUNTRY_CODES = [
  "AL", "AD", "AM", "AT", "AZ", "BY", "BE", "BA", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR",
  "GE", "DE", "GR", "HU", "IS", "IE", "IT", "LV", "LI", "LT", "LU", "MT", "MD", "MC", "ME", "NL",
  "MK", "NO", "PL", "PT", "RO", "SM", "RS", "SK", "SI", "ES", "SE", "CH", "TR", "UA", "GB", "US", "VA"
];
var US_STATE_CODES = [
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "HI", "ID", "IL", "IN", "IA",
  "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM",
  "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA",
  "WV", "WI", "WY"
];
var US_POSTAL_PATTERN = /^\d{5}(-\d{4})?$/;
var INTERNATIONAL_POSTAL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 -]{1,10}[A-Za-z0-9]$/;
var EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Strips control characters, collapses whitespace and trims. Returns "" for non-strings.
function normalizeText(value) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Each validator returns { value, error }, where error is "" when the field is valid.
function validateName(input) {
  var value = normalizeText(input);
  var error = "";
  if (value === "") error = "Please enter your name.";
  else if (Array.from(value).length > 80) error = "Please keep your name to 80 characters or fewer.";
  return { value: value, error: error };
}

function validateEmail(input) {
  var value = normalizeText(input);
  var error = "";
  if (value === "") error = "Please enter your email address.";
  else if (Array.from(value).length > 254 || !EMAIL_PATTERN.test(value)) error = "Please enter a valid email address.";
  return { value: value, error: error };
}

function validateAddressLine1(input) {
  var value = normalizeText(input);
  var error = "";
  if (value === "") error = "Please enter your street address.";
  else if (Array.from(value).length > 100) error = "Please keep this line to 100 characters or fewer.";
  else if (!/\p{L}/u.test(value) || !/\d/.test(value)) error = "Include a house or street number and a street name.";
  return { value: value, error: error };
}

function validateAddressLine2(input) {
  var value = normalizeText(input);
  var error = Array.from(value).length > 100 ? "Please keep this line to 100 characters or fewer." : "";
  return { value: value, error: error };
}

function validateCity(input) {
  var value = normalizeText(input);
  var error = "";
  if (value === "") error = "Please enter your city.";
  else if (Array.from(value).length > 60) error = "Please keep your city to 60 characters or fewer.";
  else if (!/\p{L}/u.test(value)) error = "Please enter a city name.";
  return { value: value, error: error };
}

function validateCountry(input) {
  var value = normalizeText(input).toUpperCase();
  var error = COUNTRY_CODES.indexOf(value) !== -1 ? "" : "Please choose a country from the list.";
  return { value: value, error: error };
}

function validateRegion(input, country) {
  var value = normalizeText(input);
  if (country === "US") {
    var code = value.toUpperCase();
    return {
      value: code,
      error: US_STATE_CODES.indexOf(code) !== -1 ? "" : "Please choose a state or district."
    };
  }
  var error = Array.from(value).length > 60 ? "Please keep this to 60 characters or fewer." : "";
  return { value: value, error: error };
}

function validatePostalCode(input, country) {
  var value = normalizeText(input).toUpperCase();
  var error = "";
  if (value === "") {
    error = "Please enter your postal code.";
  } else if (country === "US" ? !US_POSTAL_PATTERN.test(value) : !INTERNATIONAL_POSTAL_PATTERN.test(value)) {
    error = country === "US"
      ? "Enter a 5-digit ZIP code, or ZIP+4 such as 12345-6789."
      : "Enter a valid postal code.";
  }
  return { value: value, error: error };
}

// Validates every address field. The country is checked first because region and postal rules depend on it.
function validateAddressFields(input) {
  var country = validateCountry(input.country);
  return {
    name: validateName(input.name),
    email: validateEmail(input.email),
    addressLine1: validateAddressLine1(input.addressLine1),
    addressLine2: validateAddressLine2(input.addressLine2),
    city: validateCity(input.city),
    country: country,
    region: validateRegion(input.region, country.value),
    postalCode: validatePostalCode(input.postalCode, country.value)
  };
}

function hasErrors(results) {
  return Object.keys(results).some(function (key) { return results[key].error !== ""; });
}

function guardSpreadsheetFormula(value) {
  return /^[=+\-@\t\r]/.test(value) ? "'" + value : value;
}

function getRecentRows(sheet) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  var firstRow = Math.max(2, lastRow - MAX_RECENT_ROWS + 1);
  var rowCount = lastRow - firstRow + 1;
  return sheet.getRange(firstRow, 1, rowCount, ADDRESS_HEADER.length).getValues();
}

function timestampMillis(value) {
  var date = value instanceof Date ? value : new Date(value);
  var millis = date.getTime();
  return isFinite(millis) ? millis : null;
}

// Row columns follow ADDRESS_HEADER: 0 timestamp, 1 name, 2 address line 1, 6 postal code.
// Values are compared as strings because Sheets may store numeric-looking postal codes as numbers.
function isDuplicate(rows, fields, now) {
  var nowMillis = now.getTime();
  for (var i = 0; i < rows.length; i += 1) {
    var rowMillis = timestampMillis(rows[i][0]);
    if (rowMillis === null) continue;
    if (
      String(rows[i][1]) === fields.name.value &&
      String(rows[i][2]) === fields.addressLine1.value &&
      String(rows[i][6]) === fields.postalCode.value &&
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

function notifyOwner(fields, timestamp) {
  try {
    var recipient = String(
      PropertiesService.getScriptProperties().getProperty("NOTIFY_EMAIL") || ""
    ).trim();
    if (!recipient) return;

    var subject = "Wedding address: " + fields.name.value;
    var message = [
      "Name: " + fields.name.value,
      "Address line 1: " + fields.addressLine1.value,
      "Address line 2: " + fields.addressLine2.value,
      "City: " + fields.city.value,
      "State / Region: " + fields.region.value,
      "Postal code: " + fields.postalCode.value,
      "Country: " + fields.country.value,
      "Email: " + fields.email.value,
      "Timestamp: " + timestamp.toISOString()
    ].join("\n");
    MailApp.sendEmail(recipient, subject, message);
  } catch (error) {
    console.error("Address notification failed", error);
  }
}

function jsonResponse(value) {
  return ContentService
    .createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
