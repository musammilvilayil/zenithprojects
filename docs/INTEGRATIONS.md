# Connect outside services

Everything works without these. Each one adds something, and each needs an account that only you can create.

The owner enters credentials on the **Integrations** page, where they are encrypted before they are saved, or sets them as environment variables on the server. An environment variable wins over a saved value. A saved secret is never shown again and never sent to the browser. A card says *Connected* only after a real request has worked.

## WhatsApp Business

The app uses only Meta's official Cloud API. It never reads WhatsApp Web, and nothing becomes a lead until a partner reviews it.

**What it needs**

- A Meta business account and a Business app from developers.facebook.com with the WhatsApp product
- A public `https` address for this app. Meta cannot send messages to `localhost`
- A phone number on the Cloud API

**Steps**

1. In Meta Business settings, create a system user with access to the app and the WhatsApp account. Generate a permanent token with `whatsapp_business_messaging` and `whatsapp_business_management`.
2. In **Integrations > WhatsApp Business Platform > Configure**, enter the access token, phone number ID, WhatsApp Business Account ID, app secret and a verify token you make up.
3. In the Meta dashboard, open **WhatsApp > Configuration > Webhook**. Enter the callback address shown on the Meta Webhooks card and the same verify token.
4. Subscribe to `messages`.
5. Choose **Test connection**, then send a message to the number. It appears in **Enquiries > WhatsApp inbox**.

**Keeping the number on your phone too**

A number normally leaves the WhatsApp Business App when it joins the Cloud API. Meta calls the way around this *coexistence*. It needs:

- a Meta app with **Tech Provider** or **Solution Partner** access, which Meta must approve
- an Embedded Signup configuration ID
- WhatsApp Business App 2.24.17 or later
- the extra webhook fields `account_update`, `history`, `smb_app_state_sync` and `smb_message_echoes`

When the app ID, app secret and configuration ID are saved, the WhatsApp card shows a sign-up button. Meta decides whether a number is eligible.

> Do not move your main business number to the Cloud API without coexistence, or it stops working in the phone app. Try everything with a test number first.

**Replies**

Free text can be sent only within 24 hours of the customer's last message. After that Meta allows approved templates only, and the app enforces this. Meta may charge for messages.

**Until it is connected**

Use **Add chat by hand** in the WhatsApp inbox. The review, suggestions and lead creation are the same.

## AI provider

Suggests a category and details for each chat, helps read old abstracts, and rewrites them in *Improved wording* mode. Without it, built-in keyword rules do the first two, and the rewrite is unavailable and says so.

1. Create an API key with Anthropic (console.anthropic.com) or Google (aistudio.google.com).
2. Choose the provider and paste the key into **Configure**. Leave the model empty for the default.

With Anthropic, if the chosen model declines a request, Anthropic may answer with another of its models instead. The message text or abstract is sent to the provider you choose, and usage is charged to your account with them.

## Google Sheets

Copies leads, referrals, projects, payments, expenses and commissions into a spreadsheet. It only goes one way: changes made in the sheet do not come back.

1. In Google Cloud, enable the Google Sheets API and create a service account with a JSON key.
2. Create a spreadsheet and share it with the service account's email as an editor.
3. Enter the email, private key and spreadsheet ID, then choose **Test connection** and **Sync now**.

## Email (Resend)

Sends password-reset links and the notification emails each partner switches on.

1. Create an account at resend.com and verify your domain.
2. Enter an API key with sending access and a From address on that domain.

Without it, set a temporary password with `npm run user:password -- <email>`.

## Cloud storage

On this computer, uploads go to a private folder and need no setup. For a hosted site, use a private Supabase bucket, set only through environment variables. See [DEPLOYMENT.md](DEPLOYMENT.md). Files already uploaded are not moved when you change the storage type.
