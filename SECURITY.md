# Security Policy

## Supported versions

Only the latest release deployed from `main` is supported with security fixes.

## Reporting a vulnerability

Please **do not open a public issue** for security problems.

- Use GitHub's **private vulnerability reporting** ("Report a vulnerability" under the
  repository's _Security_ tab), or
- send a private message to the maintainer on
  [LinkedIn](https://www.linkedin.com/in/sritejamuthangi).

Include steps to reproduce, affected versions/browsers and the impact. Never include real
financial data. You can expect an acknowledgement within a few days; fixes are released as soon
as possible and credited (unless you prefer otherwise).

## Security model

- **Local-first:** all data is stored in the browser's IndexedDB. There is no DhanNest server
  storing user data, no analytics and no tracking.
- **Opt-in cloud:** Google Drive backup/sync uses Google Identity Services with the minimal
  `drive.appdata` scope (and `drive.file` for shared groups). OAuth access tokens are kept in
  memory only and never persisted.
- **Encryption:** backups and sync data can be encrypted with a passphrase using AES-GCM
  (256-bit) with keys derived by PBKDF2-SHA-256. Passphrases are never stored.
- **Headers:** a strict origin allowlist Content-Security-Policy, `frame-ancestors 'none'`,
  `nosniff`, HSTS and a restrictive `Permissions-Policy` are set in `next.config.ts` /
  `src/config/security.ts`. Because pages are statically prerendered and precached for offline
  use, the CSP uses `'unsafe-inline'` for scripts instead of per-request nonces; all script
  origins are still explicitly allowlisted.
- **Secrets:** the repository contains no secrets. `NEXT_PUBLIC_GOOGLE_CLIENT_ID` is a public
  OAuth client identifier, not a secret.
