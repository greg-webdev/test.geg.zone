# geg.zone

A static personal site and collection of standalone web utilities published directly to GitHub Pages.

## Language

**Global Runtime**:
The shared browser script injected into eligible pages during a build to provide site-wide telemetry, remote controls, and session handling.
_Avoid_: Analytics script, inject script, bundle

**Protected Page**:
A page marked for client-side access control so its source content is encrypted before publication and replaced with an **Access Gate**.
_Avoid_: Encrypted page, private page, locked page

**Access Gate**:
The public-facing entry screen published in place of a **Protected Page**, which decrypts and reveals the underlying page only after valid credentials are entered.
_Avoid_: Login screen, paywall, auth wrapper
