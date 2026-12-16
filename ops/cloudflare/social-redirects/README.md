# Social redirect Worker

This Worker serves the `/go/{platform}` short links on the dedicated
`go.hymecymeyseh.fun` hostname. It is a separate deployment from
`mediaspace-fallback` and never forwards requests to the MediaSpace origin.

## Redirect destinations

The allowlisted destinations are fixed in `../social-redirects.mjs` and match
the current links on `minamigessel.com`: Instagram `itskanaekase`, GitHub,
Dailymotion, LiveJournal, Dribbble, SoundCloud, and the Steam profile. The
Worker validates every target against its platform hostname allowlist. Change
destinations through a reviewed code change; request input can never select a
destination or host.

## Required runtime settings

Non-secret settings are in `../wrangler-social-redirects.jsonc`.

Set these values with Wrangler before deployment:

- Secret `REPEAT_HASH_SECRET`: random private key for daily rotating HMACs used
  to estimate repeat clicks. The source IP and user-agent are only used in
  memory to make this daily pseudonym; neither raw value is stored.
- Secret `ANALYTICS_API_TOKEN`: Cloudflare account analytics read token for
  the private dashboard query.
- Variable `CF_ACCESS_TEAM_DOMAIN`: full `https://<team>.cloudflareaccess.com`
  issuer URL.
- Variable `CF_ACCESS_AUD`: audience tag for the Cloudflare Access application.
- Variable `ADMIN_EMAIL`: exact email address allowed to view the dashboard.

Configure a Cloudflare Access self-hosted application for
`go.hymecymeyseh.fun/admin*` and an allow policy for the administrator before
deployment. The Worker also validates the signed Access JWT, issuer, audience,
expiration, and email and fails closed if settings are missing or invalid.

## Analytics and privacy

Click events go to the separate `social_redirects` Workers Analytics Engine
dataset. The event records platform, referrer hostname, country code, coarse
device class, traffic class (human, known crawler, or known link preview), and
a daily rotating pseudonymous identifier. It does not retain raw IP addresses,
full user-agent strings, referrer paths, or query strings. Repeat counts are
estimates, and crawler/link-preview classification is heuristic. The analytics
write is separate from the redirect response; dashboard access and analytics
query failures do not affect redirects.

The private dashboard is served at `/admin` on the same hostname. It requires
both Cloudflare Access and valid Worker-side JWT verification. Its API token is
only used server-side and must never be exposed to the browser.

## Development and deployment

Use the pinned Wrangler dependency under `ops/cloudflare`:

```sh
npm --prefix ops/cloudflare exec -- wrangler dev --config ops/cloudflare/wrangler-social-redirects.jsonc
npm --prefix ops/cloudflare exec -- wrangler deploy --config ops/cloudflare/wrangler-social-redirects.jsonc
```

Do not deploy until the Access application, required secrets, and test results
are reviewed. The custom domain will create/update
Cloudflare DNS and TLS configuration for the `go` hostname.
