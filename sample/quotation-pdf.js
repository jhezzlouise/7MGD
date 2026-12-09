(function (global) {
  function createQuotationPdf(quotation) {
    const pageWidth = 595;
    const left = 42;
    const right = 553;
    const pages = [];
    const logoHex = typeof quotation.logo?.hex === "string" &&
      /^[0-9a-f]+$/i.test(quotation.logo.hex) && quotation.logo.hex.length % 2 === 0
      ? quotation.logo.hex.toUpperCase()
      : "";
    if (logoHex && (!Number.isInteger(quotation.logo.width) || !Number.isInteger(quotation.logo.height) ||
      quotation.logo.width < 1 || quotation.logo.height < 1)) {
      throw new Error("The quotation logo has invalid image dimensions.");
    }
    let page;
    let y;

    function ascii(value) {
      return String(value ?? "")
        .replace(/\u20b1/g, "PHP ")
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^\x20-\x7e]/g, "");
    }

    function escapePdfText(value) {
      return ascii(value).replace(/([\\()])/g, "\\$1");
    }

    function wrapText(value, maxCharacters) {
      const paragraphs = ascii(value).replace(/\r/g, "").split("\n");
      const lines = [];
      for (const paragraph of paragraphs) {
        const words = paragraph.trim().split(/\s+/).filter(Boolean);
        if (!words.length) {
          lines.push("");
          continue;
        }
        let line = "";
        for (const word of words) {
          if (word.length > maxCharacters) {
            if (line) {
              lines.push(line);
              line = "";
            }
            for (let index = 0; index < word.length; index += maxCharacters) {
              lines.push(word.slice(index, index + maxCharacters));
            }
            continue;
          }
          const nextLine = line ? `${line} ${word}` : word;
          if (nextLine.length > maxCharacters && line) {
            lines.push(line);
            line = word;
          } else {
            line = nextLine;
          }
        }
        if (line) lines.push(line);
      }
      return lines.length ? lines : [""];
    }

    function textWidth(value, size) {
      return ascii(value).length * size * 0.52;
    }

    function drawText(value, x, baseline, size, bold) {
      const font = bold ? "F2" : "F1";
      page.push(
        `BT /${font} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${baseline.toFixed(2)} Tm (${escapePdfText(value)}) Tj ET\n`
      );
    }

    function drawRightText(value, rightEdge, baseline, size, bold) {
      drawText(value, Math.max(left, rightEdge - textWidth(value, size)), baseline, size, bold);
    }

    function drawRule(yPosition, start = left, end = right, width = 0.55) {
      page.push(`${width} w ${start} ${yPosition.toFixed(2)} m ${end} ${yPosition.toFixed(2)} l S\n`);
    }

    function drawImage(x, yPosition, width, height) {
      page.push(`q ${width} 0 0 ${height.toFixed(2)} ${x} ${yPosition} cm /Im1 Do Q\n`);
    }

    function drawParagraph(value, x, maxCharacters, size, lineHeight, bold) {
      const lines = wrapText(value, maxCharacters);
      for (const line of lines) {
        drawText(line, x, y, size, bold);
        y -= lineHeight;
      }
    }

    function drawTableHeader() {
      drawRule(y + 7);
      drawText("Product description / measurement", left, y - 5, 8, true);
      drawRightText("Qty.", 358, y - 5, 8, true);
      drawRightText("Unit price", 438, y - 5, 8, true);
      drawRightText("Amount", right, y - 5, 8, true);
      drawRule(y - 10);
      y -= 25;
    }

    function startPage(continued) {
      page = [];
      pages.push(page);
      y = 800;
      if (continued) {
        drawText("7MGD Aluminum and Glass Installation Services", left, y, 10, true);
        y -= 15;
        drawText(`Quotation ${quotation.quotationNumber} (continued)`, left, y, 8, false);
        y -= 18;
        drawRule(y);
        y -= 18;
      } else {
        if (logoHex) {
          const logoWidth = 180;
          const logoHeight = logoWidth * quotation.logo.height / quotation.logo.width;
          drawImage(left, 748, logoWidth, logoHeight);
          drawText("Transform your place into sanctuary of glass elegance", 238, 780, 9, false);
          y = 742;
        } else {
          drawText(ascii(quotation.companyName).toUpperCase(), left, y, 15, true);
          y -= 19;
          drawText("Transform your place into sanctuary of glass elegance", left, y, 9, false);
          y -= 15;
        }
        drawParagraph(quotation.location, left, 112, 7.5, 10, false);
        drawParagraph(quotation.contact, left, 112, 7.5, 10, false);
        drawRule(y - 2);
        y -= 28;
        drawText(`QUOTATION - ${quotation.taxLabel}`, left, y, 21, true);
        y -= 23;
        drawText(`Date: ${quotation.date}`, left, y, 9, false);
        drawRightText(`Quotation No.: ${quotation.quotationNumber}`, right, y, 9, false);
        y -= 19;
        drawText(`Attention: ${quotation.attention || "Customer name"}`, left, y, 9, false);
        y -= 14;
        drawText(`Project: ${quotation.project || "Project name or location"}`, left, y, 9, false);
        y -= 20;
        drawParagraph(
          "Please find herewith our price quotation for the following supplies including installation:",
          left,
          112,
          8.5,
          12,
          false
        );
        y -= 4;
      }
      drawTableHeader();
    }

    function ensureSpace(height) {
      if (y - height < 68) startPage(true);
    }

    function money(value) {
      return `PHP ${Number(value || 0).toLocaleString("en-PH", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })}`;
    }

    startPage(false);
    const items = Array.isArray(quotation.items) ? quotation.items : [];
    if (!items.length) {
      drawText("No items listed.", left, y, 8.5, false);
      y -= 18;
    }
    for (const item of items) {
      const description = [item.category, item.description].filter(Boolean).join(" - ") || "Item";
      const lines = wrapText(description, 58);
      const rowHeight = Math.max(lines.length * 11, 14);
      ensureSpace(rowHeight + 4);
      lines.forEach((line, index) => drawText(line, left, y - index * 11, 8.5, false));
      drawRightText(`${item.quantity} ${item.unit}`.trim(), 358, y, 8.5, false);
      drawRightText(money(item.unitPrice), 438, y, 8.5, false);
      drawRightText(money(item.total), right, y, 8.5, false);
      y -= rowHeight;
      drawRule(y + 4, left, right, 0.3);
      y -= 4;
    }

    ensureSpace(65);
    y -= 3;
    drawText("Subtotal", 385, y, 9, false);
    drawRightText(money(quotation.subtotal), right, y, 9, false);
    y -= 14;
    if (quotation.taxLabel === "VAT") {
      drawText("VAT (12%)", 385, y, 9, false);
      drawRightText(money(quotation.vat), right, y, 9, false);
      y -= 15;
    }
    drawRule(y + 7, 375, right, 0.8);
    drawText("TOTAL", 385, y - 5, 10, true);
    drawRightText(money(quotation.total), right, y - 5, 10, true);
    y -= 27;

    ensureSpace(35);
    drawText("For Payment:", left, y, 9, true);
    y -= 13;
    drawParagraph(quotation.paymentDetails || "Payment details to be confirmed.", left, 112, 8.5, 11, false);
    y -= 8;

    ensureSpace(40);
    drawRule(y, left, right);
    y -= 15;
    drawText("GENERAL TERMS AND CONDITIONS", left, y, 9, true);
    y -= 15;
    const terms = Array.isArray(quotation.terms) ? quotation.terms : [];
    for (const term of terms) {
      const prefix = term.checked ? "[x] " : "[ ] ";
      const lines = wrapText(`${prefix}${term.text}`, 108);
      const height = lines.length * 11;
      ensureSpace(height);
      lines.forEach((line, index) => drawText(line, left, y - index * 11, 8, false));
      y -= height;
      y -= 2;
    }

    ensureSpace(82);
    y -= 8;
    drawText("Prepared by:", left, y, 8.5, false);
    drawText("Approved by:", 310, y, 8.5, false);
    y -= 26;
    drawRule(y, left, 250, 0.65);
    drawRule(y, 310, right, 0.65);
    y -= 14;
    drawText(quotation.preparedBy, left, y, 8.5, true);
    drawText(quotation.approvedBy, 310, y, 8.5, true);
    y -= 12;
    drawText(quotation.preparedTitle, left, y, 8, false);
    drawText(quotation.approvedTitle, 310, y, 8, false);

    const pageObjects = [];
    const logoObject = logoHex ? 5 + pages.length * 2 : null;
    const objects = [
      null,
      "<< /Type /Catalog /Pages 2 0 R >>",
      "",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"
    ];
    for (let index = 0; index < pages.length; index += 1) {
      const pageObject = 5 + index * 2;
      const contentObject = pageObject + 1;
      pageObjects.push(`${pageObject} 0 R`);
      const content = pages[index].join("") +
        `0.45 w ${left} 33 m ${right} 33 l S\n` +
        `BT /F1 7 Tf 1 0 0 1 ${left} 21 Tm (Page ${index + 1} of ${pages.length}) Tj ET\n`;
      objects[pageObject] =
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} 842] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> ` +
        `${logoObject ? `/XObject << /Im1 ${logoObject} 0 R >> ` : ""}` +
        `>> /Contents ${contentObject} 0 R >>`;
      objects[contentObject] = `<< /Length ${content.length} >>\nstream\n${content}endstream`;
    }
    objects[2] = `<< /Type /Pages /Kids [${pageObjects.join(" ")}] /Count ${pages.length} >>`;
    if (logoObject) {
      const { width, height } = quotation.logo;
      objects[logoObject] =
        `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] ` +
        `/Length ${logoHex.length + 1} >>\nstream\n${logoHex}>\nendstream`;
    }

    let pdf = "%PDF-1.4\n";
    const offsets = [0];
    for (let index = 1; index < objects.length; index += 1) {
      offsets[index] = pdf.length;
      pdf += `${index} 0 obj\n${objects[index]}\nendobj\n`;
    }
    const crossReferenceOffset = pdf.length;
    pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
    for (let index = 1; index < objects.length; index += 1) {
      pdf += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${crossReferenceOffset}\n%%EOF`;
    return new TextEncoder().encode(pdf);
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = createQuotationPdf;
  } else {
    global.createQuotationPdf = createQuotationPdf;
  }
})(globalThis);
