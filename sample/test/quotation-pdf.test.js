const assert = require("node:assert/strict");
const { test } = require("node:test");
const createQuotationPdf = require("../quotation-pdf");

test("creates a signed-ready PDF with quotation details and calculated amounts", () => {
  const pdf = Buffer.from(createQuotationPdf({
    taxLabel: "VAT",
    logo: { hex: "FFD8FFD9", width: 1, height: 1 },
    date: "9 Dec 2026",
    quotationNumber: "7MGD-Q261209",
    attention: "Customer Example",
    project: "Glass doors",
    items: [{
      category: "Door",
      description: "Cedar (Tower)",
      quantity: 2,
      unit: "set",
      unitPrice: 1250,
      total: 2500
    }],
    subtotal: 2500,
    vat: 300,
    total: 2800,
    paymentDetails: "Bank transfer",
    terms: [{ checked: true, text: "Prices are subject to change." }],
    preparedBy: "JANICA LOUIELA GOFREDO",
    preparedTitle: "Company Secretary",
    approvedBy: "MELFE BRILLANTE DABON",
    approvedTitle: "Contractor"
  })).toString("ascii");

  assert.match(pdf, /^%PDF-1\.4/);
  assert.match(pdf, /Customer Example/);
  assert.match(pdf, /Cedar \\\(Tower\\\)/);
  assert.match(pdf, /PHP 1,250\.00/);
  assert.match(pdf, /PHP 2,800\.00/);
  assert.match(pdf, /JANICA LOUIELA GOFREDO/);
  assert.match(pdf, /\/Subtype \/Image/);
  assert.match(pdf, /\/XObject << \/Im1 \d+ 0 R >>/);
  assert.match(pdf, /%%EOF$/);
  const crossReferenceOffset = Number(pdf.match(/startxref\n(\d+)/)?.[1]);
  assert.equal(pdf.slice(crossReferenceOffset, crossReferenceOffset + 4), "xref");
  for (const [, objectOffset] of pdf.matchAll(/^(\d{10}) 00000 n $/gm)) {
    assert.match(pdf.slice(Number(objectOffset)), /^\d+ 0 obj\n/);
  }
});

test("creates additional PDF pages for long quotation terms", () => {
  const longTerms = Array.from({ length: 30 }, (_, index) => ({
    checked: index % 2 === 0,
    text: `Term ${index + 1}: ${"Detailed quotation condition ".repeat(8)}`
  }));
  const pdf = Buffer.from(createQuotationPdf({
    taxLabel: "NON-VAT",
    quotationNumber: "Q-1",
    items: [],
    subtotal: 0,
    vat: 0,
    total: 0,
    terms: longTerms,
    preparedBy: "Prepared",
    preparedTitle: "Secretary",
    approvedBy: "Approved",
    approvedTitle: "Contractor"
  })).toString("ascii");
  const pageCount = Number(pdf.match(/\/Type \/Pages \/Kids \[[^\]]+\] \/Count (\d+)/)?.[1]);

  assert.ok(pageCount > 1, "long terms should continue onto another page");
  assert.match(pdf, /Page 1 of/);
  assert.match(pdf, /Page 2 of/);
});
