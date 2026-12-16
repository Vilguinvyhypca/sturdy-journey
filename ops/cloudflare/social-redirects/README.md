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

Set this value with Wrangler before deployment:

- Secret `REPEAT_HASH_SECRET`: random private key for daily rotating HMACs used
  to estimate repeat clicks. The source IP and user-agent are only used in
  memory to make this daily pseudonym; neither raw value is stored.

The analytics dashboard is part of MediaSpace at
`https://hymecymeyseh.fun/admin/social-redirects`. It uses the existing
MediaSpace administrator sign-in and session. The `go` Worker does not serve a
login page or dashboard, and no Cloudflare Access application is needed for
this feature. MediaSpace queries Cloudflare's Analytics Engine SQL API from the
server using `CLOUDFLARE_ANALYTICS_API_TOKEN`; configure that secret in the
MediaSpace production environment with the `Account Analytics Read` permission.
Never put that token in the Worker, browser code, Git, or chat.

## Analytics and privacy

Click events go to the separate `social_redirects` Workers Analytics Engine
dataset. The event records platform, referrer hostname, country code, coarse
device class, traffic class (human, known crawler, or known link preview), and
a daily rotating pseudonymous identifier. It does not retain raw IP addresses,
full user-agent strings, referrer paths, or query strings. Repeat counts are
estimates, and crawler/link-preview classification is heuristic. The analytics
write is separate from the redirect response; dashboard access and analytics
query failures do not affect redirects.

Only redirect events are written by the Worker. The dashboard query token is
used only by the MediaSpace server and must never be exposed to the browser.

## Development and deployment

Use the pinned Wrangler dependency under `ops/cloudflare`:

```sh
npm --prefix ops/cloudflare exec -- wrangler dev --config ops/cloudflare/wrangler-social-redirects.jsonc
npm --prefix ops/cloudflare exec -- wrangler deploy --config ops/cloudflare/wrangler-social-redirects.jsonc
```

Do not deploy until the required Worker secret and MediaSpace production API
token are configured and the change is reviewed. The custom domain will create/update
Cloudflare DNS and TLS configuration for the `go` hostname.
