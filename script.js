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

const revealSections = [...document.querySelectorAll(".reveal")];
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

if ("IntersectionObserver" in window && !reducedMotion) {
  revealSections.forEach((section) => section.classList.add("reveal-pending"));

  const revealObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-visible");
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -8% 0px" });

  revealSections.forEach((section) => revealObserver.observe(section));
} else {
  revealSections.forEach((section) => section.classList.add("is-visible"));
}

const updateScrollCue = () => {
  document.body.classList.toggle("has-scrolled", window.scrollY > 16);
};

window.addEventListener("scroll", updateScrollCue, { passive: true });
updateScrollCue();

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
