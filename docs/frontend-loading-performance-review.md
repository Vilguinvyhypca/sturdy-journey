# MediaSpace frontend loading and performance review

**Reviewed:** 2026-12-23  
**Scope:** Current profile gallery loading path and media tile delivery  
**Evidence:** Source review of the merged application code. Browser timing traces were not collected for this report.

## MediaSpace at a glance

This diagram shows the current production path. The application and data stay on the self-hosted server; Cloudflare provides the public route through its tunnel. The development deployment has separate media and catalog directories.

![MediaSpace application architecture showing visitor and admin access, Cloudflare, application layers, and local data](current-mediaspace-architecture.svg)

```mermaid
flowchart LR
    V[Public visitor] --> CF[Cloudflare public edge and tunnel]
    A[Administrator] --> CF
    CF --> APP[MediaSpace Next.js app<br/>loopback port 3000]

    APP -->|Read profile, settings, and media metadata| CAT[(JSON catalog files<br/>media.json, profiles.json, site-settings.json)]
    APP -->|Public media request| G{Visibility check}
    G -->|Public or unlisted| FILES[(Local media storage)]
    G -->|Private and anonymous| DENY[404 response]
    G -->|Private and administrator| FILES
    FILES -->|Photo, video, thumbnail bytes| V

    A -->|Sign in, upload, edit, organize, delete| ADMIN[Admin pages and protected API routes]
    ADMIN -->|Validate administrator session| APP
    ADMIN -->|Write media and update metadata| FILES
    ADMIN --> CAT

    V -->|Browse profile, gallery, or share page| APP
    APP -->|Initial page and later cursor pages| V
```

**Production data path:** MediaSpace currently uses local files and JSON catalog files. The SQL database, Vercel Blob, and Mux integrations remain optional code paths and are disabled in current production. Private media is checked by the application before file delivery.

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

## Recommended investigation order

1. Capture a browser Network trace for a profile visit and record time to first tile, the duplicate `/api/media` request, image transfer sizes, and total bytes.
2. Remove the duplicate first-page request and compare the trace.
3. Compare local-photo original sizes with generated thumbnail sizes, then estimate the transfer savings for the first 12 tiles.
4. Recheck a profile with a larger catalog and a phone-sized viewport to see whether catalog reads, image decoding, or transfer time is still dominant.

## Limits of this review

This document records behavior visible in the code as of the review date. It does not claim a measured bottleneck or a performance improvement. Those conclusions need browser timing and transfer-size measurements on the development site and, after approval, production.
