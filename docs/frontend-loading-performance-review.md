# MediaSpace frontend loading and performance review

**Reviewed:** 2026-12-23  
**Scope:** Current profile gallery loading path and media tile delivery  
**Evidence:** Source review of the merged application code. Browser timing traces were not collected for this report.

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
    F->>A: Fetch first page again after hydration
    A->>D: Read and filter media
    A-->>F: First page and pagination cursor
    F-->>B: Replace gallery data
    B->>S: Load visible photo and video previews
    B->>A: Fetch another page after “Load more”
```

## What the application already does

- Profile pages render an initial server-side media page, limited to 12 items.
- The gallery requests later items in batches of 12 with a cursor.
- Photo tiles use Next.js `Image` with a responsive `sizes` value and quality 70 when the image optimizer is enabled.
- Local video uploads get a generated thumbnail. The gallery uses that thumbnail instead of loading the full video for its initial poster.
- Local video thumbnail loading is lazy. If a thumbnail is unavailable, frame extraction is deferred until the tile is near the viewport.
- Video tiles can preview on hover or touch-and-hold, while normal tile activation opens the existing viewer.
- Share URLs are now used as the tile link destination, so browsers can show the URL in their status area on hover.

## Current performance concerns

### 1. The initial page is fetched again after server rendering

`ProfilePage` passes its first page to `MediaFeed`. After hydration, `MediaFeed` still requests the first page from `/api/media`. The effect turns on the loading state before the request, so the already-rendered tiles can be replaced by loading placeholders while this duplicate request runs.

**Possible improvement:** Preserve the server-rendered items and skip the duplicate request on first mount. Continue fetching when the user changes search or filters, or when they ask for more items.

### 2. Local photo tiles may download full-size files

`MediaCard` marks `/api/local-media` and `/api/private-media` image URLs as `unoptimized`. This is required for those API-backed image routes, but it bypasses Next.js image resizing and format conversion. The `sizes` and `quality` props therefore do not produce smaller optimized variants for those URLs. A large original photo can cost more to transfer and decode than a gallery tile needs.

**Possible improvement:** Generate a small photo thumbnail for each local upload and use it only in the gallery. Keep the original for the full photo viewer. Preserve the private-media authorization rules when serving private thumbnails.

### 3. Profile setup reads the catalog repeatedly

The profile page loads media for the initial gallery and reads the catalog again to resolve the profile avatar and recommended profile avatar. In file-backed mode, this work grows with the catalog size.

**Possible improvement:** Reuse the already-loaded catalog data in the server request, or introduce a focused catalog lookup for the profile and avatar media rather than repeatedly reading the full catalog.

### 4. Local thumbnails are returned with `no-store`

The local thumbnail response sets `Cache-Control: private, no-store`. The browser can therefore request the thumbnail again on a later visit.

**Possible improvement:** Review whether public thumbnails can use a safe cache policy with versioned URLs. Private thumbnail responses must remain protected and must not be made publicly cacheable.

## Reading and research: what the guidance suggests for MediaSpace

### Book to start with

I recommend *Web Performance in Action: Building Fast Web Pages* by Jeremy L. Wagner (Manning, 2016; ISBN 9781617293771). The publisher describes it as a practical front-end guide covering assessment tools, how pages load, responsive images, fonts, CSS, JavaScript, and caching. It is a good match for understanding the kinds of issues in this report. Some browser and protocol details have aged, so use the current references below when applying a technique to this Next.js app. [Manning book page and contents](https://www.manning.com/books/web-performance-in-action)

### Evidence mapped to our code

| Current code observation | Established guidance | What that means for MediaSpace |
| --- | --- | --- |
| The profile page sends the initial media page to `MediaFeed`, which requests that page again after hydration. | Chrome DevTools recommends recording a page-load trace and using the request timeline to inspect load work and dependencies. [Performance panel](https://developer.chrome.com/docs/devtools/performance/reference) | First confirm the repeat request and its duration in a cold-load Network trace. If present, skip only the redundant first request and compare the same trace again. |
| Local photo tiles use Next.js `Image` with `unoptimized` for application media routes. Next.js says `unoptimized` serves the source as-is, without resizing, changing quality, or format conversion. | Responsive image candidates can reduce image bytes, especially on small screens. web.dev gives an estimate that desktop-sized images may use 2–4 times more data than needed on mobile. [Next.js Image API](https://nextjs.org/docs/app/api-reference/components/image), [web.dev responsive images](https://web.dev/articles/serve-responsive-images) | Measure actual source and tile dimensions first. A gallery thumbnail path is a promising improvement, but it must preserve the current server-side visibility checks. Do not remove `unoptimized` or expose private files just to gain resizing. |
| The first visible photo may be important to when the profile appears ready; the current report has no trace identifying the page's LCP element. | web.dev advises making the LCP resource discoverable early and not lazy-loading an image likely to be in the initial viewport. Offscreen images are good candidates for lazy loading. [LCP optimization](https://web.dev/articles/optimize-lcp), [browser-level lazy loading](https://web.dev/articles/browser-level-image-lazy-loading) | Inspect the actual LCP element on a profile page before changing image loading priorities. Keep below-the-fold tiles deferred where appropriate; do not eagerly prioritize every tile. |
| Local thumbnails currently return `Cache-Control: private, no-store`. | `no-store` tells caches not to retain a response. Stable resources can use versioned URLs and cache lifetimes, while personalized or protected responses need private handling. [MDN Cache-Control](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cache-Control), [MDN HTTP caching guide](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching) | Consider caching only thumbnails that are proven public and have stable, versioned URLs. Leave protected media non-cacheable unless a reviewed authorization-aware design proves another policy safe. |
| Profile rendering reads catalog data more than once for the gallery, avatar, and recommended profile. | DevTools traces help separate server response delay from browser resource and rendering delay. Core Web Vitals describe loading, responsiveness, and visual stability, but source inspection alone cannot tell which dominates here. [DevTools performance reference](https://developer.chrome.com/docs/devtools/performance/reference), [web.dev Core Web Vitals](https://web.dev/articles/vitals) | Add timing around profile/catalog work and compare it with browser transfer and decode time on both a small and large profile. Consolidate reads if traces show catalog work is material. |

These sources support investigation priorities, not a claim that any one change has already improved MediaSpace. We need before-and-after measurements for the development profile page, using the same device, viewport, cache state, and network conditions.

## Code snapshots: current behavior and proposed direction

These short excerpts show the relevant pattern in the current source. They are examples for review, not drop-in changes.

### Initial gallery data

`ProfilePage` fetches the first page on the server and passes it to `MediaFeed`. `MediaFeed` initializes from it, then the effect fetches the same first page again after mount and replaces the items:

```tsx
// src/app/p/[slug]/page.tsx
const page = await getInitialPublicMedia(type, profile.id);
return <MediaFeed profile={profile} initialPage={page} mediaType={type} />;

// src/components/MediaFeed.tsx
const [items, setItems] = useState<MediaItem[]>(initialPage.media);
// The mount effect later fetches /api/media and calls setItems(data.media).
```

**Direction to investigate:** keep the server-rendered first page for the initial unfiltered view; fetch again only when a user changes a filter/search or requests another page. Compare request count and the time until the first tile is usable before and after.

### Photo tile delivery

```tsx
// src/components/MediaCard.tsx
<Image
  src={item.url}
  fill
  sizes="(max-width: 640px) 33vw, 400px"
  quality={70}
  unoptimized={item.url.startsWith("/api/private-media?") ||
               item.url.startsWith("/api/local-media?")}
/>
```

For these protected application routes, `unoptimized` means Next.js sends the source image without its built-in resize/format transformation. That protects the route from an optimizer path that does not forward session headers, but it can make a small gallery tile transfer a large original.

**Direction to investigate:** generate a bounded tile-sized derivative and serve it through a route that repeats the profile/visibility authorization check. Keep the original for the viewer. Compare image bytes and decode time on a phone-sized viewport; do not make protected media public as an optimization shortcut.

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

### Repeatable profile benchmark

1. Use the development profile page and record the exact URL, date, browser/version, device or viewport, and network condition.
2. In Chrome DevTools, open **Network**, enable **Disable cache**, then use **Performance → Record and reload**. Save the trace and record LCP, CLS, document TTFB, JS/CSS request and transfer sizes, photo bytes, and the number of `/api/media` requests.
3. Run the same cold-load procedure **five times** without code or configuration changes. Record each result and the median. Then do a separate warm-cache pass with cache enabled. Don’t mix cold and warm runs.
4. Record one “Load up to 12 more” interaction separately: click-to-response time, request duration, bytes, and whether existing tiles move or disappear.
5. Make one proposed change on a branch, repeat the same runs under the same conditions, and compare medians. Keep the change only if it improves the user-facing measure without breaking private-media behavior or the gallery flow.
6. For real-user Core Web Vitals, use the 75th percentile, separated by mobile and desktop. Current “good” targets are LCP ≤2.5 seconds, INP ≤200 milliseconds, and CLS ≤0.1. Five lab runs are not enough to claim field Core Web Vitals performance. [web.dev thresholds and percentile guidance](https://web.dev/articles/vitals)

Capture iPhone Safari acceptance separately on the physical phone; desktop CPU/network emulation is not a substitute for that check.

## Recommended investigation order

1. Establish the five-run cold and warm profile baseline above, including the duplicate `/api/media` request and first-tile/LCP timing.
2. Remove the duplicate first-page request on a branch and compare the same run set.
3. Compare local-photo original sizes with generated thumbnail sizes, then measure transfer and decode savings for the first 12 tiles.
4. Recheck a profile with a larger catalog and a phone-sized viewport to see whether catalog reads, image decoding, CSS, or transfer time is still dominant.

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
