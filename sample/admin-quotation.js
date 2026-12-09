const quotationForm = document.querySelector("#quotation-form");

if (quotationForm) {
  const itemsContainer = document.querySelector("#quote-items");
  const previewItems = document.querySelector("#preview-items");
  const currency = new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: 2
  });

  function formatDate(value) {
    if (!value) return "";
    return new Date(`${value}T00:00:00`).toLocaleDateString("en-PH", {
      day: "numeric",
      month: "short",
      year: "numeric"
    });
  }

  function updateQuotation() {
    const formData = new FormData(quotationForm);
    document.querySelector("#preview-attention").textContent =
      formData.get("attention") || "Customer name";
    document.querySelector("#preview-project").textContent =
      formData.get("project") || "Project name or location";
    document.querySelector("#preview-date").textContent = formatDate(formData.get("date"));
    document.querySelector("#preview-number").textContent =
      formData.get("quotationNumber") || "—";

    const isVat = document.querySelector('[name="tax-type"]:checked').value === "vat";
    document.querySelector("#preview-tax-label").textContent = isVat ? "VAT" : "NON-VAT";
    document.querySelector(".quote-vat-row").hidden = !isVat;

    let subtotal = 0;
    previewItems.replaceChildren();
    for (const row of itemsContainer.querySelectorAll(".quote-item-row")) {
      const description = row.querySelector('[name="description"]').value.trim();
      const category = row.querySelector('[name="category"]').value;
      const quantity = Number(row.querySelector('[name="quantity"]').value) || 0;
      const unit = row.querySelector('[name="unit"]').value.trim();
      const unitPrice = Number(row.querySelector('[name="unitPrice"]').value) || 0;
      const amount = Math.round((quantity * unitPrice + Number.EPSILON) * 100) / 100;
      subtotal += amount;

      if (!description && !unitPrice) continue;
      const previewRow = document.createElement("tr");
      const descriptionCell = document.createElement("td");
      descriptionCell.textContent = description ? `${category} — ${description}` : category;
      const quantityCell = document.createElement("td");
      quantityCell.textContent = `${quantity} ${unit}`.trim();
      const unitPriceCell = document.createElement("td");
      unitPriceCell.textContent = currency.format(unitPrice);
      const amountCell = document.createElement("td");
      amountCell.textContent = currency.format(amount);
      previewRow.append(descriptionCell, quantityCell, unitPriceCell, amountCell);
      previewItems.append(previewRow);
    }

    if (!previewItems.childElementCount) {
      const emptyRow = document.createElement("tr");
      const emptyCell = document.createElement("td");
      emptyCell.colSpan = 4;
      emptyCell.textContent = "Add quotation items using the form.";
      emptyRow.append(emptyCell);
      previewItems.append(emptyRow);
    }

    const vat = isVat ? Math.round((subtotal * 0.12 + Number.EPSILON) * 100) / 100 : 0;
    document.querySelector("#preview-subtotal").textContent = currency.format(subtotal);
    document.querySelector("#preview-vat").textContent = currency.format(vat);
    document.querySelector("#preview-total").textContent = currency.format(subtotal + vat);
    document.querySelector("#preview-payment").textContent =
      formData.get("paymentDetails").trim() || "Payment details to be confirmed.";

    const termsPreview = document.querySelector("#preview-terms");
    termsPreview.replaceChildren();
    for (const termInput of quotationForm.querySelectorAll('input[name="terms"]')) {
      const paragraph = document.createElement("p");
      const checkbox = document.createElement("span");
      checkbox.className = "quote-term-checkbox";
      checkbox.setAttribute("aria-hidden", "true");
      checkbox.textContent = termInput.checked ? "☑" : "☐";
      const text = document.createElement("span");
      text.textContent = termInput.value;
      paragraph.append(checkbox, text);
      termsPreview.append(paragraph);
    }
  }

  function createItemRow() {
    const row = document.createElement("div");
    row.className = "quote-item-row";
    row.innerHTML = `
      <div class="field"><label>Category</label><select name="category" aria-label="Item category"><option>Fixed glass</option><option>Door</option><option>Other</option></select></div>
      <div class="field"><label>Description / measurement</label><input name="description" placeholder="e.g. 1000mm x 1700mm" aria-label="Item description or measurement"></div>
      <div class="field"><label>Qty.</label><input name="quantity" type="number" min="0" step="any" value="1" aria-label="Quantity"></div>
      <div class="field"><label>Unit</label><input name="unit" value="set" aria-label="Unit"></div>
      <div class="field"><label>Unit price (₱)</label><input name="unitPrice" type="number" min="0" step="0.01" placeholder="0.00" aria-label="Unit price in pesos"></div>
      <button class="quote-remove" type="button" aria-label="Remove item">×</button>`;
    return row;
  }

  quotationForm.addEventListener("input", updateQuotation);
  quotationForm.addEventListener("change", updateQuotation);
  document.querySelectorAll('[name="tax-type"]').forEach((radio) => {
    radio.addEventListener("change", updateQuotation);
  });
  document.querySelector("#add-item").addEventListener("click", () => {
    itemsContainer.append(createItemRow());
    updateQuotation();
    itemsContainer.lastElementChild.querySelector('[name="description"]').focus();
  });
  itemsContainer.addEventListener("click", (event) => {
    const removeButton = event.target.closest(".quote-remove");
    if (!removeButton) return;
    const rows = itemsContainer.querySelectorAll(".quote-item-row");
    if (rows.length === 1) {
      rows[0].querySelector('[name="description"]').value = "";
      rows[0].querySelector('[name="unitPrice"]').value = "";
    } else {
      removeButton.closest(".quote-item-row").remove();
    }
    updateQuotation();
  });
  document.querySelector(".quote-print").addEventListener("click", () => window.print());
  document.querySelector("#admin-logout").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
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
      button.disabled = false;
    }
  });

  const dateInput = document.querySelector("#quote-date");
  const today = new Date();
  dateInput.value = new Date(today.getTime() - today.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
  document.querySelector("#quote-number").value =
    `7MGD-Q${today.toISOString().slice(2, 10).replace(/-/g, "")}`;
  updateQuotation();
}
