// The Apps Script /exec URL; when empty, sends are mocked.
const ENDPOINT_URL = "https://script.google.com/macros/s/AKfycbzkjVEkyDZEVR3bqaO2Xi-x5pHmGt9WpybIbfcDFtaz1C-dW-w1PMAwBZfBr_zT2pD_/exec";

const addressForm = document.querySelector("#address-form");
const honeypotInput = document.querySelector("#website");
const addressHint = document.querySelector("#address-hint");
const addressSubmit = document.querySelector("#address-submit");
const addressStatus = document.querySelector("#address-status");
const countrySelect = document.querySelector("#country");
const regionSelect = document.querySelector("#region-select");
const regionText = document.querySelector("#region-text");
const regionSelectField = document.querySelector("#region-select-field");
const regionTextField = document.querySelector("#region-text-field");
const regionSelectError = document.querySelector("#region-select-error");
const regionTextError = document.querySelector("#region-text-error");

// Controls for each validated field, and the error element that shows its message.
const inputs = {
  name: document.querySelector("#guest-name"),
  email: document.querySelector("#guest-email"),
  addressLine1: document.querySelector("#address-line1"),
  addressLine2: document.querySelector("#address-line2"),
  city: document.querySelector("#city"),
  country: countrySelect,
  postalCode: document.querySelector("#postal-code"),
};
const errorElements = {
  name: document.querySelector("#name-error"),
  email: document.querySelector("#email-error"),
  addressLine1: document.querySelector("#address-line1-error"),
  addressLine2: document.querySelector("#address-line2-error"),
  city: document.querySelector("#city-error"),
  country: document.querySelector("#country-error"),
  postalCode: document.querySelector("#postal-code-error"),
};

// Maps each form control's name attribute to its field key.
const keyByFieldName = {
  name: "name",
  email: "email",
  "address-line1": "addressLine1",
  "address-line2": "addressLine2",
  city: "city",
  region: "region",
  "postal-code": "postalCode",
  country: "country",
};

// `?mock=fail` simulates a failed send for testing.
const mockFailure = new URLSearchParams(window.location.search).get("mock") === "fail";

const FIELD_KEYS = Object.values(keyByFieldName);
const touchedFields = new Set();
let isSendingAddress = false;

// Keep these rules identical to the validators in apps-script/Code.gs.
const COUNTRY_CODES = [
  "AL", "AD", "AM", "AT", "AZ", "BY", "BE", "BA", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR",
  "GE", "DE", "GR", "HU", "IS", "IE", "IT", "LV", "LI", "LT", "LU", "MT", "MD", "MC", "ME", "NL",
  "MK", "NO", "PL", "PT", "RO", "SM", "RS", "SK", "SI", "ES", "SE", "CH", "TR", "UA", "GB", "US", "VA",
];
const US_STATE_CODES = [
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "HI", "ID", "IL", "IN", "IA",
  "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM",
  "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA",
  "WV", "WI", "WY",
];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const US_POSTAL_PATTERN = /^\d{5}(-\d{4})?$/;
const INTERNATIONAL_POSTAL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 -]{1,10}[A-Za-z0-9]$/;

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
  const value = normalizeText(input);
  let error = "";
  if (value === "") error = "Please enter your name.";
  else if (Array.from(value).length > 80) error = "Please keep your name to 80 characters or fewer.";
  return { value, error };
}

function validateEmail(input) {
  const value = normalizeText(input);
  let error = "";
  if (value === "") error = "Please enter your email address.";
  else if (Array.from(value).length > 254 || !EMAIL_PATTERN.test(value)) error = "Please enter a valid email address.";
  return { value, error };
}

function validateAddressLine1(input) {
  const value = normalizeText(input);
  let error = "";
  if (value === "") error = "Please enter your street address.";
  else if (Array.from(value).length > 100) error = "Please keep this line to 100 characters or fewer.";
  else if (!/\p{L}/u.test(value) || !/\d/.test(value)) error = "Include a house or street number and a street name.";
  return { value, error };
}

function validateAddressLine2(input) {
  const value = normalizeText(input);
  const error = Array.from(value).length > 100 ? "Please keep this line to 100 characters or fewer." : "";
  return { value, error };
}

function validateCity(input) {
  const value = normalizeText(input);
  let error = "";
  if (value === "") error = "Please enter your city.";
  else if (Array.from(value).length > 60) error = "Please keep your city to 60 characters or fewer.";
  else if (!/\p{L}/u.test(value)) error = "Please enter a city name.";
  return { value, error };
}

function validateCountry(input) {
  const value = normalizeText(input).toUpperCase();
  const error = COUNTRY_CODES.includes(value) ? "" : "Please choose a country from the list.";
  return { value, error };
}

function validateRegion(input, country) {
  const value = normalizeText(input);
  if (country === "US") {
    const code = value.toUpperCase();
    return { value: code, error: US_STATE_CODES.includes(code) ? "" : "Please choose a state or district." };
  }
  const error = Array.from(value).length > 60 ? "Please keep this to 60 characters or fewer." : "";
  return { value, error };
}

function validatePostalCode(input, country) {
  const value = normalizeText(input).toUpperCase();
  let error = "";
  if (value === "") {
    error = "Please enter your postal code.";
  } else if (country === "US" ? !US_POSTAL_PATTERN.test(value) : !INTERNATIONAL_POSTAL_PATTERN.test(value)) {
    error = country === "US"
      ? "Enter a 5-digit ZIP code, or ZIP+4 such as 12345-6789."
      : "Enter a valid postal code.";
  }
  return { value, error };
}

// Validates every address field. The country is checked first because region and postal rules depend on it.
function validateAddressFields(input) {
  const country = validateCountry(input.country);
  return {
    name: validateName(input.name),
    email: validateEmail(input.email),
    addressLine1: validateAddressLine1(input.addressLine1),
    addressLine2: validateAddressLine2(input.addressLine2),
    city: validateCity(input.city),
    country,
    region: validateRegion(input.region, country.value),
    postalCode: validatePostalCode(input.postalCode, country.value),
  };
}

function hasErrors(results) {
  return Object.values(results).some((result) => result.error !== "");
}

// Moves focus to the first invalid field in page order. Disabled controls (the hidden region field) are skipped.
function focusFirstInvalid(results) {
  const firstInvalid = Array.from(addressForm.elements).find((element) => {
    const key = keyByFieldName[element.name];
    return key && !element.disabled && results[key].error !== "";
  });
  if (firstInvalid) firstInvalid.focus();
}

function showFieldError(input, errorElement, message) {
  errorElement.textContent = message;
  input.setAttribute("aria-invalid", String(Boolean(message)));
}

function submitResponse(payload) {
  if (!ENDPOINT_URL) return submitMockResponse();

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 15000);

  return fetch(ENDPOINT_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload),
    signal: controller.signal,
  }).then((response) => {
    if (!response.ok) throw new Error("Submission failed");
    return response.json();
  }).then((result) => {
    if (!result || result.ok !== true) throw new Error("Submission rejected");
    return result;
  }).finally(() => {
    window.clearTimeout(timeoutId);
  });
}

function submitMockResponse() {
  return new Promise((resolve, reject) => {
    window.setTimeout(() => {
      if (mockFailure) {
        reject(new Error("Mock submission failed"));
      } else {
        resolve({ ok: true });
      }
    }, 800);
  });
}

const detailsDialog = document.querySelector("#details");
const openDetails = document.querySelector("#open-details");
const closeDetails = document.querySelector("#close-details");

openDetails.addEventListener("click", (event) => {
  event.preventDefault();
  detailsDialog.showModal();
});

closeDetails.addEventListener("click", () => detailsDialog.close());

detailsDialog.addEventListener("click", (event) => {
  if (event.target === detailsDialog) detailsDialog.close();
});

function showRegionControl() {
  const isUnitedStates = countrySelect.value === "US";
  regionSelectField.hidden = !isUnitedStates;
  regionSelect.disabled = !isUnitedStates;
  regionTextField.hidden = isUnitedStates;
  regionText.disabled = isUnitedStates;
}

function readAddressInput() {
  const values = Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key, input.value]));
  values.region = countrySelect.value === "US" ? regionSelect.value : regionText.value;
  return values;
}

// Re-checks every field and shows errors only for fields the user has touched. The hint shows while anything is invalid.
// Send is disabled only while a send is in progress; an invalid form is reported on click instead.
function updateAddressState() {
  showRegionControl();
  const results = validateAddressFields(readAddressInput());
  const isUnitedStates = countrySelect.value === "US";
  const shownError = (key) => (touchedFields.has(key) ? results[key].error : "");

  Object.keys(inputs).forEach((key) => {
    showFieldError(inputs[key], errorElements[key], shownError(key));
  });
  showFieldError(regionSelect, regionSelectError, isUnitedStates ? shownError("region") : "");
  showFieldError(regionText, regionTextError, isUnitedStates ? "" : shownError("region"));

  addressSubmit.disabled = isSendingAddress;
  addressHint.textContent = hasErrors(results) ? "Please complete all fields before sending." : "";
  return results;
}

// Blur and change mark a field as touched. Change also catches autofill and select choices.
function markTouched(event) {
  const key = keyByFieldName[event.target.name];
  if (key) touchedFields.add(key);
  updateAddressState();
}

function clearAddressFields() {
  closeSuggestions();
  ["addressLine1", "addressLine2", "city", "postalCode"].forEach((key) => {
    inputs[key].value = "";
    touchedFields.delete(key);
  });
  regionSelect.value = "";
  regionText.value = "";
  touchedFields.delete("region");
}

// Address suggestions come from Photon (photon.komoot.io). Only the browser calls it; the server never does.
const PHOTON_URL = "https://photon.komoot.io/api/";
const SUGGESTION_MIN_LENGTH = 3;
const SUGGESTION_DEBOUNCE_MS = 300;
const SUGGESTION_TIMEOUT_MS = 5000;
const SUGGESTION_LIMIT = 5;
const suggestionList = document.querySelector("#address-suggestions");
let suggestionTimer = 0;
let suggestionController = null;
let visibleSuggestions = [];
let activeSuggestionIndex = -1;

// Finds the US region code for a state name from Photon (e.g. "New York" -> "NY"). Returns "" if unknown.
function findUnitedStatesCode(stateName) {
  const wanted = normalizeText(stateName).toLowerCase();
  if (wanted === "") return "";
  const option = Array.from(regionSelect.options).find((item) => item.textContent.trim().toLowerCase() === wanted);
  return option ? option.value : "";
}

// Countries that write the house number before the street. All other countries are street first ("Nørregade 10").
const NUMBER_FIRST_COUNTRIES = ["US", "CA", "GB", "IE", "AU", "NZ", "FR"];

// Turns one Photon feature into the values a suggestion fills. Returns null when there is no street line.
function toSuggestion(feature) {
  const properties = (feature && feature.properties) || {};
  const countryCode = normalizeText(properties.countrycode).toUpperCase();
  const street = normalizeText(properties.street);
  const number = normalizeText(properties.housenumber);
  let line1 = normalizeText(properties.name);
  if (street && !number) line1 = street;
  else if (street && NUMBER_FIRST_COUNTRIES.includes(countryCode)) line1 = `${number} ${street}`;
  else if (street) line1 = `${street} ${number}`;
  if (line1 === "") return null;
  return {
    countryCode,
    line1,
    city: normalizeText(properties.city),
    state: normalizeText(properties.state),
    postalCode: normalizeText(properties.postcode),
  };
}

function suggestionLabel(suggestion) {
  return [suggestion.line1, suggestion.city, suggestion.state, suggestion.postalCode].filter(Boolean).join(", ");
}

function renderSuggestions(suggestions) {
  visibleSuggestions = suggestions;
  activeSuggestionIndex = -1;
  const options = suggestions.map((suggestion, index) => {
    const option = document.createElement("li");
    option.id = `address-suggestion-${index}`;
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", "false");
    option.textContent = suggestionLabel(suggestion);
    // Keeps focus in the address field while the guest clicks an option.
    option.addEventListener("mousedown", (event) => event.preventDefault());
    option.addEventListener("click", () => chooseSuggestion(index));
    return option;
  });
  suggestionList.replaceChildren(...options);
  suggestionList.hidden = options.length === 0;
  inputs.addressLine1.setAttribute("aria-expanded", String(options.length > 0));
  inputs.addressLine1.removeAttribute("aria-activedescendant");
}

function setActiveSuggestion(index) {
  activeSuggestionIndex = index;
  Array.from(suggestionList.children).forEach((option, optionIndex) => {
    option.setAttribute("aria-selected", String(optionIndex === index));
  });
  if (index === -1) {
    inputs.addressLine1.removeAttribute("aria-activedescendant");
  } else {
    inputs.addressLine1.setAttribute("aria-activedescendant", `address-suggestion-${index}`);
  }
}

function closeSuggestions() {
  window.clearTimeout(suggestionTimer);
  if (suggestionController) suggestionController.abort();
  suggestionController = null;
  renderSuggestions([]);
}

// Danish floor and door after the house number without a comma, e.g. "Store Mølle Vej 5 6 tv." or "Vej 5 st. th".
// A floor ("st.", "kl." or "2.") must be followed by a door, or be a floor marker itself, so "Vej 5 12" is not split.
const DANISH_UNIT_PATTERN = /^(.*?\d+\s?[A-Za-z]?)\s+((?:(?:st|kl|\d{1,2})(?:\.\s*|\s+)(?:tv|th|mf|\d{1,3})\.?)|(?:st|kl)\.?|\d{1,2}\.)$/i;

// Splits the typed street line into the part to search for and a unit (e.g. "6 tv.") that is added to each
// suggestion's street line. The unit is whatever follows the first comma, or the floor and door for Danish addresses.
function splitTypedLine() {
  const typedLine = normalizeText(inputs.addressLine1.value);
  const commaIndex = typedLine.indexOf(",");
  if (commaIndex !== -1) {
    return { query: normalizeText(typedLine.slice(0, commaIndex)), unit: normalizeText(typedLine.slice(commaIndex + 1)) };
  }
  const danish = countrySelect.value === "DK" ? DANISH_UNIT_PATTERN.exec(typedLine) : null;
  return danish ? { query: danish[1], unit: danish[2] } : { query: typedLine, unit: "" };
}

// Only suggestions for the selected country are shown. Any failure or a 5-second timeout shows nothing.
async function fetchSuggestions(query) {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), SUGGESTION_TIMEOUT_MS);
  suggestionController = controller;
  const params = new URLSearchParams({ q: query, limit: String(SUGGESTION_LIMIT), lang: "en" });

  try {
    const response = await fetch(`${PHOTON_URL}?${params}`, { signal: controller.signal });
    if (!response.ok) throw new Error("Address lookup failed");
    const data = await response.json();
    if (controller.signal.aborted) return;

    const country = countrySelect.value.toUpperCase();
    const unit = splitTypedLine().unit;
    const features = Array.isArray(data.features) ? data.features : [];
    renderSuggestions(features
      .map(toSuggestion)
      .filter((suggestion) => suggestion && suggestion.countryCode === country)
      .map((suggestion) => (unit ? { ...suggestion, line1: `${suggestion.line1}, ${unit}` } : suggestion)));
  } catch {
    // Manual entry keeps working, so a failed lookup is silent.
    if (suggestionController === controller) closeSuggestions();
  } finally {
    window.clearTimeout(timeoutId);
    if (suggestionController === controller) suggestionController = null;
  }
}

function chooseSuggestion(index) {
  const suggestion = visibleSuggestions[index];
  if (!suggestion) return;

  // Line 2 is left alone. Empty suggestion fields keep what the guest already typed.
  inputs.addressLine1.value = suggestion.line1;
  if (suggestion.city) inputs.city.value = suggestion.city;
  if (suggestion.postalCode) inputs.postalCode.value = suggestion.postalCode;
  if (countrySelect.value === "US") {
    regionSelect.value = findUnitedStatesCode(suggestion.state);
  } else if (suggestion.state) {
    regionText.value = suggestion.state;
  }

  ["addressLine1", "city", "postalCode", "region"].forEach((key) => touchedFields.add(key));
  closeSuggestions();
  updateAddressState();
}

inputs.addressLine1.addEventListener("input", () => {
  closeSuggestions();
  const { query } = splitTypedLine();
  if (Array.from(query).length < SUGGESTION_MIN_LENGTH) return;
  suggestionTimer = window.setTimeout(() => fetchSuggestions(query), SUGGESTION_DEBOUNCE_MS);
});

inputs.addressLine1.addEventListener("keydown", (event) => {
  if (suggestionList.hidden) return;
  const count = visibleSuggestions.length;

  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    const step = event.key === "ArrowDown" ? 1 : -1;
    const next = activeSuggestionIndex === -1
      ? (step === 1 ? 0 : count - 1)
      : (activeSuggestionIndex + step + count) % count;
    setActiveSuggestion(next);
  } else if (event.key === "Enter" && activeSuggestionIndex !== -1) {
    event.preventDefault();
    chooseSuggestion(activeSuggestionIndex);
  } else if (event.key === "Escape") {
    // Closes only the list. A second Escape closes the dialog.
    event.preventDefault();
    closeSuggestions();
  } else if (event.key === "Tab") {
    closeSuggestions();
  }
});

inputs.addressLine1.addEventListener("blur", () => {
  // Waits briefly so a click on an option still registers before the list closes.
  window.setTimeout(() => {
    if (document.activeElement !== inputs.addressLine1) closeSuggestions();
  }, 150);
});

addressForm.addEventListener("input", (event) => {
  addressStatus.textContent = "";
  // A non-empty value that already fails its rule shows its error while typing. Empty fields wait for blur.
  const key = keyByFieldName[event.target.name];
  if (key && event.target.value.trim() !== "" && validateAddressFields(readAddressInput())[key].error) {
    touchedFields.add(key);
  }
  updateAddressState();
});

addressForm.addEventListener("focusout", markTouched);
addressForm.addEventListener("change", markTouched);

addressForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  closeSuggestions();
  FIELD_KEYS.forEach((key) => touchedFields.add(key));
  const results = updateAddressState();
  if (isSendingAddress) return;
  if (hasErrors(results)) {
    focusFirstInvalid(results);
    return;
  }

  const payload = { type: "address", website: honeypotInput.value };
  FIELD_KEYS.forEach((key) => {
    payload[key] = results[key].value;
  });

  isSendingAddress = true;
  addressSubmit.disabled = true;
  addressStatus.textContent = "Sending your address…";
  try {
    await submitResponse(payload);
    clearAddressFields();
    addressStatus.textContent = "Thank you! We've received your address.";
  } catch {
    addressStatus.textContent = "We couldn’t send your address just now. Please try again.";
  }
  isSendingAddress = false;
  updateAddressState();
});

// Runs on load too, so values the browser restored or autofilled are checked.
updateAddressState();
