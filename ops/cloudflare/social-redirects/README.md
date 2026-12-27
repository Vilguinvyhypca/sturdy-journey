# Social redirect Worker

This Worker serves `/go/{platform}` on `go.hymecymeyseh.fun`. Social icons on
the brand landing page can link to these stable short URLs. The Worker is
separate from `mediaspace-fallback`.

## Visitor flow

For a human visitor, the Worker displays a branded preview page with a random
photo from the configured MediaSpace profile. Only public photos are eligible;
private, unlisted, and other-profile media are excluded. The photo appears above
a three-second countdown. **Continue to [platform]** is available immediately;
**Explore Gallery** cancels the countdown. If the photo fails or takes too long
to load, the Worker continues to the selected social profile promptly.

The sixteen platform routes are fixed in `../social-redirects.mjs`. Instagram
randomly selects one of 27 curated accounts on each visit. The X route targets
`https://x.com/minamigessel`; TikTok targets
`https://www.tiktok.com/@minamigessell/`; Mix targets
`https://mix.com/minamigessel`; Facebook targets
`https://www.facebook.com/kanaekasekanaekase/`; Flickr targets
`https://www.flickr.com/photos/205223834@N06/`; Bluesky targets
`https://bsky.app/profile/minamigessel.bsky.social`. All candidate destinations are
checked against the platform hostname allowlist; request input
can never select a destination or host. Known link-preview crawlers bypass the
human interstitial and go directly to the selected allowlisted destination.

## Required runtime settings

Non-secret Worker settings are in `../wrangler-social-redirects.jsonc`:

- `MEDIA_ORIGIN`: fixed MediaSpace origin used for preview metadata and images.
- `GALLERY_PATH`: profile gallery opened by **Explore Gallery**.
- Secret `REPEAT_HASH_SECRET`: private key for daily rotating HMAC visitor IDs.
  Source IP and user-agent are used only in memory to create the pseudonym.

In the MediaSpace production environment, set
`SOCIAL_PREVIEW_PROFILE_ID=minamigessel`. The MediaSpace image endpoint checks
the media item's current profile and public visibility on every request. It
generates and serves a bounded WebP thumbnail instead of the original photo.

The analytics dashboard is at
`https://hymecymeyseh.fun/admin/social-redirects` and uses the existing
MediaSpace administrator sign-in. MediaSpace queries Cloudflare Analytics
Engine from the server using `CLOUDFLARE_ANALYTICS_API_TOKEN` with
`Account Analytics Read`. Keep that token out of the Worker, browser code, Git,
and chat. No Cloudflare Access login is used for this feature.

## Analytics and privacy

Events are written to the separate `social_redirects` Workers Analytics Engine
dataset. Event types distinguish rendered previews, manual Continue clicks,
automatic redirects, gallery clicks, preview errors, and crawler bypasses.
Records include platform, preview media ID, referrer hostname, country, coarse
device class, traffic class, and a daily rotating pseudonymous ID. They do not
include raw IP addresses, full user-agent strings, referrer paths, or query
strings. Repeat counts are estimates. An outbound event indicates an attempt;
it cannot confirm that the social platform loaded.

The Worker briefly caches only the list of eligible photo IDs. The photo
endpoint rechecks visibility before serving and is not shared-cached, so
changing a photo to private takes effect immediately.

## Development and deployment

Use the pinned Wrangler dependency under `ops/cloudflare`:

```sh
npm --prefix ops/cloudflare exec -- wrangler dev --config ops/cloudflare/wrangler-social-redirects.jsonc
npm --prefix ops/cloudflare exec -- wrangler deploy --config ops/cloudflare/wrangler-social-redirects.jsonc
```

Do not deploy until the Worker secret, MediaSpace production API token,
`SOCIAL_PREVIEW_PROFILE_ID`, and implementation review are complete. The custom
domain binds the `go` hostname to this Worker.
