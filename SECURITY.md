# Security Policy

## Supported Versions

Only the latest release served from the `main` branch (`v3.4.2`) receives active security updates and vulnerability patches.

---

## Reporting a Vulnerability

We take the security and integrity of the **SMVDU Green Atlas** platform, its botanical datasets, and its client-side infrastructure seriously.

If you identify a security vulnerability (such as Cross-Site Scripting, Content Security Policy bypasses, sensitive data leakage, or service worker integrity issues):

1. **Do not open a public issue.** Please report the finding privately to prevent exploitation.
2. Contact the maintainer directly via **GitHub Private Vulnerability Reporting**:
   - Go to the repository's **Security** tab (`https://github.com/elukit/GreenAtlas/security`).
   - Click **Report a vulnerability** to submit an advisory draft.
   - Alternatively, reach out via the contact details listed on the maintainer's GitHub profile (`https://github.com/elukit`).

### Please include in your report:
- A clear description of the vulnerability.
- Step-by-step reproduction instructions or a minimal Proof of Concept (PoC).
- The impacted file(s) or endpoint(s).
- Any potential impact on users or offline caching pipelines.

---

## Response Timeline

- **Initial Response:** Within 48 hours acknowledging receipt of the report.
- **Triage & Assessment:** Within 5 business days to validate and determine severity.
- **Resolution:** Critical patches will be committed to `main` and deployed via GitHub Pages as soon as verified.

---

## Known dependency advisories

- **GHSA-wrw7-89jp-8q8g — `glib` < 0.20.0 (moderate, Rust desktop build only).**
  `glib 0.18.5` is pulled in transitively by the Tauri 2 Linux stack
  (`gtk 0.18` → `webkit2gtk 2.0` → `wry`); there is no patched 0.18.x release and
  `gtk 0.18` cannot resolve against `glib 0.20`. The affected API is
  `VariantStrIter` over untrusted GVariant data, which the desktop shell never
  feeds from user input — the app only opens local files and its own bundled
  frontend. The advisory will be cleared as soon as Tauri ships a `gtk 0.20`
  based release; until then it is an accepted, upstream-blocked risk confined to
  the desktop build (the web app has no Rust dependencies at all).