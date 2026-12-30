# IndexNow

MediaSpace uses IndexNow to notify participating search engines when public
profile or media pages are created or changed. Notifications use canonical URLs
from `getSiteUrl()` and `mediaSharePath()`. Private and unlisted media are never
submitted.

The public ownership key is served at
`https://hymecymeyseh.fun/4055189498970c010608f59a056526b9.txt`. The key is public
by design; it proves that MediaSpace controls the site host.

After deploying a release that includes the key file, run
`npm run indexnow:submit` from the repository to notify IndexNow about all URLs
currently listed in the production sitemap. The script deduplicates entries and
submits same-origin URLs in batches. Set `INDEXNOW_SITE_URL` only when submitting
a different verified host.

Normal application updates notify IndexNow after an administrator changes a
profile or media record. Media URL changes notify the old public URL and, when
the resulting visibility is public, the current public URL. Notifications are
best effort and do not fail the admin save when IndexNow is unavailable.

IndexNow requests discovery or refresh; it does not guarantee crawling,
indexing, or ranking. It complements the sitemap and `robots.txt` and does not
replace search-engine webmaster dashboards.
