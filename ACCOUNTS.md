# Accounts and backups

Guests can edit keyboards, keep local profiles, transfer settings by file and share Community presets. An account lets you post under the same public name on different devices and keep a private backup. You can create one directly in [Opentility on the web](https://opentility.kamiliscool.com/) or the Windows app. No email address or third-party account is required.

**Already signed in on the web with 6.2?** [Upgrade your existing account](#upgrade-an-existing-account) before creating a new one.

## Create an account

Choose **Sign in → Create account**. Save your private username and password in a password manager. **If you lose your password, Opentility cannot recover it or unlock your encrypted backup.**

| Field | What to enter | Who sees it |
| --- | --- | --- |
| Username | 3–32 letters (A–Z, a–z), digits or underscores. Capitalization makes no difference. | Your private sign-in name stays out of Community posts. |
| Password | A unique password of 15–128 characters. | Opentility uses it on your device to unlock your account keys. |
| Community name | Accept the suggestion or choose a separate public name of 3–20 letters, digits or underscores. | Everyone can see this name on your posts. |

Choose **Sign in** on any device and use your private username and password. Your sign-in is remembered for 30 days on that browser or PC, including app restarts and page reloads. Opentility stores an encrypted account vault with a non-extractable Web Crypto key in browser-owned IndexedDB; your password and password proof are never saved. The app checks the account again when it opens. A temporary network failure keeps the saved sign-in and shows a retry action. Choose **Account → Sign out** to remove the remembered sign-in from that browser or PC. Local profiles stay on the device.

Private browsing, cleared site data or blocked browser storage can prevent persistence. If the saved sign-in cannot be written, Opentility tells you; the current window stays signed in. Web and Windows use separate browser origins, so sign in once in each.

Choose **Mine** in Community to find your account posts. Earlier guest posts stay with the browser profile that published them. Keep that profile and its site data to manage them.

## Upgrade an existing account

1. Open the web app in the browser profile where your 6.2 account is still signed in. Choose **Upgrade existing account**. Set a private username and password to keep your public Community name and posts.
2. If you have an earlier backup, it stays in the previous format until you save it again. To keep its contents, restore it first on a device where you have exported your current settings. Check the result before choosing **Account → Back up now**. A new backup replaces the old copy.
3. Previous Windows links are revoked when you upgrade. Sign in directly in the updated Windows app with the same private credentials.

## Change your password

Choose **Account → Change password** and enter your current password and a new one. This keeps your backup. The service rejects requests signed with the previous keys, so other open sessions will need to sign in again on their next request.

## How Opentility protects your data

Opentility looks up accounts with a digest of the case-insensitive username using an Opentility-specific prefix. This keeps the username out of the public profile. A person with a copy of that digest could still guess common usernames.

Your device derives a key from your password and a salt using 600,000 rounds of PBKDF2-HMAC-SHA256. It uses AES-256-GCM to protect your account keys. The app signs requests to prove that you hold the keys and encrypts new backups on your device before upload. The server can read the number of profiles and the backup time. Published presets are public.

## Back up and restore

On the device with the settings you want to keep, choose **Account → Back up now** and confirm. The account holds one private copy, up to 1.5 MB and 150 keyboard profiles. Each confirmed backup replaces the previous copy. Changes stay local between backups.

| Included | Stays on the device |
| --- | --- |
| Keyboard profiles, software remaps, recorded macros, gamepad maps and supported preferences, including appearance | Selected keyboard, USB permissions, keyboard restore points, guest identity and active output sessions |

Macros can contain typed text. Review them before uploading a backup. Public Community presets exclude macros and key assignments.

On the destination, finish pending edits, stop gamepad output and Windows actions, then choose **Account → Restore**. Review the prompt and confirm.

- Existing keyboard profiles stay in place. Matching copies are skipped. Different settings under an existing name get a numbered copy such as **Work (2)**.
- Saved gamepad maps and supported preferences replace their local counterparts. For a local fallback, use **Settings → Transfer settings → Export all** first.
- Restore keeps the selected keyboard and sends no commands to it. Selecting a restored profile in a connected onboard editor can apply its settings.

## Remove your data

- **Account → Delete backup** removes the saved copy and leaves your account and Community posts in place.
- **Account → Delete account** removes the account, its backup, account posts and reactions. Export anything you want to keep first.

Local settings, guest posts and copies other people saved remain.

## Community management and support

The designated manager account has **Account → Manager**. It can remove or restore public presets, dismiss reviewed reports, ban or unban Community authors, and read, close or reopen private support requests. Changes require a reason. Removing a preset hides it reversibly; restoring it does not override an author ban or remaining reports. Bans block Community activity and hide that author’s posts while preserving private backups and local settings.

Manager access is assigned to the account’s server-verified identity. Choosing a particular username or Community name does not grant it. Managers cannot decrypt other people’s backups.

Anyone can use **Support**, including guests. A reply address is optional. App version, platform, keyboard name and firmware are included only when selected. Support messages are readable by the support manager and, when forwarding is enabled, the email provider. They are separate from encrypted account backups. Keep passwords, macros and other sensitive content out of the message.
