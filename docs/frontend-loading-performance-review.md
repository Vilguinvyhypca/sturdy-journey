# MediaSpace frontend loading and performance review

**Reviewed:** 2026-12-23  
**Scope:** Current profile gallery loading path and media tile delivery  
**Evidence:** Source review and one GTmetrix homepage report. No profile-page performance comparison has been recorded yet.

## Loading flow

```mermaid
sequenceDiagram
    participant B as Browser
    participant P as Profile page
    participant D as Media catalog
    participant F as MediaFeed
    participant A as Media API
    participant S as Media storage

    B->>P: Request /p/{profile-slug}
    P->>D: Resolve profile and public media
    D-->>P: First page (up to 12 items)
    P->>D: Read media for profile photo and recommendation
    P-->>B: Server-render profile and initial tiles
    B->>F: Hydrate MediaFeed
    Note over F,A: Search/filter changes request /api/media; initial public page is reused
    B->>S: Load visible photo and video previews
    B->>A: Fetch another page after “Load more”
```

## What the application already does

- Profile pages render an initial server-side media page, limited to 12 items.
- The gallery requests later items in batches of 12 with a cursor.
- Photo tiles use Next.js `Image` with a responsive `sizes` value and quality 70 when the image optimizer is enabled.
- The first tile in a public gallery is requested eagerly with high fetch priority; subsequent tiles remain lazy. Admin galleries do not prioritize a tile.
- Local video uploads get a generated thumbnail. The gallery uses that thumbnail instead of loading the full video for its initial poster.
- Local video thumbnail loading is lazy. If a thumbnail is unavailable, frame extraction is deferred until the tile is near the viewport.
- Video tiles can preview on hover or touch-and-hold, while normal tile activation opens the existing viewer.
- Share URLs are now used as the tile link destination, so browsers can show the URL in their status area on hover.

## Current performance concerns

### 1. The initial page is fetched again after server rendering

`ProfilePage` passes its first page to `MediaFeed`. Before `perf/skip-initial-public-media-fetch`, the component requested the same first page again after hydration, potentially replacing already-rendered tiles with loading placeholders. The branch change now skips that matching public request.

**Change on `perf/skip-initial-public-media-fetch`:** Reuse the server-rendered first page for the initial public view and skip its matching `/api/media` request. Search, visibility filters, admin views, and subsequent pages still use the API. This removes one duplicate media-list request from a public profile visit; a browser trace should confirm the request count and compare response timing after release.

### 2. Local photo tiles may download full-size files

`MediaCard` now uses a bounded `/api/local-thumbnail` derivative for local photo tiles. Those API routes stay `unoptimized` because Next.js cannot safely resize the protected route itself. Existing catalog photos without generated thumbnails fall back to the original until the maintenance backfill runs, so they can still cost more to transfer and decode than a gallery tile needs.

**Change on `perf/local-photo-gallery-thumbnails`:** Generate a 640×640 JPEG derivative for local photos with Sharp, and use it in gallery tiles. The full photo viewer continues to request the original. The thumbnail route repeats the media visibility and local-storage checks. A missing thumbnail falls back to the original so existing catalog entries continue to display while they are backfilled.

### 3. Profile setup materializes catalog records more than once

Before `perf/reuse-profile-catalog-data`, the profile route asked `getInitialPublicMedia` for the first page and then called `readMedia` again for the avatars. The media module caches its parsed file data, but each call still maps all records into public media objects. The route also read `profiles.json` once to find the current profile and again to choose a recommendation.

**Change on `perf/reuse-profile-catalog-data`:** Read the media and profile catalogs once in the profile page and pass those server-only arrays to the initial-page and recommendation helpers. The homepage also reuses its media array for the first page and recommended avatar. This removes duplicate full-catalog mapping and one profile-file read in those render paths. A profile trace should show whether that work materially affects server response time.

### 4. Local thumbnails are returned with `no-store`

The local thumbnail response sets `Cache-Control: private, no-store`. The browser can therefore request the thumbnail again on a later visit.

**Possible improvement:** Review whether public thumbnails can use a safe cache policy with versioned URLs. Private thumbnail responses must remain protected and must not be made publicly cacheable.

## Reading and research: what the guidance suggests for MediaSpace

### Book to start with

I recommend *Web Performance in Action: Building Fast Web Pages* by Jeremy L. Wagner (Manning, 2016; ISBN 9781617293771). The publisher describes it as a practical front-end guide covering assessment tools, how pages load, responsive images, fonts, CSS, JavaScript, and caching. It is a good match for understanding the kinds of issues in this report. Some browser and protocol details have aged, so use the current references below when applying a technique to this Next.js app. [Manning book page and contents](https://www.manning.com/books/web-performance-in-action)

### Evidence mapped to our code

| Current code observation | Established guidance | What that means for MediaSpace |
| --- | --- | --- |
| The profile page sends the initial media page to `MediaFeed`; the component now reuses that page for the initial public view. | Chrome DevTools recommends recording a page-load trace and using the request timeline to inspect load work and dependencies. [Performance panel](https://developer.chrome.com/docs/devtools/performance/reference) | Confirm that a cold profile visit has one fewer `/api/media` request and compare server response timing in the same trace after release. |
| Local photo tiles use generated 640×640 JPEGs through the visibility-checked thumbnail route. Existing items can still fall back to originals until backfill. | Responsive image candidates can reduce image bytes, especially on small screens. web.dev gives an estimate that desktop-sized images may use 2–4 times more data than needed on mobile. [Next.js Image API](https://nextjs.org/docs/app/api-reference/components/image), [web.dev responsive images](https://web.dev/articles/serve-responsive-images) | Run the approved backfill, then compare source and derivative byte sizes and measure transfer/decode time for the first 12 tiles. Keep thumbnail authorization checks in place. |
| GTmetrix flags a lazy-loaded LCP image, but its shared report hides the full waterfall URL. `MediaCard` images default to lazy loading, and local and Mux video thumbnails also load lazily or eagerly without a first-item distinction. | web.dev advises making the LCP resource discoverable early and not lazy-loading an image likely to be in the initial viewport. Offscreen images are good candidates for lazy loading. [LCP optimization](https://web.dev/articles/optimize-lcp), [browser-level lazy loading](https://web.dev/articles/browser-level-image-lazy-loading) | Give the first public gallery tile eager loading and high fetch priority, while keeping the rest lazy. Compare the same GTmetrix page after release; its report can confirm whether LCP improves. |
| Local thumbnails currently return `Cache-Control: private, no-store`. | `no-store` tells caches not to retain a response. Stable resources can use versioned URLs and cache lifetimes, while personalized or protected responses need private handling. [MDN Cache-Control](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cache-Control), [MDN HTTP caching guide](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching) | Consider caching only thumbnails that are proven public and have stable, versioned URLs. Leave protected media non-cacheable unless a reviewed authorization-aware design proves another policy safe. |
| Profile rendering now shares the in-memory media and profile arrays across the initial page, avatar, and recommendation helpers. | DevTools traces help separate server response delay from browser resource and rendering delay. Core Web Vitals describe loading, responsiveness, and visual stability, but source inspection alone cannot tell which dominates here. [DevTools performance reference](https://developer.chrome.com/docs/devtools/performance/reference), [web.dev Core Web Vitals](https://web.dev/articles/vitals) | Compare server response time and browser transfer/decode time on a small and large profile; source review alone cannot show whether catalog work is user-visible. |

These sources support investigation priorities, not a claim that any one change has already improved MediaSpace. We need before-and-after measurements for the development profile page, using the same device, viewport, cache state, and network conditions.

## Code snapshots: current behavior and proposed direction

These short excerpts show the relevant pattern in the current source. They are examples for review, not drop-in changes.

### Initial gallery data

`ProfilePage` fetches the first page on the server and passes it to `MediaFeed`. The updated effect reuses that data for the initial public view. It still fetches when the query changes, when an administrator needs a different view, or when another page is requested:

```tsx
// src/app/p/[slug]/page.tsx
const page = await getInitialPublicMedia(type, profile.id);
return <MediaFeed profile={profile} initialPage={page} mediaType={type} />;

// src/components/MediaFeed.tsx
const [items, setItems] = useState<MediaItem[]>(initialPage.media);
// The initial public query reuses initialPage; filter changes fetch /api/media.
```

**Direction to investigate:** keep the server-rendered first page for the initial unfiltered view; fetch again only when a user changes a filter/search or requests another page. Compare request count and the time until the first tile is usable before and after.

### Photo tile delivery

```tsx
// src/components/MediaCard.tsx
<Image
  src={photoSource}
  fill
  sizes="(max-width: 640px) 33vw, 400px"
  quality={70}
  loading={priority ? "eager" : "lazy"}
  fetchPriority={priority ? "high" : "auto"}
  unoptimized={photoSource.startsWith("/api/private-media?") ||
               photoSource.startsWith("/api/local-media?") ||
               photoSource.startsWith("/api/local-thumbnail?")}
/>
```

`MediaFeed` passes `priority` only to the first tile in a public gallery. `VideoThumbnail` applies the same loading and fetch priority to local and Mux posters. This addresses the GTmetrix lazy-LCP audit candidate; the report’s restricted waterfall does not expose the exact LCP URL, so the next GTmetrix run must confirm whether this tile was the LCP image.

For these protected application routes, `unoptimized` means Next.js sends the source image without its built-in resize/format transformation. That protects the route from an optimizer path that does not forward session headers, but it can make a small gallery tile transfer a large original.

The merged photo-thumbnail change generates bounded derivatives during uploads and imports. Existing local media still needs the approved backfill. Keep the original for the viewer; do not make protected media public as an optimization shortcut.

### CSS as a measured question

The fresh build produced one CSS file at **43.3 KB raw / about 8.5 KB gzip**. That is a bundle-size observation only. The report has not found a CSS rule or stylesheet request that causes a measurable delay. The profile trace should show when this stylesheet is requested and whether it blocks the first useful paint before we propose CSS changes.

## Baseline build size and benchmark plan

### Build size snapshot

Measured locally after a successful `npm run build` on **2026-12-23 19:32 EST**, source commit **`0e5c6c5`**, using **Next.js 16.3.1**:

| Measurement | Current snapshot | Meaning |
| --- | ---: | --- |
| `.next/` directory | **281 MB** | Entire local build output, including server bundles and build metadata. Not a visitor download size. |
| `.next/static` directory | **2.7 MB** | Static client assets on disk. |
| All static `.js` and `.css` files | **2.38 MB raw** | 69 files across all routes, including admin and pages a profile visitor may never open. |
| Profile route JS chunks plus shared runtime | **1.93 MB raw / ~563 KB gzip estimate** | Sum of 17 files referenced by the profile route manifest and shared runtime. |
| CSS file | **43.3 KB raw / ~8.5 KB gzip estimate** | Single generated stylesheet. |

The gzip figures are local per-file estimates. They are not measured HTTP transfer sizes and do not include HTML/RSC data, photos, or video. A real browser Network trace is needed to confirm the exact files and bytes requested on a profile visit. This is the first recorded baseline, so it cannot yet show whether a build change made the application larger or smaller.

### GTmetrix homepage snapshot

The public [GTmetrix report for the homepage](https://gtmetrix.com/reports/hymecymeyseh.fun/grUE1ll7/) was generated **2026-12-23** from Seattle, WA, using Chrome 154 and Lighthouse 12.6.1. It reports:

| Metric | Result | Reading |
| --- | ---: | --- |
| GTmetrix grade | **B** | Combined grade for performance and structure. |
| Performance / Structure | **86% / 77%** | Structure has more room for audit-driven improvements. |
| Total page size / requests | **7.93 MB / 70** | Includes all resources the homepage loaded in this run; inspect the waterfall to identify the largest or late requests. |
| First Contentful Paint | **0.57 s** | Initial content appears quickly in this lab run. |
| Largest Contentful Paint | **2.4 s** | Near the 2.5-second “good” Core Web Vitals threshold; the exact LCP element should be identified before changing priorities. GTmetrix’s own tighter guidance on this report is 1.2 seconds. |
| Total Blocking Time | **82 ms** | Under GTmetrix’s 150 ms guidance for this metric. TBT is a lab diagnostic, not a substitute for field INP. |
| Cumulative Layout Shift | **0.03** | Under the 0.1 “good” threshold. |
| Onload / Fully Loaded | **9.0 s / 9.3 s** | A long tail remains after early paint. This does not mean the page stayed blank for 9 seconds; the waterfall is needed to determine which requests keep the load open. |
| Resource breakdown | **7.36 MB images, 534 KB JavaScript** | Images make up most of the 7.93 MB total page weight. |

This is a single desktop lab run of **`/`**, not a profile-gallery benchmark and not field data. The 7.93 MB page transfer also measures a different thing from the local 2.38 MB sum of all generated JS/CSS or the 281 MB `.next` directory. Keep it as the homepage baseline, and use a separate GTmetrix profile report before attributing profile/gallery behavior to images, video, third-party code, or any other resource.

The rendered report’s Top Issues rank **Avoid enormous network payloads** highest, then **Don’t lazy load Largest Contentful Paint image**, followed by static asset caching and image sizing; reducing unused JavaScript is lower priority. The report also marks 2.4-second LCP as much longer than its 1.2-second recommendation. Its full waterfall detail is access restricted. The first code change therefore gives eager, high-priority loading to only the first public gallery tile, which is the likely LCP candidate, and leaves other tiles lazy. Recheck the same GTmetrix page after deployment; image derivative work is a separate follow-up to address the high image payload and sizing audits.

### GTmetrix comparison procedure

1. Keep the shared GTmetrix report as the homepage baseline. Record its URL, date, browser, test location, settings, grade, LCP, TBT, CLS, page size, request count, and fully loaded time.
2. Inspect the report’s **Performance** and **Waterfall** tabs. Record the LCP element, the largest transferred resources, and any request that finishes late. These are the candidates for code-level investigation.
3. Run GTmetrix on the profile URL as a separate baseline before changing profile/gallery code. Keep that page’s analysis settings the same for every comparison. GTmetrix says each test uses a fresh browser profile, so these reports represent cold browser-cache lab runs; they do not measure warm-cache visits. [GTmetrix test browser behavior](https://gtmetrix.com/blog/why-is-gtmetrix-seeing-a-different-version-of-my-page/)
4. Make one measured code change on a branch, then re-test the same URL with the same GTmetrix analysis settings. Compare report history and waterfall, including LCP, transferred bytes, request count, and fully loaded time. Keep a change when it improves the relevant result and preserves the media flow and privacy rules.
5. Measure “Load up to 12 more” separately if gallery continuation is a target. Record click-to-response time and whether existing tiles move or disappear.
6. Use field Core Web Vitals separately when available; lab GTmetrix scores alone do not show user-level 75th-percentile results. The current “good” field targets are LCP ≤2.5 seconds, INP ≤200 milliseconds, and CLS ≤0.1. [web.dev thresholds and percentile guidance](https://web.dev/articles/vitals)

Capture iPhone Safari acceptance separately on the physical phone; desktop CPU/network emulation is not a substitute for that check.

## Recommended investigation order

1. Establish the five-run cold and warm profile baseline above, including the duplicate `/api/media` request and first-tile/LCP timing.
2. Review and merge the duplicate first-page request change on its branch, then compare the same run set after release.
3. Run `scripts/backfill-local-thumbnails.mjs` through the approved maintenance workflow for existing local photos and videos; then compare original and thumbnail sizes and measure transfer/decode savings for the first 12 tiles.
4. Recheck a profile with a larger catalog and a phone-sized viewport to see whether server response time, image decoding, CSS, or transfer time is still dominant.

## Limits of this review

This document records behavior visible in the code as of the review date. It does not claim a measured bottleneck or a performance improvement. Those conclusions need browser timing and transfer-size measurements on the development site and, after approval, production.

## Works cited

- Wagner, Jeremy L. *Web Performance in Action: Building Fast Web Pages*. Manning, 2016. ISBN 9781617293771. [Publisher description and table of contents](https://www.manning.com/books/web-performance-in-action).
- Chrome for Developers. [Performance panel: record and inspect page-load traces](https://developer.chrome.com/docs/devtools/performance/reference).
- Google web.dev. [Optimize Largest Contentful Paint](https://web.dev/articles/optimize-lcp).
- Google web.dev. [Serve responsive images](https://web.dev/articles/serve-responsive-images).
- Google web.dev. [Browser-level image lazy loading](https://web.dev/articles/browser-level-image-lazy-loading).
- Google web.dev. [Web Vitals](https://web.dev/articles/vitals).
- MDN Web Docs. [Cache-Control header](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cache-Control) and [HTTP caching guide](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching).
- Vercel. [Next.js Image component API reference](https://nextjs.org/docs/app/api-reference/components/image).
- GTmetrix. [MediaSpace homepage performance report, generated 2026-12-23](https://gtmetrix.com/reports/hymecymeyseh.fun/grUE1ll7/).
