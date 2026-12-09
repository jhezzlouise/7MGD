const authStatus = document.querySelector("#auth-status");
const loginPanel = document.querySelector("#login-panel");
const setupPanel = document.querySelector("#setup-panel");
const accountPanel = document.querySelector("#account-panel");
const logoutButton = document.querySelector("#logout-button");

function showStatus(message, isError) {
  authStatus.textContent = message;
  authStatus.classList.toggle("is-error", Boolean(isError));
}

async function submitAuthForm(form, endpoint) {
  const submitButton = form.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  showStatus("", false);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.fromEntries(new FormData(form)))
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Unable to complete the request.");
    if (endpoint === "/api/admin/login" || endpoint === "/api/admin/register" && accountPanel.hidden) {
      window.location.assign("/admin-quotation.html");
      return;
    }
    if (endpoint === "/api/admin/register" && !accountPanel.hidden) {
      form.reset();
      showStatus("Admin account created.", false);
      return;
    }
    form.reset();
    showStatus("Account created. You can now sign in.", false);
  } catch (error) {
    showStatus(error.message, true);
  } finally {
    submitButton.disabled = false;
  }
}

document.querySelector("#login-form").addEventListener("submit", (event) => {
  event.preventDefault();
  submitAuthForm(event.currentTarget, "/api/admin/login");
});
document.querySelector("#setup-form").addEventListener("submit", (event) => {
  event.preventDefault();
  submitAuthForm(event.currentTarget, "/api/admin/register");
});
document.querySelector("#account-form").addEventListener("submit", (event) => {
  event.preventDefault();
  submitAuthForm(event.currentTarget, "/api/admin/register");
});
logoutButton.addEventListener("click", async () => {
  logoutButton.disabled = true;
  try {
    const response = await fetch("/api/admin/logout", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: "{}"
    });
    if (!response.ok) throw new Error("Unable to sign out. Please try again.");
    window.location.assign("/admin-login.html");
  } catch (error) {
    showStatus(error.message, true);
    logoutButton.disabled = false;
  }
});

fetch("/api/admin/status", { credentials: "same-origin", cache: "no-store" })
  .then(async (response) => {
    if (!response.ok) throw new Error("Unable to check admin status.");
    return response.json();
  })
  .then((status) => {
    if (status.authenticated) {
      document.querySelector("#auth-title").textContent = "Admin accounts";
      document.querySelector(".admin-auth-intro").hidden = true;
      document.querySelector("#signed-in-email").textContent = `Signed in as ${status.email}`;
      accountPanel.hidden = false;
      logoutButton.hidden = false;
      return;
    }
    if (status.setupAvailable) {
      document.querySelector("#auth-title").textContent = "Set up admin access";
      document.querySelector(".admin-auth-intro").textContent = "Create the first administrator account to protect the quotation builder.";
      setupPanel.hidden = false;
      return;
    }
    if (!status.adminConfigured) {
      showStatus("Admin setup is not enabled. The site owner must configure ADMIN_SETUP_TOKEN.", true);
      return;
    }
    loginPanel.hidden = false;
  })
  .catch((error) => showStatus(error.message, true));
