const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");

const root = __dirname;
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

function sendJson(response, status, data) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(data));
}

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

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  const recipient = process.env.ENQUIRY_TO || "7mgdaluminumandglass@gmail.com";
  if (!apiKey || !from) {
    console.error("Email is not configured. Set RESEND_API_KEY and EMAIL_FROM.");
    return sendJson(response, 503, { error: "Email service is not configured yet." });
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

    await Promise.all([
      sendEmail(apiKey, from, recipient, `Project enquiry from ${name}`, enquiryText, email),
      sendEmail(
        apiKey,
        from,
        email,
        "We received your 7MGD project enquiry",
        [
          `Hi ${name},`,
          "",
          "Thank you for contacting 7MGD Aluminum & Glass. We received your project enquiry and our team will be in touch.",
          "",
          "Your enquiry:",
          enquiryText,
          "",
          "7MGD Aluminum & Glass",
          "(+63) 927-781-9291"
        ].join("\n")
      )
    ]);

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

loadLocalEnvironment().then(() => {
  http.createServer((request, response) => {
    if (request.url && request.url.split("?")[0] === "/api/enquiries") {
      handleEnquiry(request, response);
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" }).end("Method not allowed");
      return;
    }
    serveFile(request, response);
  }).listen(port, () => {
    console.log(`7MGD website listening on port ${port}`);
  });
}).catch((error) => {
  console.error("Unable to load local environment:", error);
  process.exitCode = 1;
});
