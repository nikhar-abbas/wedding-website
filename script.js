const ENDPOINT_URL = "https://script.google.com/macros/s/AKfycbySbdG-N9Ej3UKeiR4ANtjmE4n0L-E2-Chr4oeCJal0OvuRrVCcWe--vhlTi5s-n3Qj/exec";

const form = document.querySelector("#rsvp-form");
const invitation = document.querySelector("#invitation");
const nameInput = document.querySelector("#guest-name");
const nameError = document.querySelector("#name-error");
const honeypotInput = document.querySelector("#website");
const interactionHint = document.querySelector("#interaction-hint");
const answerButtons = [...document.querySelectorAll(".answer-button")];
const formStatus = document.querySelector("#form-status");
const errorPanel = document.querySelector("#error-panel");
const tryAgainButton = document.querySelector("#try-again");
const thankYou = document.querySelector("#thank-you");
const thankYouHeading = document.querySelector("#thank-you-heading");
const thankYouCopy = document.querySelector("#thank-you-copy");
const changeAnswerButton = document.querySelector("#change-answer");

const addressForm = document.querySelector("#address-form");
const addressInput = document.querySelector("#address-input");
const addressError = document.querySelector("#address-error");
const addressHint = document.querySelector("#address-hint");
const addressSubmit = document.querySelector("#address-submit");
const addressStatus = document.querySelector("#address-status");

const mockFailure = new URLSearchParams(window.location.search).get("mock") === "fail";

const NAME_MAX_LENGTH = 80;
const ADDRESS_MIN_LENGTH = 5;
const ADDRESS_MAX_LENGTH = 300;

let isSubmitting = false;
let isSendingAddress = false;
let lastAnswer = "";
let nameTouched = false;
let addressTouched = false;

// Keep these rules in sync with validateName / validateAddress in apps-script/Code.gs.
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
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length > 0)
    .join("\n");
}

// Returns the normalized name and an error message ("" when valid).
function validateName(value) {
  const name = normalizeName(value);
  const length = Array.from(name).length;
  if (length === 0) return { value: name, error: "Please enter your name." };
  if (length > NAME_MAX_LENGTH) {
    return { value: name, error: `Please keep your name to ${NAME_MAX_LENGTH} characters or fewer.` };
  }
  return { value: name, error: "" };
}

// Returns the normalized address and an error message ("" when valid).
function validateAddress(value) {
  const address = normalizeAddress(value);
  const length = Array.from(address).length;
  let error = "";
  if (length === 0) {
    error = "Please enter your address.";
  } else if (length < ADDRESS_MIN_LENGTH) {
    error = "Please enter your full address, including the street and city.";
  } else if (length > ADDRESS_MAX_LENGTH) {
    error = `Please keep your address to ${ADDRESS_MAX_LENGTH} characters or fewer.`;
  } else if (!/\d/.test(address)) {
    error = "Please include the house or street number.";
  } else if (!/\p{L}/u.test(address)) {
    error = "Please include the street and city names.";
  } else if (address.split(/\s+/).length < 2) {
    error = "Please include at least two words, such as your street and city.";
  }
  return { value: address, error };
}

function showFieldError(input, errorElement, message) {
  errorElement.textContent = message;
  input.setAttribute("aria-invalid", String(Boolean(message)));
}

function updateNameState() {
  const { error } = validateName(nameInput.value);
  const validName = !error;

  answerButtons.forEach((button) => {
    button.disabled = !validName || isSubmitting;
  });
  showFieldError(nameInput, nameError, nameTouched ? error : "");
  interactionHint.textContent = isSubmitting
    ? "Sending your answer…"
    : validName
      ? "Choose Yes or No to send your reply."
      : "Enter your name to enable your answer.";
}

function beginSubmission(answer) {
  const { value: name, error } = validateName(nameInput.value);
  if (error || isSubmitting) return;

  lastAnswer = answer;
  submitAnswer({ name, answer, website: honeypotInput.value });
}

async function submitAnswer(payload) {
  isSubmitting = true;
  errorPanel.hidden = true;
  formStatus.textContent = "Sending your answer…";
  nameInput.disabled = true;
  invitation.setAttribute("aria-busy", "true");
  updateNameState();

  try {
    await submitResponse(payload);
    showThankYou(payload.name, payload.answer);
  } catch {
    isSubmitting = false;
    nameInput.disabled = false;
    invitation.setAttribute("aria-busy", "false");
    formStatus.textContent = "We couldn’t send your answer just now.";
    errorPanel.hidden = false;
    updateNameState();
    tryAgainButton.focus();
  }
}

function showThankYou(name, answer) {
  const copy = answer === "yes"
    ? thankYouCopy.dataset.copyYes
    : thankYouCopy.dataset.copyNo;

  thankYouCopy.textContent = copy.replace("{name}", name);
  form.hidden = true;
  thankYou.hidden = false;
  invitation.setAttribute("aria-busy", "false");
  thankYouHeading.focus();
}

function returnToForm() {
  isSubmitting = false;
  invitation.setAttribute("aria-busy", "false");
  errorPanel.hidden = true;
  formStatus.textContent = "";
  nameInput.disabled = false;
  form.hidden = false;
  thankYou.hidden = true;
  updateNameState();
  nameInput.focus();
}

nameInput.addEventListener("input", () => {
  if (isSubmitting) return;
  errorPanel.hidden = true;
  formStatus.textContent = "";
  updateNameState();
  updateAddressState();
});

nameInput.addEventListener("blur", () => {
  nameTouched = true;
  updateNameState();
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
});

answerButtons.forEach((button) => {
  button.addEventListener("click", () => {
    beginSubmission(button.dataset.answer);
  });
});

tryAgainButton.addEventListener("click", () => {
  errorPanel.hidden = true;
  formStatus.textContent = "";
  updateNameState();
  (lastAnswer === "yes" ? answerButtons[1] : answerButtons[0]).focus();
});

changeAnswerButton.addEventListener("click", returnToForm);

updateNameState();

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

// The address form reuses the shared name field (#guest-name).
function getAddressPayload() {
  const name = validateName(nameInput.value);
  const address = validateAddress(addressInput.value);
  if (name.error || address.error) return null;
  return { type: "address", name: name.value, address: address.value, website: honeypotInput.value };
}

function updateAddressState() {
  const name = validateName(nameInput.value);
  const address = validateAddress(addressInput.value);
  const invalid = Boolean(name.error || address.error);

  addressSubmit.disabled = isSendingAddress || invalid;
  showFieldError(addressInput, addressError, addressTouched ? address.error : "");
  addressHint.textContent = name.error
    ? "Enter your name above to enable sending your address."
    : address.error
      ? "Complete your address to enable sending."
      : "";
}

addressInput.addEventListener("input", () => {
  addressStatus.textContent = "";
  updateAddressState();
});

addressInput.addEventListener("blur", () => {
  addressTouched = true;
  updateAddressState();
});

addressForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const payload = getAddressPayload();
  if (!payload) return;

  isSendingAddress = true;
  addressSubmit.disabled = true;
  addressStatus.textContent = "Sending your address…";
  try {
    await submitResponse(payload);
    addressInput.value = "";
    addressTouched = false;
    addressStatus.textContent = "Thank you! We've received your address.";
  } catch {
    addressStatus.textContent = "We couldn’t send your address just now. Please try again.";
  }
  isSendingAddress = false;
  updateAddressState();
});

updateAddressState();
