const ENDPOINT_URL = "https://script.google.com/macros/s/AKfycbySbdG-N9Ej3UKeiR4ANtjmE4n0L-E2-Chr4oeCJal0OvuRrVCcWe--vhlTi5s-n3Qj/exec";

const form = document.querySelector("#rsvp-form");
const invitation = document.querySelector("#invitation");
const nameInput = document.querySelector("#guest-name");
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

const mockFailure = new URLSearchParams(window.location.search).get("mock") === "fail";

let isSubmitting = false;
let lastAnswer = "";

function getValidName() {
  const name = nameInput.value.trim();
  const length = Array.from(name).length;
  return length >= 1 && length <= 80 ? name : "";
}

function updateNameState() {
  const name = nameInput.value.trim();
  const length = Array.from(name).length;
  const validName = Boolean(getValidName());
  const disabled = !validName || isSubmitting;

  answerButtons.forEach((button) => {
    button.disabled = disabled;
  });
  nameInput.setAttribute("aria-invalid", String(Boolean(name) && length > 80));
  interactionHint.textContent = length > 80
    ? "Please keep your name to 80 characters or fewer."
    : isSubmitting
      ? "Sending your answer…"
      : validName
        ? "Choose Yes or No to send your reply."
        : "Enter your name to enable your answer.";
}

function beginSubmission(answer) {
  const name = getValidName();
  if (!name || isSubmitting) return;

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

const addressForm = document.querySelector("#address-form");
const addressName = document.querySelector("#address-name");
const addressInput = document.querySelector("#address-input");
const addressHoneypot = document.querySelector("#address-website");
const addressSubmit = document.querySelector("#address-submit");
const addressStatus = document.querySelector("#address-status");

function getAddressPayload() {
  const name = addressName.value.trim();
  const address = addressInput.value.trim();
  const nameLength = Array.from(name).length;
  const addressLength = Array.from(address).length;
  if (nameLength < 1 || nameLength > 80 || addressLength < 1 || addressLength > 300) return null;
  return { type: "address", name, address, website: addressHoneypot.value };
}

function updateAddressState() {
  addressSubmit.disabled = !getAddressPayload();
}

[addressName, addressInput].forEach((field) => {
  field.addEventListener("input", () => {
    addressStatus.textContent = "";
    updateAddressState();
  });
});

addressForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const payload = getAddressPayload();
  if (!payload) return;

  addressSubmit.disabled = true;
  addressStatus.textContent = "Sending your address…";
  try {
    await submitResponse(payload);
    addressForm.reset();
    addressStatus.textContent = "Thank you! We've received your address.";
  } catch {
    addressStatus.textContent = "We couldn’t send your address just now. Please try again.";
  }
  updateAddressState();
});
