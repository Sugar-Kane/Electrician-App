# Two-step sign-in (compliance SEC-001-002)

**Who:** anyone may turn it on. It is recommended for owners and admins of a business and for Volteira's own platform staff, and optional for everyone (Adam's decision, 2026-12-09).

**When:** any time, under Settings → Two-step sign-in (`/settings/security`). There is no deadline. The 2026-12-10 requirement set on 2026-11-26 was removed on 2026-12-09.

**How it works:** Supabase Auth TOTP. The user scans a QR code with an authenticator app (Google Authenticator, 1Password, Authy, Microsoft Authenticator). After that, every sign-in asks for the 6-digit code (`/mfa`).

**What is enforced:**
- Anyone who has set it up is asked for the code before any signed-in page loads (`MfaNotice` in `FieldPageShell`) and before the admin console (`requireMfa` in `src/app/admin/layout.tsx`).
- Until someone who has set it up enters their code, their billing and money actions refuse (`billingRefusal` → `mfaRefusal`), as does the data export.
- Owners and admins without it see a gentle "Recommended" reminder. Nothing is blocked for not having it.
- The database no longer requires `aal2` for platform staff: migration `20261209010000_mfa_optional.sql` removed the deadline that `20261126070000_platform_admin_mfa.sql` had set.

**Lost phone:** a Volteira platform admin opens Supabase Dashboard → Authentication → Users, finds the user, and deletes their MFA factor. The user then signs in with their password and sets it up again on the new phone. Confirm who they are first, for example by calling the business's number on file.

**Not yet covered:** the database does not require `aal2` for a business's own owner or admin writes; those are enforced in the app. Two-step sign-in is optional, so that is not planned.
