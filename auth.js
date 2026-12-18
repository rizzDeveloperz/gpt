<<<<<<< HEAD
const form = document.querySelector("#auth-form");
const submitButton = document.querySelector("#submit-button");
const errorMessage = document.querySelector("#auth-error");
const isRegister = window.location.pathname === "/register";

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  errorMessage.textContent = "";
  submitButton.disabled = true;
  const body = {
    email: document.querySelector("#email").value.trim(),
    password: document.querySelector("#password").value,
  };
  try {
    const response = await fetch(isRegister ? "/api/auth/register" : "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "Tidak dapat memproses permintaan.");
    window.location.assign("/");
  } catch (error) {
    errorMessage.textContent = error.message || "Terjadi kesalahan.";
  } finally {
    submitButton.disabled = false;
  }
});
=======
const form = document.querySelector("#auth-form");
const submitButton = document.querySelector("#submit-button");
const errorMessage = document.querySelector("#auth-error");
const isRegister = window.location.pathname === "/register";

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  errorMessage.textContent = "";
  submitButton.disabled = true;
  const body = {
    email: document.querySelector("#email").value.trim(),
    password: document.querySelector("#password").value,
  };
  try {
    const response = await fetch(isRegister ? "/api/auth/register" : "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "Tidak dapat memproses permintaan.");
    window.location.assign("/");
  } catch (error) {
    errorMessage.textContent = error.message || "Terjadi kesalahan.";
  } finally {
    submitButton.disabled = false;
  }
});
>>>>>>> b01f7b2e1628ee29a222b637fe58d2ffe487e179
