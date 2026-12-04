const menuButton = document.querySelector(".menu-toggle");
const navigation = document.querySelector(".nav-links");

if (menuButton && navigation) {
  menuButton.addEventListener("click", () => {
    const isExpanded = menuButton.getAttribute("aria-expanded") === "true";
    menuButton.setAttribute("aria-expanded", String(!isExpanded));
    navigation.classList.toggle("is-open", !isExpanded);
  });

  navigation.addEventListener("click", (event) => {
    if (event.target.closest("a")) {
      menuButton.setAttribute("aria-expanded", "false");
      navigation.classList.remove("is-open");
    }
  });
}

const quoteForm = document.querySelector("#quote-form");
if (quoteForm) {
  quoteForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;

    const status = document.querySelector("#form-status");
    const submitButton = form.querySelector('button[type="submit"]');
    status.textContent = "Sending your enquiry...";
    submitButton.disabled = true;

    try {
      const response = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(form)))
      });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "We couldn't send your enquiry. Please try again.");
      }

      form.reset();
      status.textContent = "Your enquiry has been sent. A confirmation email is on its way.";
    } catch (error) {
      status.textContent = error.message || "We couldn't send your enquiry. Please try again later.";
    } finally {
      submitButton.disabled = false;
    }
  });
}
