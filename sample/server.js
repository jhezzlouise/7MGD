const http = require("node:http");
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { promisify } = require("node:util");

const root = __dirname;
const scrypt = promisify(crypto.scrypt);
async function loadLocalEnvironment() {
  try {
    const contents = await fs.readFile(path.join(root, ".env"), "utf8");
    for (const line of contents.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
      if (match && !Object.prototype.hasOwnProperty.call(process.env, match[1])) {
        process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2");
      }
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}
const port = Number(process.env.PORT) || 3000;
const adminDataPath = process.env.ADMIN_DATA_PATH || (process.env.RAILWAY_VOLUME_MOUNT_PATH
  ? path.join(process.env.RAILWAY_VOLUME_MOUNT_PATH, "admin-users.json")
  : path.join(root, ".data", "admin-users.json"));
const enquiriesDataPath = process.env.ENQUIRIES_DATA_PATH || path.join(path.dirname(adminDataPath), "customer-enquiries.json");
const adminSetupToken = process.env.ADMIN_SETUP_TOKEN || "";
const sessionLifetimeMs = 8 * 60 * 60 * 1000;
const sessions = new Map();
const loginAttempts = new Map();
let adminRegistrationQueue = Promise.resolve();
let enquiryPersistenceQueue = Promise.resolve();
let customerEnquiries = [];
const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml"
};
const allowedProjects = new Set([
  "Glass doors and panels",
  "Awnings",
  "Cladding",
  "Curtain walls",
  "Skylights",
  "Storefronts",
  "Canopies",
  "Shower enclosures",
  "Other glass or aluminum work"
]);

async function readJson(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (Buffer.byteLength(body) > 16000) {
      const error = new Error("Request is too large.");
      error.status = 413;
      throw error;
    }
  }

  try {
    return JSON.parse(body);
  } catch {
    const error = new Error("Invalid request body.");
    error.status = 400;
    throw error;
  }
}

function cleanText(value, maxLength) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function getSession(request) {
  const cookies = request.headers.cookie || "";
  const token = cookies.split(";").map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith("mgd_admin_session="))
    ?.slice("mgd_admin_session=".length);
  if (!token) return null;
  const session = sessions.get(token);
  if (!session || session.expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }
  return { token, ...session };
}

function isSameOrigin(request) {
  const origin = request.headers.origin;
  if (!origin || !request.headers.host) return false;
  try {
    return new URL(origin).host === request.headers.host;
  } catch {
    return false;
  }
}

function sendSessionCookie(response, token, maxAge) {
  const secure = process.env.NODE_ENV === "production" || process.env.RAILWAY_ENVIRONMENT != null;
  response.setHeader("Set-Cookie", [
    `mgd_admin_session=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${maxAge}`,
    ...(secure ? ["Secure"] : [])
  ].join("; "));
}

function sendJson(response, status, data) {
  response.writeHead(status, {
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8"
  });
  response.end(JSON.stringify(data));
}

async function loadAdminUsers() {
  try {
    const data = JSON.parse(await fs.readFile(adminDataPath, "utf8"));
    if (!Array.isArray(data) || data.some((user) =>
      !user || typeof user.email !== "string" || typeof user.salt !== "string" || typeof user.passwordHash !== "string"
    )) {
      throw new Error("Admin account file has an invalid format.");
    }
    return data;
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

async function saveAdminUsers(users) {
  const directory = path.dirname(adminDataPath);
  await fs.mkdir(directory, { recursive: true });
  const temporaryPath = `${adminDataPath}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(temporaryPath, JSON.stringify(users, null, 2), { mode: 0o600 });
  try {
    await fs.rename(temporaryPath, adminDataPath);
  } catch (error) {
    await fs.rm(temporaryPath, { force: true });
    throw error;
  }
}

async function loadCustomerEnquiries() {
  try {
    const data = JSON.parse(await fs.readFile(enquiriesDataPath, "utf8"));
    if (!Array.isArray(data) || data.some((enquiry) =>
      !enquiry || typeof enquiry.id !== "string" || typeof enquiry.name !== "string" ||
      typeof enquiry.email !== "string" || typeof enquiry.createdAt !== "string"
    )) {
      throw new Error("Customer enquiry file has an invalid format.");
    }
    return data;
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

async function persistCustomerEnquiries() {
  const previousWrite = enquiryPersistenceQueue;
  let releaseWrite;
  enquiryPersistenceQueue = new Promise((resolve) => {
    releaseWrite = resolve;
  });
  await previousWrite;
  const temporaryPath = `${enquiriesDataPath}.${crypto.randomUUID()}.tmp`;
  try {
    await fs.mkdir(path.dirname(enquiriesDataPath), { recursive: true });
    await fs.writeFile(temporaryPath, JSON.stringify(customerEnquiries, null, 2), { mode: 0o600 });
    await fs.rename(temporaryPath, enquiriesDataPath);
  } catch (error) {
    await fs.rm(temporaryPath, { force: true });
    throw error;
  } finally {
    releaseWrite();
  }
}

async function hashPassword(password, salt) {
  return (await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })).toString("hex");
}

function safeCompare(left, right) {
  const leftBuffer = Buffer.from(left, "hex");
  const rightBuffer = Buffer.from(right, "hex");
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function clearExpiredSessions() {
  for (const [token, session] of sessions) {
    if (session.expiresAt <= Date.now()) sessions.delete(token);
  }
}

function isRateLimited(request) {
  const key = request.socket.remoteAddress || "unknown";
  const now = Date.now();
  const attempts = (loginAttempts.get(key) || []).filter((timestamp) => now - timestamp < 15 * 60 * 1000);
  if (attempts.length >= 10) {
    loginAttempts.set(key, attempts);
    return true;
  }
  attempts.push(now);
  loginAttempts.set(key, attempts);
  return false;
}

async function createAdminAccount(request, response, input, adminUsers) {
  const previousRegistration = adminRegistrationQueue;
  let releaseRegistration;
  adminRegistrationQueue = new Promise((resolve) => {
    releaseRegistration = resolve;
  });
  await previousRegistration;
  try {
    const session = getSession(request);
    const isFirstAdmin = adminUsers.length === 0;
    const bootstrapAuthorized = isFirstAdmin && adminSetupToken &&
      typeof input.setupToken === "string" &&
      safeCompare(
        crypto.createHash("sha256").update(input.setupToken).digest("hex"),
        crypto.createHash("sha256").update(adminSetupToken).digest("hex")
      );
    if (!session && !bootstrapAuthorized) {
      return sendJson(response, 403, { error: "An active admin session or valid initial setup token is required." });
    }

    const email = cleanText(input.email, 254).toLowerCase();
    const password = typeof input.password === "string" ? input.password : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12 || password.length > 128) {
      return sendJson(response, 400, { error: "Enter a valid email and a password between 12 and 128 characters." });
    }
    if (adminUsers.some((user) => user.email === email)) {
      return sendJson(response, 409, { error: "An admin account with that email already exists." });
    }

    const salt = crypto.randomBytes(16).toString("hex");
    const user = {
      id: crypto.randomUUID(),
      email,
      salt,
      passwordHash: await hashPassword(password, salt),
      createdAt: new Date().toISOString()
    };
    await saveAdminUsers([...adminUsers, user]);
    adminUsers.push(user);

    if (isFirstAdmin) {
      const token = crypto.randomBytes(32).toString("hex");
      sessions.set(token, { email, expiresAt: Date.now() + sessionLifetimeMs });
      sendSessionCookie(response, token, Math.floor(sessionLifetimeMs / 1000));
    }
    return sendJson(response, 201, { ok: true });
  } finally {
    releaseRegistration();
  }
}

async function processAdminAuth(request, response, pathname, adminUsers) {
  if (pathname === "/api/admin/status") {
    if (request.method !== "GET") {
      response.setHeader("Allow", "GET");
      return sendJson(response, 405, { error: "Method not allowed." });
    }
    const session = getSession(request);
    return sendJson(response, 200, {
      authenticated: Boolean(session),
      email: session?.email || "",
      adminConfigured: adminUsers.length > 0,
      setupAvailable: adminUsers.length === 0 && Boolean(adminSetupToken)
    });
  }

  if (pathname === "/api/admin/enquiries") {
    if (request.method !== "GET") {
      response.setHeader("Allow", "GET");
      return sendJson(response, 405, { error: "Method not allowed." });
    }
    if (!getSession(request)) return sendJson(response, 401, { error: "Admin sign-in is required." });
    const enquiries = [...customerEnquiries].sort((left, right) =>
      right.createdAt.localeCompare(left.createdAt)
    );
    return sendJson(response, 200, { enquiries });
  }

  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return sendJson(response, 405, { error: "Method not allowed." });
  }
  if (!isSameOrigin(request)) return sendJson(response, 403, { error: "Request origin was not accepted." });
  if (pathname !== "/api/admin/logout" && isRateLimited(request)) {
    return sendJson(response, 429, { error: "Too many attempts. Please wait 15 minutes and try again." });
  }

  try {
    const input = await readJson(request);
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return sendJson(response, 400, { error: "Invalid request." });
    }

    if (pathname === "/api/admin/logout") {
      const session = getSession(request);
      if (session) sessions.delete(session.token);
      sendSessionCookie(response, "", 0);
      return sendJson(response, 200, { ok: true });
    }

    if (pathname === "/api/admin/login") {
      const email = cleanText(input.email, 254).toLowerCase();
      const password = typeof input.password === "string" ? input.password : "";
      const user = adminUsers.find((candidate) => candidate.email === email);
      if (password.length > 128) return sendJson(response, 401, { error: "Email or password is incorrect." });
      const passwordHash = await hashPassword(password, user?.salt || "0".repeat(32));
      if (!user || !safeCompare(passwordHash, user.passwordHash)) {
        return sendJson(response, 401, { error: "Email or password is incorrect." });
      }
      const token = crypto.randomBytes(32).toString("hex");
      clearExpiredSessions();
      sessions.set(token, { email: user.email, expiresAt: Date.now() + sessionLifetimeMs });
      sendSessionCookie(response, token, Math.floor(sessionLifetimeMs / 1000));
      return sendJson(response, 200, { ok: true });
    }

    if (pathname === "/api/admin/register") {
      return createAdminAccount(request, response, input, adminUsers);
    }

    return sendJson(response, 404, { error: "Not found." });
  } catch (error) {
    if (error.status) return sendJson(response, error.status, { error: error.message });
    console.error("Unable to process admin authentication request:", error);
    return sendJson(response, 500, { error: "Unable to process the request. Please try again." });
  }
}

async function sendEmail(apiKey, from, to, subject, text, replyTo) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ from, to: [to], subject, text, reply_to: replyTo })
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    console.error("Resend email request failed:", response.status, errorBody);
    throw new Error("Email delivery failed.");
  }
}

async function handleEnquiry(request, response) {
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return sendJson(response, 405, { error: "Method not allowed." });
  }

  try {
    const input = await readJson(request);
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return sendJson(response, 400, { error: "Invalid enquiry details." });
    }
    const name = cleanText(input.name, 120).replace(/[\r\n]/g, " ");
    const email = cleanText(input.email, 254);
    const phone = cleanText(input.phone, 50);
    const project = cleanText(input.project, 100);
    const location = cleanText(input.location, 160);
    const details = cleanText(input.details, 4000);

    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !allowedProjects.has(project)) {
      return sendJson(response, 400, { error: "Please provide a valid name, email, and service." });
    }

    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM;
    const recipient = process.env.ENQUIRY_TO || "7mgdaluminumandglass@gmail.com";
    const enquiry = {
      id: crypto.randomUUID(),
      name,
      email,
      phone,
      project,
      location,
      details,
      createdAt: new Date().toISOString(),
      emailStatus: apiKey && from ? "sending" : "not_configured"
    };
    customerEnquiries.unshift(enquiry);
    try {
      await persistCustomerEnquiries();
    } catch (error) {
      customerEnquiries = customerEnquiries.filter((savedEnquiry) => savedEnquiry.id !== enquiry.id);
      console.error("Unable to save customer inquiry:", error);
      return sendJson(response, 500, {
        error: "We couldn't save your inquiry. Please contact 7MGD directly."
      });
    }

    if (!apiKey || !from) {
      console.error("Email is not configured. Set RESEND_API_KEY and EMAIL_FROM.");
      return sendJson(response, 503, {
        error: "Your inquiry was recorded, but email is not configured yet. Please contact 7MGD directly."
      });
    }

    const enquiryText = [
      `Name: ${name}`,
      `Email: ${email}`,
      `Phone: ${phone || "Not provided"}`,
      `Service: ${project}`,
      `Project location: ${location || "Not provided"}`,
      "",
      "Project details:",
      details || "Not provided"
    ].join("\n");

    try {
      await Promise.all([
        sendEmail(apiKey, from, recipient, `Project inquiry from ${name}`, enquiryText, email),
        sendEmail(
          apiKey,
          from,
          email,
          "We received your 7MGD project inquiry",
          [
            `Hi ${name},`,
            "",
            "Thank you for contacting 7MGD Aluminum & Glass. We received your project inquiry and our team will be in touch.",
            "",
            "Your inquiry:",
            enquiryText,
            "",
            "7MGD Aluminum & Glass",
            "(+63) 927-781-9291"
          ].join("\n")
        )
      ]);
    } catch (error) {
      enquiry.emailStatus = "failed";
      try {
        await persistCustomerEnquiries();
      } catch (persistenceError) {
        console.error("Unable to save enquiry email status:", persistenceError);
      }
      throw error;
    }

    enquiry.emailStatus = "sent";
    enquiry.emailSentAt = new Date().toISOString();
    try {
      await persistCustomerEnquiries();
    } catch (error) {
      console.error("Email sent, but unable to save customer inquiry status:", error);
      return sendJson(response, 500, {
        error: "Your inquiry email was sent, but its delivery status could not be saved. Please contact 7MGD if you need confirmation."
      });
    }

    return sendJson(response, 200, { ok: true });
  } catch (error) {
    if (error.status) {
      return sendJson(response, error.status, { error: error.message });
    }
    console.error("Unable to process enquiry:", error);
    return sendJson(response, 502, { error: "We couldn't send your enquiry. Please try again later." });
  }
}

async function serveFile(request, response) {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    response.writeHead(400).end("Bad request");
    return;
  }

  if (pathname === "/") pathname = "/index.html";
  const filePath = path.resolve(root, `.${pathname}`);
  const extension = path.extname(filePath).toLowerCase();
  if (!filePath.startsWith(root + path.sep) || !mimeTypes[extension]) {
    response.writeHead(404).end("Not found");
    return;
  }

  try {
    const content = await fs.readFile(filePath);
    response.writeHead(200, { "Content-Type": mimeTypes[extension] });
    response.end(content);
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "EISDIR") {
      response.writeHead(404).end("Not found");
      return;
    }
    console.error("Unable to serve file:", error);
    response.writeHead(500).end("Server error");
  }
}

loadLocalEnvironment().then(async () => {
  const adminUsers = await loadAdminUsers();
  customerEnquiries = await loadCustomerEnquiries();
  if (process.env.RAILWAY_ENVIRONMENT && !process.env.ADMIN_DATA_PATH && !process.env.RAILWAY_VOLUME_MOUNT_PATH) {
    console.warn("Admin accounts are stored on ephemeral disk. Mount a Railway volume and set ADMIN_DATA_PATH to persist them.");
  }
  http.createServer((request, response) => {
    const url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);
    if (url.pathname.startsWith("/api/admin/")) {
      processAdminAuth(request, response, url.pathname, adminUsers);
      return;
    }
    if (url.pathname === "/api/enquiries") {
      handleEnquiry(request, response);
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" }).end("Method not allowed");
      return;
    }
    if (["/admin-quotation.html", "/admin-inquiries.html"].includes(url.pathname) && !getSession(request)) {
      response.writeHead(302, { Location: "/admin-login.html", "Cache-Control": "no-store" }).end();
      return;
    }
    if (["/admin-quotation.html", "/admin-inquiries.html"].includes(url.pathname)) {
      response.setHeader("Cache-Control", "no-store");
    }
    serveFile(request, response);
  }).listen(port, () => {
    console.log(`7MGD website listening on port ${port}`);
  });
}).catch((error) => {
  console.error("Unable to load local environment:", error);
  process.exitCode = 1;
});
