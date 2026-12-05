# 7MGD website

## Customer enquiries and quotations

Customers can open `quotation.html` to contact 7MGD by phone or email about a project. Staff can open `admin-quotation.html` to prepare a quotation, add project items, select applicable terms with checkboxes, and print or save the preview as a PDF. VAT quotations add 12% to the subtotal; non-VAT quotations exclude VAT. The quote is generated in the browser and is not stored or emailed, so add the payment details for each quotation before printing.

The admin page is a separate interface only; this project does not implement authentication or role-based access control. Do not treat the admin page as protected from public access.

## Deploy to Railway

The contact form uses the Node.js backend to send each enquiry to `ENQUIRY_TO` and send a confirmation to the customer through Resend. The backend must be hosted; opening an HTML file directly or using static-only hosting will not send email.

### 1. Upload the project to a private GitHub repository

Create a **private** repository on GitHub without initializing it with a README or other files. In that repository, use **Add file → Upload files** to upload this project's files and the `images` folder, then commit the upload. Do not upload `.env` or any API key.

### 2. Create a Railway service from the repository

In Railway, create a project and choose **Deploy from GitHub repo**. Connect your GitHub account if asked, select the private repository, and deploy. Railway detects the Node.js project from `package.json` and runs `npm start`.

### 3. Configure Resend

Create a Resend account and verify a domain you control. In Resend, create an API key. Keep it private; do not put it in website code or send it in chat.

In Railway, open the deployed service, go to **Variables**, and add:

- `RESEND_API_KEY` — the API key created in Resend
- `EMAIL_FROM` — a sender address on the domain verified with Resend, for example `7MGD Website <website@your-domain.com>`
- `ENQUIRY_TO` — optional; defaults to `7mgdaluminumandglass@gmail.com`

Apply the variable changes and redeploy if Railway asks. Never add the API key to the browser or commit it to the project.

### 4. Generate and test the public URL

In the service's **Settings** page, generate a Railway domain. Open the resulting `https://...` URL, submit a test enquiry using an email address you can access, and check that both the customer confirmation and the business enquiry arrive. If not, inspect the service's deployment logs in Railway.

`ENQUIRY_TO` defaults to the 7MGD Gmail address. This setup sends an automatic enquiry confirmation only; later project-status updates are not included. `.env.example` is for optional local development; production secrets belong in Railway Variables.
