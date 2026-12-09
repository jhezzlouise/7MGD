const quotationForm = document.querySelector("#quotation-form");

if (quotationForm) {
  const itemsContainer = document.querySelector("#quote-items");
  const previewItems = document.querySelector("#preview-items");
  const currency = new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: 2
  });
  const draftStorageKey = "7mgd-quotation-draft-v1";
  const saveStatus = document.querySelector("#quote-save-status");
  const createQuotationPdf = window.createQuotationPdf;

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

  function setSaveStatus(message, isError) {
    saveStatus.textContent = message;
    saveStatus.classList.toggle("is-error", Boolean(isError));
  }

  function saveDraft() {
    const draft = {
      version: 1,
      savedAt: new Date().toISOString(),
      attention: quotationForm.elements.attention.value,
      project: quotationForm.elements.project.value,
      date: quotationForm.elements.date.value,
      quotationNumber: quotationForm.elements.quotationNumber.value,
      taxType: document.querySelector('[name="tax-type"]:checked').value,
      paymentDetails: quotationForm.elements.paymentDetails.value,
      items: Array.from(itemsContainer.querySelectorAll(".quote-item-row"), (row) => ({
        category: row.querySelector('[name="category"]').value,
        description: row.querySelector('[name="description"]').value,
        quantity: row.querySelector('[name="quantity"]').value,
        unit: row.querySelector('[name="unit"]').value,
        unitPrice: row.querySelector('[name="unitPrice"]').value
      })),
      terms: Array.from(quotationForm.querySelectorAll('input[name="terms"]:checked'), (input) => input.value)
    };

    try {
      localStorage.setItem(draftStorageKey, JSON.stringify(draft));
      setSaveStatus(`Draft saved in this browser at ${new Date(draft.savedAt).toLocaleString()}.`, false);
      return true;
    } catch (error) {
      console.error("Unable to save quotation draft:", error);
      setSaveStatus("Could not save this quotation in the browser. Saving or printing was stopped.", true);
      return false;
    }
  }

  function getQuotationPdfData() {
    const formData = new FormData(quotationForm);
    const isVat = document.querySelector('[name="tax-type"]:checked').value === "vat";
    const items = Array.from(itemsContainer.querySelectorAll(".quote-item-row"), (row) => {
      const quantity = Number(row.querySelector('[name="quantity"]').value) || 0;
      const unitPrice = Number(row.querySelector('[name="unitPrice"]').value) || 0;
      return {
        category: row.querySelector('[name="category"]').value,
        description: row.querySelector('[name="description"]').value.trim(),
        quantity,
        unit: row.querySelector('[name="unit"]').value.trim(),
        unitPrice,
        total: Math.round((quantity * unitPrice + Number.EPSILON) * 100) / 100
      };
    });
    const subtotal = Math.round((items.reduce((sum, item) => sum + item.total, 0) + Number.EPSILON) * 100) / 100;
    const vat = isVat ? Math.round((subtotal * 0.12 + Number.EPSILON) * 100) / 100 : 0;
    const logoImage = document.querySelector(".quote-logo");
    if (!logoImage.complete || !logoImage.naturalWidth) {
      throw new Error("The quotation logo is not available to include in the PDF.");
    }
    const logoCanvas = document.createElement("canvas");
    logoCanvas.width = logoImage.naturalWidth;
    logoCanvas.height = logoImage.naturalHeight;
    const logoContext = logoCanvas.getContext("2d");
    if (!logoContext) throw new Error("Could not prepare the quotation logo for the PDF.");
    logoContext.fillStyle = "#fff";
    logoContext.fillRect(0, 0, logoCanvas.width, logoCanvas.height);
    logoContext.drawImage(logoImage, 0, 0);
    const logoData = logoCanvas.toDataURL("image/jpeg", 0.92).split(",")[1];
    const logoBytes = atob(logoData);
    const logoHex = Array.from(logoBytes, (character) =>
      character.charCodeAt(0).toString(16).padStart(2, "0")
    ).join("");

    return {
      companyName: "7MGD Aluminum and Glass Installation Services",
      logo: { hex: logoHex, width: logoCanvas.width, height: logoCanvas.height },
      location: "Location: Blk 2 Lot 5, Starville HOA, Phase II Compound, Japan St., Brgy. Santa Ana, Taytay, Rizal",
      contact: "FB Page: 7MGD Aluminum and Glass Installation and Services | Email: 7mgdaluminumandglass@gmail.com | Contact No.: +639277819291",
      taxLabel: isVat ? "VAT" : "NON-VAT",
      date: formatDate(formData.get("date")),
      quotationNumber: formData.get("quotationNumber"),
      attention: formData.get("attention"),
      project: formData.get("project"),
      items,
      subtotal,
      vat,
      total: subtotal + vat,
      paymentDetails: formData.get("paymentDetails"),
      terms: Array.from(quotationForm.querySelectorAll('input[name="terms"]'), (input) => ({
        checked: input.checked,
        text: input.value
      })),
      preparedBy: "JANICA LOUIELA GOFREDO",
      preparedTitle: "Company Secretary",
      approvedBy: "MELFE BRILLANTE DABON",
      approvedTitle: "Contractor"
    };
  }

  function createQuotationFilename() {
    const name = `${quotationForm.elements.quotationNumber.value}_${quotationForm.elements.attention.value}`
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9._-]+/g, "_")
      .replace(/^_+|_+$/g, "");
    return `${name || "7MGD_Quotation"}.pdf`;
  }

  async function savePdfToComputer() {
    if (!quotationForm.reportValidity()) return;
    const draftSaved = saveDraft();
    try {
      const pdf = new Blob([createQuotationPdf(getQuotationPdfData())], { type: "application/pdf" });
      const filename = createQuotationFilename();
      if (typeof window.showSaveFilePicker === "function") {
        const fileHandle = await window.showSaveFilePicker({
          suggestedName: filename,
          types: [{ description: "PDF document", accept: { "application/pdf": [".pdf"] } }]
        });
        const writable = await fileHandle.createWritable();
        try {
          await writable.write(pdf);
          await writable.close();
        } catch (error) {
          try {
            await writable.abort();
          } catch (abortError) {
            console.error("Unable to cancel incomplete PDF save:", abortError);
          }
          throw error;
        }
        setSaveStatus(
          `PDF saved to your computer as ${filename}.${draftSaved ? " Draft also saved in this browser." : " Browser draft could not be saved."}`,
          !draftSaved
        );
        return;
      }

      const downloadUrl = URL.createObjectURL(pdf);
      const downloadLink = document.createElement("a");
      downloadLink.href = downloadUrl;
      downloadLink.download = filename;
      document.body.append(downloadLink);
      downloadLink.click();
      downloadLink.remove();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 30000);
      setSaveStatus(
        `PDF download started. Check your Downloads folder for ${filename}.${draftSaved ? " Draft also saved in this browser." : " Browser draft could not be saved."}`,
        !draftSaved
      );
    } catch (error) {
      if (error.name === "AbortError") {
        setSaveStatus(
          draftSaved ? "PDF save was canceled. The draft is still saved in this browser." : "PDF save was canceled and the browser draft could not be saved.",
          !draftSaved
        );
        return;
      }
      console.error("Unable to save quotation PDF to this computer:", error);
      setSaveStatus(
        `Could not save the PDF to this computer.${draftSaved ? " The draft is still saved in this browser." : " The browser draft could not be saved either."}`,
        true
      );
    }
  }

  function loadDraft() {
    try {
      const savedDraft = localStorage.getItem(draftStorageKey);
      if (!savedDraft) {
        setSaveStatus("No saved draft yet.", false);
        return;
      }

      const draft = JSON.parse(savedDraft);
      const fields = ["attention", "project", "date", "quotationNumber", "paymentDetails"];
      const validItems = Array.isArray(draft?.items) && draft.items.length <= 100 &&
        draft.items.every((item) => item && ["category", "description", "quantity", "unit", "unitPrice"]
          .every((field) => typeof item[field] === "string"));
      if (
        !draft ||
        draft.version !== 1 ||
        !fields.every((field) => typeof draft[field] === "string") ||
        !["vat", "non-vat"].includes(draft.taxType) ||
        !validItems ||
        !Array.isArray(draft.terms) ||
        !draft.terms.every((term) => typeof term === "string")
      ) {
        throw new Error("Saved quotation draft has an invalid format.");
      }

      quotationForm.elements.attention.value = draft.attention;
      quotationForm.elements.project.value = draft.project;
      quotationForm.elements.date.value = draft.date;
      quotationForm.elements.quotationNumber.value = draft.quotationNumber;
      quotationForm.elements.paymentDetails.value = draft.paymentDetails;
      document.querySelector(`[name="tax-type"][value="${draft.taxType}"]`).checked = true;

      itemsContainer.replaceChildren();
      for (const item of draft.items.length ? draft.items : [{}]) {
        const row = createItemRow();
        for (const field of ["category", "description", "quantity", "unit", "unitPrice"]) {
          if (typeof item[field] !== "string") continue;
          const input = row.querySelector(`[name="${field}"]`);
          if (input instanceof HTMLSelectElement && !Array.from(input.options).some((option) => option.value === item[field])) {
            continue;
          }
          input.value = item[field];
        }
        itemsContainer.append(row);
      }

      const savedTerms = new Set(draft.terms);
      for (const input of quotationForm.querySelectorAll('input[name="terms"]')) {
        input.checked = savedTerms.has(input.value);
      }
      setSaveStatus("Restored the saved draft from this browser.", false);
    } catch (error) {
      console.error("Unable to restore quotation draft:", error);
      setSaveStatus("The saved draft could not be loaded. Save a new draft to replace it.", true);
    }
  }

  function markDraftChanged() {
    setSaveStatus("Unsaved changes. Saving or printing will store the latest version first.", false);
  }

  quotationForm.addEventListener("input", () => {
    updateQuotation();
    markDraftChanged();
  });
  quotationForm.addEventListener("change", () => {
    updateQuotation();
    markDraftChanged();
  });
  document.querySelectorAll('[name="tax-type"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      updateQuotation();
      markDraftChanged();
    });
  });
  document.querySelector("#quote-save").addEventListener("click", savePdfToComputer);
  document.querySelector("#add-item").addEventListener("click", () => {
    itemsContainer.append(createItemRow());
    updateQuotation();
    markDraftChanged();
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
    markDraftChanged();
  });
  document.querySelector(".quote-print").addEventListener("click", () => {
    if (!quotationForm.reportValidity() || !saveDraft()) return;
    window.print();
  });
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
  loadDraft();
  updateQuotation();
}
