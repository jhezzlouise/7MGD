# 7MGD website

## Customer enquiries and quotations

Customers can select **Create a quote** to open the contact page and submit a project inquiry without creating an account. The inquiry is emailed to the business, a confirmation is sent to the customer, and the inquiry is saved for staff in the admin **Customer inquiries** page. The old `quotation.html` link redirects to the contact form.

Staff can open `admin-quotation.html` to prepare a quotation, add project items, select applicable terms with checkboxes, and print or save the preview as a PDF. VAT quotations add 12% to the subtotal; non-VAT quotations exclude VAT. The quote is generated in the browser and is not stored or emailed, so add the payment details for each quotation before printing.

The quotation builder at `admin-quotation.html` requires an admin login. Admin passwords are stored as salted scrypt hashes, and the admin page is served only to authenticated sessions. The first admin account is created at `admin-login.html` using `ADMIN_SETUP_TOKEN`; after the first account is created, additional admins can be added from the Admin accounts page while signed in. Passwords must be at least 12 characters.

Admin sessions use secure, HTTP-only cookies and expire after eight hours. Sessions are cleared when the server restarts, so admins will need to sign in again after deployments.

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

### 4. Configure admin access

Mount a Railway volume at `/data`, then set `ADMIN_DATA_PATH` to `/data/admin-users.json` so admin accounts and customer inquiries survive deployments. Inquiries are saved next to this file by default; set `ENQUIRIES_DATA_PATH` only if you want a different path.

Set `ADMIN_SETUP_TOKEN` to a long, randomly generated secret. Generate one locally, for example with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`; do not use that command's output anywhere except Railway Variables, and do not commit the value.

After deployment, visit `https://YOUR-RAILWAY-DOMAIN/admin-login.html` and create the first admin using that setup token. Remove `ADMIN_SETUP_TOKEN` from Railway Variables after account creation. Signed-in admins can create further admin accounts from the Admin accounts link in the quotation builder.

### 5. Generate and test the public URL

In the service's **Settings** page, generate a Railway domain. Open the resulting `https://...` URL, submit a test enquiry using an email address you can access, and check that both the customer confirmation and the business enquiry arrive. If not, inspect the service's deployment logs in Railway.

`ENQUIRY_TO` defaults to the 7MGD Gmail address. `EMAIL_FROM` must be a sender address on a domain verified with Resend; without it, inquiries are still saved in the admin page but email delivery is marked as not configured. This setup sends an automatic inquiry confirmation only; later project-status updates are not included. `.env.example` is for optional local development; production secrets belong in Railway Variables.
