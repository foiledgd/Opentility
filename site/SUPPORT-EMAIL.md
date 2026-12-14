# Support email delivery

The Support tab saves each request in the private manager inbox before attempting email delivery. Public clients cannot choose a recipient. Reply emails are optional and unverified.

## Use the support inbox

Open **Support** in the web or Windows app, choose a category and describe the issue. A reply email and app/device details are optional; no sign-in is required. The receipt includes a request ID and separate email status. Keep passwords, macros and other sensitive data out of the message.

The designated account opens **Account → Manager → Support** to read requests and their delivery state, then close or reopen them with a reason. Inbox access uses the server-verified manager identity configured through `OPENTILITY_MANAGER_OWNER`; a public name does not grant access. Requests are private to support, but their text is not an encrypted account backup.

The email button should point to [Open support inbox](https://opentility.kamiliscool.com/#support-inbox). This opens Manager with **Support** selected after the saved account is verified. If sign-in is needed, the app opens Account and continues to the inbox after signing in with an authorized manager account. The link contains no ticket contents and grants no access by itself. Emails already delivered keep their original links.

Apply `drizzle/0004_spicy_malcolm_colcord.sql` after the earlier migrations. Configure all provider details in hosting secrets. The public Support endpoint never accepts a recipient or exposes these values.

## Wix webhook setup

Set `SUPPORT_EMAIL_PROVIDER=wix-webhook`, `SUPPORT_EMAIL_TO` and `SUPPORT_EMAIL_WEBHOOK_URL` in hosting secrets. The URL must be the HTTPS webhook trigger URL generated for the intended Wix automation. Keep it server-only: possession of the URL can trigger that automation.

Configure the automation's email recipient as the fixed support-owner contact. Do not choose a recipient from webhook data. The webhook carries only the saved ticket ID, category, subject, message, optional reply address and diagnostic text, and the manager inbox URL. A reply address is user-provided and unverified.

Set the **Open support inbox** button in the Wix email template to `https://opentility.kamiliscool.com/#support-inbox`, matching the server's `managerUrl` field. Updating the payload alone does not change a button with a fixed URL in the template.

A successful webhook response means that Wix accepted the notification for processing; it does not confirm that the email action ran or the message reached the inbox. The app shows this as **Email notification queued**. Confirm the first end-to-end test in the owner's mailbox, and monitor the Wix account's email quota.

## FormSubmit setup

Set these in the hosting environment, not in frontend code or this repository:

- `SUPPORT_EMAIL_PROVIDER=formsubmit`
- `SUPPORT_EMAIL_TO`: the support owner's email
- `SUPPORT_EMAIL_FORM_VERIFIED=false`

Before activation, ordinary submissions remain in the manager inbox and do not send repeated activation emails. To request activation once, run the server-only `requestSupportEmailActivation(env)` export from `lib/support-mail.mjs`. This action uses a fixed setup message containing no user support request; it is not exposed through an HTTP route.

The owner must click the FormSubmit activation link. Only after that confirmation, set `SUPPORT_EMAIL_FORM_VERIFIED=true` and send one test request from the Support tab. Verify receipt in the owner's mailbox. A successful activation request by itself does not prove that forwarding works.

The adapter uses the fixed form identity `https://opentility.kamiliscool.com/`. Keep that identity the same for setup and delivery. Requests stored before activation remain in the manager inbox; they are not automatically re-sent.

FormSubmit retains submissions for 30 days according to its [documentation](https://formsubmit.co/documentation). Setup and AJAX delivery are described in its [getting-started guide](https://formsubmit.co/) and [AJAX guide](https://formsubmit.co/ajax-documentation).

## Alternative: Resend

Set `SUPPORT_EMAIL_PROVIDER=resend`, `SUPPORT_EMAIL_TO`, `SUPPORT_EMAIL_FROM` (a provider-approved sender email), and `SUPPORT_EMAIL_API_KEY` (a server-only sending key). The endpoint is fixed to Resend's email API. Per-ticket idempotency keys are sent to the provider.

## Delivery states

- `emailed`: the configured provider accepted the email request. This does not confirm delivery to the recipient's inbox.
- `forwarded`: the webhook accepted the notification for processing. Email delivery is unconfirmed. Public receipts keep the compatible `delivery: "queued"` and `deliveryState: "unknown"`, with optional `notificationState: "forwarded"` for newer clients.
- `queued`: the ticket is saved, but email is unconfigured or awaits activation.
- `pending` / `sending`: the saved request is waiting for, or performing, its one notification attempt.
- `unknown`: a notification attempt had an uncertain outcome and will not be retried automatically.
- `failed`: email delivery could not be confirmed; the ticket is still saved.

The browser retains the same request ID on unchanged retries. The server never notifies twice for that ticket. No provider call is retried automatically after an uncertain network result. FormSubmit has no documented provider idempotency, so keep this server behavior when modifying the adapter.
