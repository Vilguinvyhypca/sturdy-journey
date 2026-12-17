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
   `go.hymecymeyseh.fun`. It asks MediaSpace for one random photo from the
   configured brand profile. Only photos whose visibility is `public` are
   eligible; private, unlisted, and other-profile media are excluded.
3. The page shows the photo and countdown together with hymecymeyseh.fun
   branding. Use the WillMaster demo's simple countdown behavior as the
   reference, with the photo placed immediately above the countdown. The
   visible three-second countdown begins once the photo appears. Keep
   **Continue to [platform]** available immediately. **Explore Gallery**
   cancels the countdown and opens the MediaSpace gallery.
4. If media fails to load, or does not appear before a short load deadline, the
   page continues to the selected social profile promptly. A failed preview
   must not trap the visitor.

## Serving the preview

- Keep the Worker as the public entry point so the short URL remains on the
  dedicated `go` hostname. The Worker serves the interstitial and retains the
  destination allowlist.
- Add a narrow MediaSpace server endpoint that selects one random public photo
  belonging to the configured brand profile and returns only its ID and
  optimized preview URL. Do not make the Worker fetch the full media catalog
  or accept a caller-supplied media/profile URL.
- Keep the brand profile as a reviewed Worker/application configuration value;
  do not infer it from a request parameter or browser-submitted data.
- Return a bounded thumbnail, not the original full-resolution photo. Use
  cacheable public preview assets and cache the small selection response
  briefly at the edge.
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

The additional media request uses a small cached thumbnail of an already-public
photo from the brand profile. This adds image-transfer traffic but avoids the
larger bandwidth cost and playback variability of video. The load deadline
prevents a slow image from holding the visitor on the page. Crawler and
link-preview requests should be classified and excluded from human-preview and
repeat-visitor counts where possible.

## Deployment and acceptance

- Configure the fixed MediaSpace origin and the existing Cloudflare
  Analytics Engine binding; keep Cloudflare API tokens server-side.
- Deploy the MediaSpace preview endpoint and Worker from reviewed branches.
- Confirm each of the seven `/go/` routes shows a random public photo from the
  configured brand profile and the correct platform destination; verify
  immediate Continue, automatic continuation, gallery cancellation, and
  failed/slow-media fallback.
- Confirm private and unlisted media never appear, signed-out requests do not
  expose private assets, and analytics separates preview views, manual skips,
  automatic redirects, and gallery clicks.
- Verify event records contain no raw IP, full user-agent, referrer path, or
  query string. Verify that an outbound event is not reported as proof of
  arrival on a social platform.
