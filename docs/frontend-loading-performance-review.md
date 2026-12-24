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

## Recommended investigation order

1. Capture a browser Network trace for a profile visit and record time to first tile, the duplicate `/api/media` request, image transfer sizes, and total bytes.
2. Remove the duplicate first-page request and compare the trace.
3. Compare local-photo original sizes with generated thumbnail sizes, then estimate the transfer savings for the first 12 tiles.
4. Recheck a profile with a larger catalog and a phone-sized viewport to see whether catalog reads, image decoding, or transfer time is still dominant.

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
