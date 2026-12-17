# Social redirect preview: architecture proposal

## Purpose

The brand social landing page will use `https://go.hymecymeyseh.fun/go/{platform}`
for its social icons. A short link opens a branded MediaSpace preview on the
`go` hostname, then takes the visitor to the selected, allowlisted social
profile. DevOps will update the brand landing page after the endpoints are
operational.

The live Worker currently redirects immediately. This proposal describes the
preview flow requested in DevOps's follow-up email; implementation should wait
for review of this design.

## Visitor flow

1. A request to `/go/{platform}` resolves only through the fixed platform and
   destination allowlist. Request parameters never supply a destination URL.
2. The Worker returns a small, no-index branded HTML page at
   `go.hymecymeyseh.fun`. It asks MediaSpace for one random public photo or
   video preview. Only media whose visibility is `public` is eligible; private
   and unlisted media are excluded.
3. The page shows the media with hymecymeyseh.fun branding, a visible
   three-second countdown that begins after the preview is displayed, an
   immediately available **Continue to [platform]** link, and an **Explore
   Gallery** link. The latter cancels the countdown and opens the MediaSpace
   gallery.
4. If media fails to load, or does not appear before a short load deadline, the
   page continues to the selected social profile promptly. A failed preview
   must not trap the visitor.
5. For a video preview, use a low-resolution, muted, inline preview with a
   poster fallback. Do not start audio. If a suitably small video preview is
   unavailable, show a photo instead.

## Serving the preview

- Keep the Worker as the public entry point so the short URL remains on the
  dedicated `go` hostname. The Worker serves the interstitial and retains the
  destination allowlist.
- Add a narrow MediaSpace server endpoint that selects one random eligible
  public item and returns only its ID, type, and preview asset URL. Do not make
  the Worker fetch the full media catalog or accept a caller-supplied media URL.
- Return a bounded thumbnail for photos and a lightweight preview rendition
  plus poster for videos. Never send an original full-resolution photo or
  full-length video solely for this interstitial. Use cacheable public preview
  assets and cache the small selection response briefly at the edge.
- Keep the page useful before the media arrives: render the brand, platform
  destination, Continue link, and gallery link in the initial response. Apply
  a strict Content Security Policy, `Referrer-Policy: no-referrer`, and
  `X-Robots-Tag: noindex, nofollow`.

## Analytics and privacy

Keep these events in the dedicated Workers Analytics Engine dataset, separate
from normal MediaSpace visits:

- `preview_view`: sent only after the preview is displayed in a browser;
- `manual_continue`: the visitor activates Continue;
- `automatic_redirect`: the countdown or media-load fallback continues;
- `gallery_click`: the visitor chooses Explore Gallery;
- optionally, `preview_error` for a failed/late asset.

Each event includes the platform, event type, preview media ID, referrer
hostname, country, coarse device class, and human/crawler/link-preview class.
Use the existing daily rotating HMAC identifier for anonymous repeat estimates.
Do not store raw IP addresses, full user-agent strings, referrer paths, or
query strings. Validate browser event submissions against a short-lived token
issued by the Worker so the public event endpoint cannot be used to freely
fabricate events. Treat previews as outbound attempts only: analytics cannot
confirm the destination site loaded successfully.

## Traffic and user impact

An immediate redirect uses one request to the Worker before the social site.
The preview flow adds a small HTML response, a preview-selection request on
cache misses, and one preview asset request. A visitor who continues then makes
the existing outbound request to the social site. The three-second preview
also intentionally adds up to three seconds before automatic continuation;
Continue remains available immediately.

Photos can be served as small cached thumbnails to limit extra bytes. Video
previews cost more bandwidth and can load slowly on cellular connections, so
they must use a low-resolution, short preview rendition and a poster fallback.
The load deadline prevents a slow asset from holding the visitor on the page.
Crawler and link-preview requests should be classified and excluded from
human-preview and repeat-visitor counts where possible.

## Deployment and acceptance

- Configure the fixed MediaSpace origin and the existing Cloudflare
  Analytics Engine binding; keep Cloudflare API tokens server-side.
- Deploy the MediaSpace preview endpoint and Worker from reviewed branches.
- Confirm each of the seven `/go/` routes shows a public preview and the
  correct platform destination; verify immediate Continue, automatic
  continuation, gallery cancellation, and failed/slow-media fallback.
- Confirm private and unlisted media never appear, signed-out requests do not
  expose private assets, and analytics separates preview views, manual skips,
  automatic redirects, and gallery clicks.
- Verify event records contain no raw IP, full user-agent, referrer path, or
  query string. Verify that an outbound event is not reported as proof of
  arrival on a social platform.
