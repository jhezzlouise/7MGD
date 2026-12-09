const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");

const root = path.resolve(__dirname, "..");
const adminDataPath = path.join(os.tmpdir(), `7mgd-admin-${crypto.randomUUID()}.json`);
const enquiriesDataPath = path.join(os.tmpdir(), `7mgd-enquiries-${crypto.randomUUID()}.json`);
const setupToken = "test-initial-setup-token";
let server;
let baseUrl;
let port;

async function unusedPort() {
  const listener = net.createServer();
  await new Promise((resolve, reject) => {
    listener.once("error", reject);
    listener.listen(0, "127.0.0.1", resolve);
  });
  const { port: availablePort } = listener.address();
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return availablePort;
}

async function startServer() {
  port = await unusedPort();
  baseUrl = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["--require", path.join(root, "test-support", "mock-resend.js"), "server.js"], {
    cwd: root,
    env: {
      ...process.env,
      ADMIN_DATA_PATH: adminDataPath,
      ADMIN_SETUP_TOKEN: setupToken,
      ENQUIRIES_DATA_PATH: enquiriesDataPath,
      RESEND_API_KEY: "test-resend-key",
      EMAIL_FROM: "7MGD test <test@example.com>",
      NODE_ENV: "test",
      PORT: String(port)
    },
    stdio: "ignore"
  });

  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`Test server exited with code ${server.exitCode}`);
    try {
      await fetch(`${baseUrl}/api/admin/status`);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  throw new Error("Test server did not start.");
}

async function stopServer() {
  if (!server || server.exitCode !== null) return;
  const exited = new Promise((resolve) => server.once("exit", resolve));
  server.kill();
  await exited;
}

async function request(pathname, { method = "GET", data, cookie, origin = baseUrl } = {}) {
  return fetch(`${baseUrl}${pathname}`, {
    method,
    headers: {
      ...(data === undefined ? {} : { "Content-Type": "application/json" }),
      ...(cookie ? { Cookie: cookie } : {}),
      ...(origin === null ? {} : { Origin: origin })
    },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    redirect: "manual"
  });
}

before(startServer);
after(async () => {
  await stopServer();
  await fs.rm(adminDataPath, { force: true });
  await fs.rm(enquiriesDataPath, { force: true });
});

test("admin setup, customer inquiries, session protection, account creation, and login", async () => {
  const customerHome = await request("/index.html");
  assert.equal(customerHome.status, 200);
  assert.match(await customerHome.text(), /href="contact\.html">Create a quote/);
  const customerContact = await request("/contact.html");
  assert.equal(customerContact.status, 200);
  assert.match(await customerContact.text(), /id="inquiry-form"/);

  const blockedPage = await request("/admin-quotation.html");
  assert.equal(blockedPage.status, 302);
  assert.equal(blockedPage.headers.get("location"), "/admin-login.html");
  const blockedInquiriesPage = await request("/admin-inquiries.html");
  assert.equal(blockedInquiriesPage.status, 302);
  assert.equal(blockedInquiriesPage.headers.get("location"), "/admin-login.html");
  assert.equal((await request("/api/admin/enquiries")).status, 401);

  let response = await request("/api/admin/status");
  let status = await response.json();
  assert.equal(status.setupAvailable, true);
  assert.equal(status.adminConfigured, false);

  response = await request("/api/admin/register", {
    method: "POST",
    data: { setupToken, email: "first@example.com", password: "A-secure-password-123" },
    origin: "http://attacker.example"
  });
  assert.equal(response.status, 403);

  response = await request("/api/admin/register", {
    method: "POST",
    data: { setupToken: "wrong-token", email: "first@example.com", password: "A-secure-password-123" }
  });
  assert.equal(response.status, 403);

  response = await request("/api/admin/register", {
    method: "POST",
    data: { setupToken, email: "FIRST@example.com", password: "A-secure-password-123" }
  });
  assert.equal(response.status, 201);
  const firstCookie = response.headers.get("set-cookie").split(";")[0];
  assert.match(response.headers.get("set-cookie"), /HttpOnly/);
  assert.match(response.headers.get("set-cookie"), /SameSite=Strict/);
  assert.equal((await request("/admin-quotation.html", { cookie: firstCookie })).status, 200);
  assert.equal((await request("/admin-inquiries.html", { cookie: firstCookie })).status, 200);

  const users = JSON.parse(await fs.readFile(adminDataPath, "utf8"));
  assert.equal(users.length, 1);
  assert.notEqual(users[0].passwordHash, "A-secure-password-123");

  response = await request("/api/admin/register", {
    method: "POST",
    data: { setupToken, email: "attacker@example.com", password: "A-secure-password-123" }
  });
  assert.equal(response.status, 403);

  response = await request("/api/admin/register", {
    method: "POST",
    cookie: firstCookie,
    data: { email: "second@example.com", password: "Another-secure-password-456" }
  });
  assert.equal(response.status, 201);
  assert.equal(JSON.parse(await fs.readFile(adminDataPath, "utf8")).length, 2);

  response = await request("/api/admin/logout", {
    method: "POST",
    cookie: firstCookie,
    data: {}
  });
  assert.equal(response.status, 200);
  status = await (await request("/api/admin/status", { cookie: firstCookie })).json();
  assert.equal(status.authenticated, false);
  assert.equal((await request("/admin-quotation.html", { cookie: firstCookie })).status, 302);

  response = await request("/api/admin/login", {
    method: "POST",
    data: { email: "first@example.com", password: "incorrect-password" }
  });
  assert.equal(response.status, 401);

  response = await request("/api/admin/login", {
    method: "POST",
    data: { email: "first@example.com", password: "A-secure-password-123" }
  });
  assert.equal(response.status, 200);
  const loginCookie = response.headers.get("set-cookie").split(";")[0];
  status = await (await request("/api/admin/status", { cookie: loginCookie })).json();
  assert.equal(status.authenticated, true);
  assert.equal(status.email, "first@example.com");

  response = await request("/api/enquiries", {
    method: "POST",
    data: {
      name: "Customer Example",
      email: "customer@example.com",
      phone: "+639271234567",
      project: "Awnings",
      location: "Taytay, Rizal",
      details: "Please contact me about an awning."
    }
  });
  assert.equal(response.status, 200);

  response = await request("/api/admin/enquiries", { cookie: loginCookie });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.enquiries.length, 1);
  assert.equal(result.enquiries[0].name, "Customer Example");
  assert.equal(result.enquiries[0].email, "customer@example.com");
  assert.equal(result.enquiries[0].project, "Awnings");
  assert.equal(result.enquiries[0].emailStatus, "sent");
});

test("admin accounts remain available after a server restart", async () => {
  await stopServer();
  await startServer();
  const status = await (await request("/api/admin/status")).json();
  assert.equal(status.adminConfigured, true);
  assert.equal(status.setupAvailable, false);

  const loginResponse = await request("/api/admin/login", {
    method: "POST",
    data: { email: "first@example.com", password: "A-secure-password-123" }
  });
  const loginCookie = loginResponse.headers.get("set-cookie").split(";")[0];
  const inquiries = await (await request("/api/admin/enquiries", { cookie: loginCookie })).json();
  assert.equal(inquiries.enquiries.length, 1);
  assert.equal(inquiries.enquiries[0].email, "customer@example.com");
});
