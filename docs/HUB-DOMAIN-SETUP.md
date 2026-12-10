# Client Hub: domain, sign-in, and marketing-site setup

Phase 0 steps that need dashboard access. Do them in this order: the Supabase
settings point at the new domain, so the domain should resolve first.

## 1. Vercel: add the domain

1. Vercel → project `ridgeline-client-portal` → Settings → Domains → Add.
2. Enter `hub.ridgelinedigitalmarketing.com`, attached to Production.
3. Vercel shows the DNS record it expects. It's normally a CNAME to
   `cname.vercel-dns.com`, but newer projects sometimes get a project-specific
   target (e.g. `xxxxxxxx.vercel-dns-017.com`). **Use whatever value Vercel
   shows** in step 2 below.

While you're in Vercel, open Settings → Cron Jobs and confirm
`/api/cron/refresh` is listed and enabled. It's the only scheduler for the
daily pull now (see CLAUDE.md → Deployment). After the next 09:00 UTC run, the
function log for `/api/cron/refresh` will show
`[cron/refresh] triggered by vercel-cron/1.0`.

## 2. Cloudflare: add the DNS record

Cloudflare → `ridgelinedigitalmarketing.com` → DNS → Add record:

| Type  | Name  | Target                                   | Proxy status             | TTL  |
|-------|-------|------------------------------------------|--------------------------|------|
| CNAME | `hub` | `cname.vercel-dns.com` (or Vercel's value) | **DNS only (grey cloud)** | Auto |

Leave the proxy off. Vercel issues the TLS certificate itself and needs to
see requests directly. Back in Vercel, the domain should turn to "Valid
Configuration" within a few minutes.

Check: `dig +short hub.ridgelinedigitalmarketing.com` returns a Vercel target,
and `https://hub.ridgelinedigitalmarketing.com/login` shows the Client Hub
sign-in page.

## 3. Supabase: Auth URLs

Supabase → project `fptyhucpnjxkyjmfjiid` → Authentication → URL Configuration:

- **Site URL:** `https://hub.ridgelinedigitalmarketing.com`
- **Redirect URLs** (keep the existing ones, add the first):
  - `https://hub.ridgelinedigitalmarketing.com/**`
  - `https://ridgeline-client-portal.vercel.app/**` (existing, keep for now)
  - `http://localhost:3000/**` (existing, for development)

## 4. Supabase: email templates

Authentication → Email Templates. Paste the HTML from this repo:

| Template    | Subject                                       | Body                                |
|-------------|-----------------------------------------------|-------------------------------------|
| Magic Link  | `Your Client Hub sign-in link`                | `supabase/templates/magic-link.html` |
| Invite user | `You’re invited to the Ridgeline Client Hub`  | `supabase/templates/invite.html`     |

Paste everything after the opening `<!-- … -->` comment.

These templates link to `/auth/confirm?token_hash=…`, which matters in two ways:

- **Sign-in links work on any device.** The default template uses a PKCE
  link that only works in the browser that requested it, so asking on a laptop
  and tapping the link on a phone fails.
- **Invites work.** Invites sent from `/admin/onboarding` used the default
  template, which finishes sign-in in the URL fragment, and the server never
  sees that. Invited clients ended up back at the login page.

The logo in the emails loads from `{{ .SiteURL }}/brand/ridgeline-logo-white.png`,
so it appears once the Site URL (step 3) points at the live Hub.

Optional, recommended before inviting more clients: Supabase's built-in email
sender is limited to a few messages an hour. Authentication → SMTP Settings
can use Resend (which Phase 3 adds anyway) so sign-in emails send from a
Ridgeline address.

## 5. Marketing site: "Client Login" link

This lives in the other repo (`~/Projects/Websites/RDM Clone`, Astro).

In `src/components/Nav.astro`, add a link in the top bar, just before the
"Book a Strategy Call" button inside `.navbar_button-wrapper`:

```astro
<a href="https://hub.ridgelinedigitalmarketing.com" class="navbar_link rdm-nav-login">Client Login</a>
```

and the same link in the mobile menu, next to the `is-mobile` "Book a Strategy
Call" button. Match the styling to the existing nav links. Add
`rel="nofollow"` if you'd rather search engines didn't follow it (the Hub
sends `noindex` either way).

## 6. GitHub repo secret

`APP_URL` (used by the manual "Manual data refresh" workflow) can change to
`https://hub.ridgelinedigitalmarketing.com` once the domain is live. The old
`vercel.app` URL keeps working too.
