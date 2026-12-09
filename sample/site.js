const pageLoader = document.createElement("div");
pageLoader.className = "page-loader";
pageLoader.setAttribute("aria-hidden", "true");
pageLoader.innerHTML = `
  <div class="page-loader-content" role="status" aria-live="polite">
    <span class="page-loader-mark" aria-hidden="true">7M</span>
    <span class="page-loader-spinner" aria-hidden="true"></span>
    <span class="page-loader-label">Loading 7MGD</span>
  </div>
`;
document.body.append(pageLoader);

function showPageLoader() {
  pageLoader.classList.add("is-visible");
  pageLoader.setAttribute("aria-hidden", "false");
}

function hidePageLoader() {
  pageLoader.classList.remove("is-visible");
  pageLoader.setAttribute("aria-hidden", "true");
}

if (document.readyState !== "complete") {
  showPageLoader();
  window.addEventListener("load", hidePageLoader, { once: true });
}

window.addEventListener("pageshow", hidePageLoader);
document.addEventListener("click", (event) => {
  const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
  if (
    !link ||
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    link.hasAttribute("download") ||
    (link.target && link.target !== "_self")
  ) {
    return;
  }

  const destination = new URL(link.href, window.location.href);
  if (
    destination.origin !== window.location.origin ||
    (destination.pathname === window.location.pathname &&
      destination.search === window.location.search)
  ) {
    return;
  }

  showPageLoader();
}, true);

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

const inquiryForm = document.querySelector("#inquiry-form");
if (inquiryForm) {
  inquiryForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;

    const status = document.querySelector("#form-status");
    const submitButton = form.querySelector('button[type="submit"]');
    status.textContent = "Sending your inquiry...";
    submitButton.disabled = true;

    try {
      const response = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(form)))
      });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "We couldn't send your inquiry. Please try again.");
      }

      form.reset();
      status.textContent = "Your inquiry has been sent. A confirmation email is on its way.";
    } catch (error) {
      status.textContent = error.message || "We couldn't send your inquiry. Please try again later.";
    } finally {
      submitButton.disabled = false;
    }
  });
}
