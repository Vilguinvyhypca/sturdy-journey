# MediaSpace v1 completion checklist

Plan established: 2026-10-18; completion evidence reconciled: 2026-11-30. This is
the working completion plan for the current self-hosted application. It
supersedes the ordering of historical phases in `PROJECT_STATUS.md`; it does not
authorize deployment.

## Latest recorded production verification — 2026-11-26

The production `current` symlink points to isolated release
`20261125T231917135343Z-eebe6d1c`, built from main commit
`eebe6d1c780e8c20d15139d624f1d2a643e62886` (`ready: true`, clean source tree).
The `previous` symlink points to `20261125T223021881610Z-8bd3b1fe`. The November
25 source includes local browser-upload changes as well as the resumable playback
backfill. On November 26, the active health endpoint identified this release;
`/`, `/photos`, `/videos`, `/api/health`, and `/api/media` returned 200. Anonymous
requests for an existing private local video returned 404 with private/no-store
on original, playback, and thumbnail routes and 404 on its page. Its ID was absent
from the public media list. These read-only checks made no production changes.
See the [production release record](operations/production-release-2026-11-16.md)
and [production configuration snapshot](operations/current-production-state-2026-11-08.md).

As of November 15, 2026, Vercel is no longer part of the MediaSpace build,
preview, or release process. DevOps recovery acceptance remains separate.

## Finish line

One administrator can manage profiles and their local photos/videos. Visitors
can browse public profiles and play published media without signing in. Private
media stays administrator-only; unlisted media works by direct link and stays
out of public discovery. Uploads, edits, visibility changes, and deletion behave
reliably, and failures provide useful feedback. The release has recorded security,
browser, and deployment evidence and no unresolved defects that block these flows.

Application completion and DevOps recovery acceptance are separate sign-offs.
New optional features do not extend this checklist automatically.

## Existing implementation and evidence

These are starting points, not a fresh certification of every workflow:

| Area | Evidence | Status / remaining scope |
| --- | --- | --- |
| Profile galleries and administration | [Desktop acceptance](operations/desktop-final-acceptance-2026-11-14.md) and [iPhone/Safari acceptance](operations/iphone-safari-acceptance-2026-11-15.md) | Final desktop and owner iPhone checks are recorded complete |
| Visibility and public filtering | [Authorization matrix](operations/media-authorization.md), built-app checks, and November 26 production probes | Route matrix and public/private production checks recorded complete |
| Catalog writes | [Writer contract](operations/catalog-writes.md), duplicate and cross-process regression coverage | Supported cooperating-writer limits are documented; not a crash-safe multi-file transaction |
| Upload size, content and playback conversion | Browser upload validation and recovery regressions; included in the November 25 production source | Core browser-upload workflow accepted; maintenance folder-import behavior remains separate |
| Local playback and thumbnails | Byte-range/playback coverage, device acceptance, and production access checks | Legacy playback-copy backfill remains maintenance work in the backlog |
| Provider records | `src/lib/media-storage.ts` and storage transaction coverage | Local JSON/media is the supported production provider; disabled legacy providers are outside v1 |
| Recovery screens | Offline and Cloudflare regression suites; historical outage record | Regression coverage exists; no new production outage is required for acceptance |
| Branded video loader | Production release `20261018T170511790687Z-e8155951`; desktop and owner-reported iPhone review | Loader acceptance recorded complete, including its appearance during loading |
| Releases and rollback | [`docs/deployments.md`](deployments.md), deployment checks, and [production release record](operations/production-release-2026-11-16.md) | Active release identity, rollback target, and public/private checks are recorded below |

## Application milestones and completion evidence

All in-scope v1 application milestones listed below are recorded complete. The
separately owned DevOps recovery sign-off and optional backlog items do not block
application completion.

### 1. Catalog and upload correctness

- [x] Make duplicate checking and insertion atomic for participating app processes in the current local catalog,
  retaining the existing per-profile duplicate policy. Two concurrent uploads of
  identical content to one profile must produce one record and a clear duplicate
  response; the rejected upload must not leave stored files behind. Verified by
  `tests/local-upload-concurrency.test.mjs` using overlapping route requests, the
  real catalog implementation, and disposable original/thumbnail/playback files.
  Storage tests also cover concurrent duplicates, cross-profile reuse, legacy
  default profiles, and successful writes after rejection. Included in the
  production source verified November 26. Validation at the implementation
  checkpoint: all 105 tests in
  `npm run test:storage`, targeted ESLint, TypeScript, and `git diff --check` passed.
  Cross-process protection was added on 2026-10-20; see the writer-model item
  below. The production source was verified November 26.
- [x] Test overlapping uploads, edits, imports, and deletion against the supported
  writer model. App media/profile writers, imports, profile assignment, and
  playback backfills now share a Linux flock before reading their mutable snapshot.
  Separate-process tests cover app edits/deletion/insertion alongside a real
  direct import, duplicate rejection, profile writes, contention, exceptions, and
  killed writers. See [writer rules and limitations](operations/catalog-writes.md).
  The supported production workflow uses this protocol. It is not a crash-safe
  multi-file transaction; old/custom writers must not bypass the protocol.
- [x] Resolve invalid-video acceptance for browser uploads: reject corrupt or
  unreadable files, absent/cover-art-only video tracks, and unknown/nonpositive
  duration; enforce the five-minute boundary and clean up rejected files before
  catalog insertion. Real-file route tests cover corrupt bytes, audio-only files,
  301-second videos, empty files, and acceptance at exactly 300 seconds. Probe
  edge-case tests cover unknown duration, cover art, and validator outages;
  existing storage tests cover streaming size limits and abort cleanup.
  Included in the production source verified November 26. This is metadata
  validation, not proof of successful full decoding; browser conversion
  failures are handled in the next checklist item. The folder importer retains
  originals under its existing behavior. Validation:
  all 111 Node regressions, targeted ESLint, TypeScript, and diff checks passed.
- [x] Make browser-upload playback-conversion failures visible and recoverable:
  a successful nonempty playback copy is now required before catalog insertion.
  Failure returns a clear retryable HTTP 503 instead of saving the original as
  ready. Conversion/probe/thumbnail/HEIC processes have bounded runtimes; temporary
  and unaccepted files are cleaned up. An optional thumbnail failure does not
  reject a playable video and is logged. Recheck cancellation before insertion;
  cleanup failures are explicitly reported and logged for the administrator.
  Tests cover failed/empty/missing/killed converters, retry success, thumbnail
  failure, invalid HEIC cleanup, cancellation after processing, catalog-write
  failure, cleanup failure, and preservation of existing files. The browser
  upload fix is included in the production source verified November 26.
  Maintenance imports retain originals privately, log processing failures, exit
  nonzero, and retry conversion on rerun; these commands have not been changed
  into the browser upload's reject-and-remove workflow. All 112 Node regressions,
  targeted ESLint, TypeScript, and diff checks passed.

### 2. Access control and security

- [x] Add bounded application-level rate limits for administrator sign-in,
  local upload creation, private-photo status polling, and media/album deletion. Test rejection, recovery,
  trusted client identity behind Cloudflare, and normal administrator use.
  The experience-event endpoint already has a per-session limiter; this does not
  establish coverage of administrator routes.
  The active application limits login attempts to 10/minute and authenticated
  local uploads to 120/minute with persistent shared quotas. See
  [administrator request limits](operations/admin-rate-limits.md) for the global
  policy, proxy-header tradeoff, and tests. The follow-up branch's private-photo
  status polling limit (600/minute), shared media/album deletion allowance
  (60/minute), and client Retry-After handling are merged into main. All 118 Node
  regressions, targeted lint, TypeScript, and diff checks passed at that checkpoint.
  Inactive legacy cloud-upload creation is outside the supported local v1 paths.
- [x] Audit request origins, input/file validation, response caching, security
  headers, and JSON-LD serialization for the active local-storage paths. Record
  fixes and regression evidence; local media already has private/no-store and
  several security headers, so preserve existing protections. The focused
  hardening checkpoints described below are merged and shipped. The active
  local-storage path review is recorded in the
  [request-hardening audit](operations/request-hardening.md).
  The first hardening pass on `codex/v1-request-hardening` fixes malformed media
  edit JSON, thumbnail cache lifetime, legacy video JSON-LD escaping, and baseline
  response headers. See [findings and open review work](operations/request-hardening.md).
  The follow-up `codex/v1-bounded-admin-json` branch adds a 64 KiB streaming
  JSON-object limit and content-type/UTF-8 validation to media PATCH and profile
  POST/PATCH after authorization. The origin-validation follow-up restricts
  administrator mutations to exact configured origins without trusting forwarded
  hosts. The theme-input/media-cache follow-up applies the JSON limit to theme
  PATCH and private/no-store to all handled media-list GET responses. These
  branches are merged into main and included in the November 17 production
  release. HSTS is not required for the agreed v1 scope and is tracked as an
  optional backlog item. This source review is not a penetration test, nor does
  it verify Cloudflare edge rules or application-level public read/download
  throttling. The route authorization matrix below is complete.
- [x] Add route-level authorization tests for anonymous, administrator, and
  authenticated non-administrator sessions across media lists, individual pages,
  original bytes, converted playback, thumbnails, profile updates, uploads,
  edits, and deletion. Cover public, unlisted, and private visibility; test that
  public previews remain public-only even during an administrator session.
  `codex/v1-media-authorization-matrix` and its related regressions are merged
  into main and included in release `20261117T032302835328Z-8b9ef6fb`. They cover
  original, playback, thumbnail, photo/video page and metadata role/visibility
  matrices, public-list isolation, and anonymous/member mutation denial. See
  [coverage and limits](operations/media-authorization.md). The November 5
  built-app HTTP check covered runtime caching and GET/HEAD/range behavior; the
  November 14 desktop walkthrough and November 15–16 owner-reported iPhone checks
  complete the documented local v1 acceptance.
  A [desktop browser review on October 24](operations/browser-access-review-2026-10-24.md)
  verified disposable-video visibility transitions, sign-out denial, byte ranges,
  runtime HEAD responses, basic playback and deletion against development source
  `e6667df`. Later desktop, photo and iPhone acceptance is recorded under
  [final acceptance](#5-final-acceptance-and-application-sign-off).

### 3. Administrator clarity

- [x] Complete the explicit task in `docs/backlog.md`: distinguish administration
  from public preview with an Admin mode indicator, a distinct header, grouped
  management controls, and a clear profile context. Verify phone and desktop
  layouts and keyboard access; public visitors must not receive management UI.
  Completed in the [November 7 administrator mode review](operations/admin-mode-review-2026-11-07.md)
  on `codex/admin-mode-indicator`; included in the production source verified
  November 26.

### 4. Application maintenance and documentation

- [x] Record administrator changes and important application failures with enough
  context to diagnose them, without logging passwords, session tokens, or private
  file contents. Define retention and how the operator reviews failures.
  Implemented on `codex/admin-operation-logging` and merged in PR #39: local
  catalog, profile and theme changes; safe handled-failure records; Next's Node
  request-error hook; 30-date retention and a 5 MiB/day file cap. See
  [coverage, operator review and limits](operations/operation-logging.md).
  Implementation-checkpoint validation: 153 Node tests, 12 Python tests, lint
  (zero errors/five existing warnings), and the production-mode build/TypeScript
  passed. The earlier 185-check isolated HTTP run belongs to the original
  development checkpoint; later production access verification is recorded below.
  Logging is best-effort, not transactional or tamper-proof. It is included in the
  production source verified November 26; this does not certify capture of every
  process crash.
- [x] Document the local catalog as the current production source of truth,
  its supported writer model, and the supported storage/provider combinations.
  Reconcile Prisma/runtime SQL documentation for retained legacy support; a Neon
  migration is not required to finish the local-storage application. The README
  and [writer contract](operations/catalog-writes.md) describe local JSON/media
  as current production, the cooperating-writer limits, and optional database,
  Blob, Mux, and external-URL records. Prisma is documented as schema reference;
  runtime SQL is not a Prisma migration workflow. Production configuration was
  most recently checked in the November 26 release verification above.
- [x] Update README and project status to reflect local production and the
  current release workflow; mark historical Vercel/Mux instructions explicitly.
  Confirm the active traffic-report schedule/recipients and diagnostics in the
  operator documentation without bundling unrelated email-service changes. See
  the [production check](operations/current-production-state-2026-11-08.md) and
  [traffic report operations](operations/traffic-reports.md). The timer is
  enabled and recent reports were submitted to the local relay; recipient inbox
  delivery still requires SMTP2GO message-activity confirmation. Production
  changes use the self-hosted release workflow in `docs/deployments.md`.

### 5. Final acceptance and application sign-off

- [x] Run applicable Node, Python, lint, TypeScript, and production build checks.
  The operation-logging implementation passed all 153 Node tests and 12 Python
  tests; `npm run test:deployment` passed all six release-workflow tests. Lint
  had zero errors and five existing warnings. The production-mode build passed,
  including TypeScript/static-page generation; the deployment build and smoke
  check also passed. See the [operation logging validation record](operations/operation-logging.md)
  and [production release record](operations/production-release-2026-11-16.md).
- [x] Walk through profile creation/editing, upload, duplicate rejection, media
  edits, visibility transitions, search/filter/pagination, sharing, and deletion
  using disposable development data as administrator and public visitor.
  Completed the [November 14 desktop walkthrough](operations/desktop-final-acceptance-2026-11-14.md)
  on `ddd801f` with a separate temporary app/catalog/storage and administrator/
  visitor Chromium sessions. Actual forms, uploads, visibility changes, distinct
  12/24/30 pagination, search/type/visibility filters, cancellation/deletion and
  sign-out passed. Share reported success, but independent clipboard reads were
  denied. The owner later confirmed iPhone photo/video sharing and device
  acceptance in the [November 15–16 iPhone report](operations/iphone-safari-acceptance-2026-11-15.md).
  Native delete dialogs were not manually clicked in this desktop walkthrough.
  All temporary server data and credentials were removed.
- [x] Verify photo viewing and video startup, buffering, pause/resume, sound,
  swiping, and loader behavior on the user's iPhone and a desktop browser.
  Owner-reported iPhone 14 Pro Max/Safari checks on Wi-Fi and cellular passed
  photo/video playback and swiping, video buffering/seeking/sound, and sharing
  after a brief initial compile/load delay. See the
  [November 15 iPhone results](operations/iphone-safari-acceptance-2026-11-15.md).
  Owner confirmed the branded loader appeared while video loaded/buffered and
  cleared once playback began. Adaptive streaming is not a v1 promise.
- [x] Deploy the approved application changes through the isolated release
  process, verify public pages/API/media and private-access denial, and record
  the release/commit and rollback target. Current release
  `20261125T231917135343Z-eebe6d1c` (commit
  `eebe6d1c780e8c20d15139d624f1d2a643e62886`) is active; previous release
  `20261125T223021881610Z-8bd3b1fe` is the rollback target. The November 26
  checks verified the active release ID, public routes, public media list, and
  anonymous denial of a private video's original, playback, thumbnail, and page.
  See the [production release and access record](operations/production-release-2026-11-16.md).
- [x] Record owner acceptance of the core workflows and any explicit nonblocking
  limitations. No unresolved data-loss, unauthorized-access, or broken-core-flow
  defects may be silently moved into the optional backlog. Owner-reported iPhone
  checks passed on Wi-Fi and cellular, including the branded video loader; the
  owner then directed deployment after acceptance. Desktop and production access
  checks are recorded above. Exact loading durations were not measured, and
  adaptive streaming is outside the v1 acceptance promise. DevOps recovery sign-off
  remains separate.

## DevOps handoff — separate owner

Server snapshots, backup transfer/integrity, restore testing, recovery machines,
host accounts/firewall/tunnel administration, and infrastructure monitoring belong
to DevOps, per the user's direction. DevOps should provide its recovery sign-off;
application work must not claim a successful restore without that evidence.
See the existing operations proposals for the historical recovery scope.

## Outside this v1 finish line

- Social notification monitoring, automated retrieval, and import review queues.
- Paid domain mailboxes and their account integration are outside the original
  v1 finish line. They are active post-v1 work; MediaSpace, Jellyfin, and other
  services are free under the owner's current direction. See the
  [paid email and free services developer/tester TODO](dev-testers/subscriptions-and-payments-todo.md).
- Mux webhook rollout or renewed Mux adoption (explicitly out of current scope).
- Adaptive streaming, optional album covers, location features, and iCloud imports.
- Migration to Neon/Vercel or new provider-selection policies.

Required fixes discovered during acceptance remain required. Changes to product
scope should be recorded explicitly rather than inferred from the optional backlog.

## Historical development checkpoints

The following entries are retained as development history. Statements that work
is pending are superseded by the current checklist and the later acceptance and
release records linked above.

[October 25 photo browser review](operations/photo-browser-review-2026-10-25.md):
disposable PNG upload, duplicate rejection, private/unlisted/public transitions,
signed-out image rendering and deletion/file cleanup passed on source `3c1cf76`.
iPhone/Safari and click-through administrator forms remain pending; this does not
close the broader audit or authorize a merge/deployment.

[October 27 administrator form review](operations/admin-form-review-2026-10-27.md):
real desktop sign-in, photo/video file-input uploads, detail/visibility forms,
delete controls and sign-out passed on development source `7e74b08`. Both fixtures
and their stored files were removed. See the record for native-confirmation
handling limits. iPhone, profile-management and remaining acceptance work stay open.

[October 28 profile form review](operations/profile-form-review-2026-10-28.md):
desktop creation, duplicate-URL and HTTPS-link validation, editing with a fixed
URL, public-preview isolation and signed-out rendering passed on source `d8764b1`.
The empty temporary profile was removed under the writer lock and the original
profiles were verified unchanged. Actual avatar selection and iPhone checks stay open.

[October 29 profile-photo review](operations/avatar-review-2026-10-29.md):
selection offered only a public photo belonging to the profile; private and
other-profile API assignments were rejected. Public rendering fell back to
initials when the selected photo became private, moved or was deleted, and
restored the image when eligible again. New avatar regression tests cover these
rules. All temporary media/profiles were removed; production was unchanged.

[October 29 folder/gallery review](operations/folder-gallery-review-2026-10-29.md):
nested photo-folder import, unsupported-file skipping, load-more pagination,
search and type/visibility controls passed on desktop development. A real issue
was found: completed uploads polluted active search/visibility results and counts.
`codex/v1-folder-gallery-acceptance` fixes insertion/counting to respect the active
filters and adds upload-handler regressions. The fix remains unmerged/undeployed;
iPhone and broader acceptance remain open. All temporary files/profile were removed.

## Pending development hardening — November 1, 2026

[Local upload boundary and administrator caching](operations/local-upload-boundary-2026-11-01.md):
`codex/v1-local-upload-boundary` blocks the old public `/api/upload` fallback when
local mode is enabled, preserving the guarded `/api/local-upload` workflow. It also
adds consistent private/no-store to handled upload/media/theme mutations and
administrator config/usage responses. This work is pending review and deployment;
current production remains the October 30 release. Image-content validation,
experience-event review and wider acceptance remain open.

## Pending photo-validation follow-up — November 2, 2026

[Photo content validation](operations/image-content-validation-2026-11-02.md):
`codex/v1-image-content-validation` adds detected-format and first-frame decoder
checks with a 64-megapixel limit and bounded execution, before browser photos are
saved. HEIC/HEIF gets container and converted-JPEG checks. Rejected/cancelled files
are cleaned up; ordinary accepted originals are unchanged. Tests/build and live
development checks passed; this work remains pending review and deployment.
Traffic-event review and remaining acceptance are still open.

## Visitor-event security checkpoint — November 4, 2026

The independent `codex/v1-experience-request-security` follow-up checks configured
origins, strict streamed JSON/UTF-8, shared rolling quotas (60 events/session/minute
and 1,200 overall/minute), retry responses and private report caching.
See [findings, behavior and limits](operations/experience-ingestion-security-2026-11-04.md).
This remains pending review/deployment. Wider endpoint/cache checks and device
acceptance stay open. Photo-validation PR #22 has since merged into main
`0c61f94`; that source merge does not establish a production deployment.
