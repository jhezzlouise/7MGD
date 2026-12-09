const inquiryList = document.querySelector("#inquiry-list");
const inquiryStatus = document.querySelector("#inquiry-status");
const refreshButton = document.querySelector("#refresh-inquiries");
const logoutButton = document.querySelector("#admin-logout");
const emailStatuses = {
  sending: "Sending email",
  sent: "Email sent",
  failed: "Email failed",
  not_configured: "Email not configured"
};

function appendDetail(container, label, value, href) {
  if (!value) return;
  const row = document.createElement("p");
  const heading = document.createElement("strong");
  heading.textContent = `${label}: `;
  const content = href ? document.createElement("a") : document.createElement("span");
  content.textContent = value;
  if (href) content.href = href;
  row.append(heading, content);
  container.append(row);
}

function renderInquiry(inquiry) {
  const card = document.createElement("article");
  card.className = "admin-inquiry-card";

  const header = document.createElement("div");
  header.className = "admin-inquiry-card-header";
  const title = document.createElement("h3");
  title.textContent = inquiry.name;
  const emailStatus = document.createElement("span");
  emailStatus.className = `admin-inquiry-email-status is-${inquiry.emailStatus || "unknown"}`;
  emailStatus.textContent = emailStatuses[inquiry.emailStatus] || "Email status unknown";
  const timestamp = document.createElement("time");
  timestamp.dateTime = inquiry.createdAt;
  const submittedAt = new Date(inquiry.createdAt);
  timestamp.textContent = Number.isNaN(submittedAt.getTime())
    ? "Submission time unavailable"
    : `Received ${submittedAt.toLocaleString()}`;
  header.append(title, emailStatus, timestamp);

  const contact = document.createElement("div");
  contact.className = "admin-inquiry-contact";
  appendDetail(contact, "Email", inquiry.email, `mailto:${inquiry.email}`);
  appendDetail(contact, "Phone", inquiry.phone, inquiry.phone ? `tel:${inquiry.phone}` : "");
  appendDetail(contact, "Service", inquiry.project);
  appendDetail(contact, "Location", inquiry.location);

  card.append(header, contact);
  if (inquiry.details) {
    const details = document.createElement("p");
    details.className = "admin-inquiry-details";
    details.textContent = inquiry.details;
    card.append(details);
  }
  return card;
}

async function loadInquiries() {
  refreshButton.disabled = true;
  inquiryStatus.textContent = "Loading inquiries...";
  try {
    const response = await fetch("/api/admin/enquiries", {
      credentials: "same-origin",
      cache: "no-store"
    });
    if (response.status === 401) {
      window.location.assign("/admin-login.html");
      return;
    }
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Unable to load customer inquiries.");
    if (!Array.isArray(result.enquiries)) throw new Error("The inquiry list could not be read.");

    inquiryList.replaceChildren();
    for (const inquiry of result.enquiries) inquiryList.append(renderInquiry(inquiry));
    inquiryStatus.textContent = result.enquiries.length
      ? `${result.enquiries.length} customer ${result.enquiries.length === 1 ? "inquiry" : "inquiries"}`
      : "No customer inquiries yet.";
  } catch (error) {
    inquiryStatus.textContent = error.message || "Unable to load customer inquiries.";
  } finally {
    refreshButton.disabled = false;
  }
}

refreshButton.addEventListener("click", loadInquiries);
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
    document.querySelector("#admin-logout-status").textContent = error.message;
    logoutButton.disabled = false;
  }
});

loadInquiries();
