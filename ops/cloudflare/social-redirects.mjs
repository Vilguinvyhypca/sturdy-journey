const PLATFORMS = new Map([
  ["instagram", { label: "Instagram", hosts: new Set(["instagram.com", "www.instagram.com"]) }],
  ["facebook", { label: "Facebook", hosts: new Set(["facebook.com", "www.facebook.com"]) }],
  ["flickr", { label: "Flickr", hosts: new Set(["flickr.com", "www.flickr.com"]) }],
  ["bluesky", { label: "Bluesky", hosts: new Set(["bsky.app"]) }],
  ["x", { label: "X", hosts: new Set(["x.com", "www.x.com"]) }],
  ["tiktok", { label: "TikTok", hosts: new Set(["tiktok.com", "www.tiktok.com"]) }],
  ["mix", { label: "Mix", hosts: new Set(["mix.com", "www.mix.com"]) }],
  ["github", { label: "GitHub", hosts: new Set(["github.com", "www.github.com"]) }],
  ["dailymotion", { label: "Dailymotion", hosts: new Set(["dailymotion.com", "www.dailymotion.com"]) }],
  ["livejournal", { label: "LiveJournal", hosts: new Set(["minamigessel.livejournal.com", "livejournal.com", "www.livejournal.com", "livejournal.ru", "www.livejournal.ru"]) }],
  ["dribbble", { label: "Dribbble", hosts: new Set(["dribbble.com", "www.dribbble.com"]) }],
  ["soundcloud", { label: "SoundCloud", hosts: new Set(["soundcloud.com", "www.soundcloud.com"]) }],
  ["steam", { label: "Steam", hosts: new Set(["steamcommunity.com", "www.steamcommunity.com"]) }],
  ["pinterest", { label: "Pinterest", hosts: new Set(["pinterest.com", "www.pinterest.com"]) }],
  ["9gag", { label: "9GAG", hosts: new Set(["9gag.com", "www.9gag.com"]) }],
  ["giphy", { label: "Giphy", hosts: new Set(["giphy.com", "www.giphy.com"]) }],
]);

const DESTINATIONS = new Map([
  ["facebook", "https://www.facebook.com/kanaekasekanaekase/"],
  ["flickr", "https://www.flickr.com/photos/205223834@N06/"],
  ["bluesky", "https://bsky.app/profile/minamigessel.bsky.social"],
  ["x", "https://x.com/minamigessel"],
  ["tiktok", "https://www.tiktok.com/@minamigessell/"],
  ["mix", "https://mix.com/minamigessel"],
  ["instagram", [
    "https://www.instagram.com/loneliness_sweeti/",
    "https://www.instagram.com/stickyricesana/",
    "https://www.instagram.com/kyuwonorkyuon/",
    "https://www.instagram.com/lintorious/",
    "https://www.instagram.com/iamsarahkim/",
    "https://www.instagram.com/shannon_nigaa/",
    "https://www.instagram.com/miguel_es19/",
    "https://www.instagram.com/asharamkushwah68/",
    "https://www.instagram.com/deepicone/",
    "https://www.instagram.com/shivam_prjapti_8/",
    "https://www.instagram.com/seventh_mix/",
    "https://www.instagram.com/alanlovefilm2020/",
    "https://www.instagram.com/kazuyatokorodani/",
    "https://www.instagram.com/mebilxusan/",
    "https://www.instagram.com/throneborn/",
    "https://www.instagram.com/madden27legends/",
    "https://www.instagram.com/khmer_talk/",
    "https://www.instagram.com/feflat5944/",
    "https://www.instagram.com/john.aguilera.56/",
    "https://www.instagram.com/kensuke.pp/",
    "https://www.instagram.com/jenna8833/",
    "https://www.instagram.com/amitchell84/",
    "https://www.instagram.com/emberwildeplays/",
    "https://www.instagram.com/craig_dejean/",
    "https://www.instagram.com/hera_voca/",
    "https://www.instagram.com/alissade/",
    "https://www.instagram.com/asgharfouladi4424/",
  ]],
  ["github", "https://github.com/minamigess3l"],
  ["dailymotion", "https://www.dailymotion.com/user/minamigessel01"],
  ["livejournal", "https://minamigessel.livejournal.com"],
  ["dribbble", "https://dribbble.com/minamigessel"],
  ["soundcloud", "https://soundcloud.com/minamigessel"],
  ["steam", "https://steamcommunity.com/profiles/76561198590080758/"],
  ["pinterest", "https://www.pinterest.com/minamigessel0812/_profile/"],
  ["9gag", "https://9gag.com/u/minamigessel"],
  ["giphy", "https://giphy.com/channel/minamigessel"],
]);

const PREVIEW_AGENT = /facebookexternalhit|twitterbot|slackbot|discordbot|whatsapp|telegrambot|linkedinbot|pinterest|embedly|iframely|skypeuripreview|applebot/i;
const CRAWLER_AGENT = /bot|crawler|spider|slurp|preview|monitor|headless|inspectiontool/i;
const EVENT_TYPES = new Set(["preview_view", "manual_continue", "automatic_redirect", "gallery_click", "preview_error", "crawler_bypass"]);
const encoder = new TextEncoder();

function classifyDevice(userAgent) {
  if (!userAgent) return "unknown";
  if (/ipad|tablet|kindle|silk/i.test(userAgent)) return "tablet";
  if (/mobile|iphone|ipod|android/i.test(userAgent)) return "mobile";
  return "desktop";
}

function classifyTraffic(userAgent) {
  if (PREVIEW_AGENT.test(userAgent)) return "preview";
  if (CRAWLER_AGENT.test(userAgent)) return "crawler";
  return "human";
}

function referrerDomain(request) {
  const value = request.headers.get("referer");
  if (!value) return "direct";
  try {
    return new URL(value).hostname.toLowerCase().slice(0, 253) || "unknown";
  } catch {
    return "unknown";
  }
}

function countryCode(request) {
  const value = request.headers.get("cf-ipcountry")?.toUpperCase();
  return value && /^[A-Z]{2}$/.test(value) ? value : "unknown";
}

async function hmacKey(env) {
  if (!env.REPEAT_HASH_SECRET) throw new Error("Analytics HMAC secret is not configured.");
  return crypto.subtle.importKey("raw", encoder.encode(env.REPEAT_HASH_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

async function dailyVisitorHash(request, env) {
  const ip = request.headers.get("cf-connecting-ip");
  if (!ip) return "";
  const day = new Date().toISOString().slice(0, 10);
  const userAgent = request.headers.get("user-agent")?.slice(0, 512) ?? "";
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(env), encoder.encode(`${day}\n${ip}\n${userAgent}`)));
  return Array.from(digest.slice(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function getDestination(platform) {
  const raw = DESTINATIONS.get(platform);
  const config = PLATFORMS.get(platform);
  if (!raw || !config) return null;
  const candidates = Array.isArray(raw) ? raw : [raw];
  const targets = candidates.map((candidate) => {
    try {
      const target = new URL(candidate);
      if (target.protocol !== "https:" || !config.hosts.has(target.hostname.toLowerCase()) || target.username || target.password) return null;
      return target.toString();
    } catch {
      return null;
    }
  });
  if (targets.some((target) => !target) || !targets.length) return null;
  if (targets.length === 1) return targets[0];
  const max = Math.floor(0x1_0000_0000 / targets.length) * targets.length;
  const random = new Uint32Array(1);
  do crypto.getRandomValues(random); while (random[0] >= max);
  return targets[random[0] % targets.length];
}

async function writeEvent(env, context, eventType) {
  if (!env.REDIRECT_ANALYTICS || !EVENT_TYPES.has(eventType)) return;
  try {
    env.REDIRECT_ANALYTICS.writeDataPoint({
      blobs: [
        context.platform,
        context.referrer,
        context.country,
        context.device,
        context.trafficType,
        context.visitorHash,
        eventType,
        context.mediaId,
      ],
      doubles: [1],
      indexes: [context.platform],
    });
  } catch {
    console.error(JSON.stringify({ event: "redirect_analytics_write_failed", platform: context.platform, type: eventType }));
  }
}

async function requestContext(request, platform, mediaId, env) {
  const userAgent = request.headers.get("user-agent")?.slice(0, 512) ?? "";
  return {
    platform,
    mediaId,
    referrer: referrerDomain(request),
    country: countryCode(request),
    device: classifyDevice(userAgent),
    trafficType: classifyTraffic(userAgent),
    visitorHash: await dailyVisitorHash(request, env),
  };
}

function bytesToBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function signEventContext(context, env) {
  const payload = bytesToBase64Url(encoder.encode(JSON.stringify({ ...context, expires: Date.now() + 10 * 60_000 })));
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(env), encoder.encode(payload)));
  return `${payload}.${bytesToBase64Url(signature)}`;
}

async function verifyEventContext(token, env) {
  if (typeof token !== "string" || token.length > 4096) return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  try {
    const verified = await crypto.subtle.verify("HMAC", await hmacKey(env), base64UrlToBytes(signature), encoder.encode(payload));
    if (!verified) return null;
    const context = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payload)));
    if (!Number.isFinite(context.expires) || context.expires < Date.now()) return null;
    if (!PLATFORMS.has(context.platform) || typeof context.mediaId !== "string" || context.mediaId.length > 2048) return null;
    if (!["referrer", "country", "device", "trafficType", "visitorHash"].every((key) => typeof context[key] === "string")) return null;
    return context;
  } catch {
    return null;
  }
}

function errorResponse(status, message) {
  return new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}

function redirectResponse(destination) {
  return new Response(null, {
    status: 302,
    headers: {
      Location: destination,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow",
      Vary: "User-Agent",
    },
  });
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}

function trustedMediaOrigin(env) {
  try {
    const origin = new URL(env.MEDIA_ORIGIN);
    const localHttpAllowed = env.PREVIEW_ALLOW_HTTP === "true" && ["localhost", "127.0.0.1", "100.75.180.84"].includes(origin.hostname);
    if ((origin.protocol !== "https:" && !(origin.protocol === "http:" && localHttpAllowed)) || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) return null;
    return origin;
  } catch {
    return null;
  }
}

async function readPreviewCandidates(env) {
  const origin = trustedMediaOrigin(env);
  if (!origin) throw new Error("MediaSpace origin is not configured.");
  const manifestUrl = new URL("/api/social-preview", origin);
  const cacheKey = new Request(`https://social-preview-cache.invalid/${encodeURIComponent(origin.host)}/manifest`);
  const cache = caches.default;
  const cached = await cache.match(cacheKey);
  let manifest;
  if (cached) {
    manifest = await cached.json();
  } else {
    const response = await fetch(manifestUrl, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(2000) });
    if (!response.ok) throw new Error(`Preview manifest returned ${response.status}.`);
    manifest = await response.json();
    const cacheResponse = new Response(JSON.stringify(manifest), {
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=60" },
    });
    await cache.put(cacheKey, cacheResponse);
  }

  if (!Array.isArray(manifest?.items) || manifest.items.length < 1 || manifest.items.length > 32) throw new Error("Preview manifest is invalid.");
  return manifest.items.filter((item) => {
    if (!item || typeof item.id !== "string" || item.id.length > 2048 || typeof item.imagePath !== "string") return false;
    try {
      const imageUrl = new URL(item.imagePath, origin);
      return imageUrl.origin === origin.origin && imageUrl.pathname === "/api/social-preview-image" && imageUrl.searchParams.get("id") === item.id;
    } catch {
      return false;
    }
  }).map((item) => ({ id: item.id, imageUrl: new URL(item.imagePath, origin).toString() }));
}

function randomBytesUrl(length) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return bytesToBase64Url(bytes);
}

async function previewPage(request, env, platform, destination, context, media) {
  const origin = trustedMediaOrigin(env);
  if (!origin) throw new Error("MediaSpace origin is not configured.");
  const targetLabel = PLATFORMS.get(platform).label;
  const galleryUrl = new URL(env.GALLERY_PATH || "/p/minamigessel", origin);
  if (galleryUrl.origin !== origin.origin || !galleryUrl.pathname.startsWith("/p/")) throw new Error("Social gallery URL is invalid.");
  const eventToken = await signEventContext(context, env);
  const nonce = randomBytesUrl(18);
  const script = `
(() => {
  const image = document.getElementById("social-preview");
  const placeholder = document.getElementById("placeholder");
  const status = document.getElementById("countdown-status");
  const continueLink = document.getElementById("continue-link");
  const galleryLink = document.getElementById("gallery-link");
  const token = ${JSON.stringify(eventToken)};
  const destination = ${JSON.stringify(destination)};
  let finished = false;
  let previewReady = false;
  let countdownTimer = null;
  let loadDeadline = null;
  let seconds = 3;
  const send = (type) => {
    try { navigator.sendBeacon("/event", new Blob([JSON.stringify({ type, token })], { type: "application/json" })); } catch {}
  };
  const continueToSocial = (type) => {
    if (finished) return;
    finished = true;
    clearTimeout(loadDeadline);
    clearInterval(countdownTimer);
    send(type);
    window.location.replace(destination);
  };
  const showPreview = () => {
    if (finished || previewReady || image.naturalWidth < 1) return;
    previewReady = true;
    clearTimeout(loadDeadline);
    image.classList.add("loaded");
    placeholder.hidden = true;
    send("preview_view");
    status.textContent = "Continuing to ${escapeHtml(targetLabel)} in 3 seconds…";
    countdownTimer = setInterval(() => {
      seconds -= 1;
      if (seconds <= 0) return continueToSocial("automatic_redirect");
      status.textContent = "Continuing to ${escapeHtml(targetLabel)} in " + seconds + " second" + (seconds === 1 ? "" : "s") + "…";
    }, 1000);
  };
  const previewFailed = () => {
    if (finished || previewReady) return;
    send("preview_error");
    continueToSocial("automatic_redirect");
  };
  loadDeadline = setTimeout(previewFailed, 4000);
  image.addEventListener("load", showPreview, { once: true });
  image.addEventListener("error", previewFailed, { once: true });
  if (image.complete) image.naturalWidth > 0 ? showPreview() : previewFailed();
  continueLink.addEventListener("click", () => {
    if (finished) return;
    finished = true;
    clearTimeout(loadDeadline);
    clearInterval(countdownTimer);
    send("manual_continue");
  });
  galleryLink.addEventListener("click", () => {
    if (finished) return;
    finished = true;
    clearTimeout(loadDeadline);
    clearInterval(countdownTimer);
    send("gallery_click");
  });
})();`;
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Continue to ${escapeHtml(targetLabel)} · hymecymeyseh</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:#f7f7fb;color:#161628;font:16px/1.5 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;display:grid;place-items:center;padding:20px}
.card{width:min(100%,520px);text-align:center}.brand{font-size:.78rem;font-weight:800;letter-spacing:.22em;text-transform:uppercase;color:#5143a8;margin:0 0 18px}.photo{width:100%;max-height:min(58vh,560px);object-fit:contain;border-radius:18px;background:#e8e7f0;box-shadow:0 12px 36px #15112d18;opacity:0;transition:opacity .25s ease}.photo.loaded{opacity:1}.placeholder{min-height:220px;display:grid;place-items:center;border-radius:18px;background:#eeedf5;color:#65627b}.placeholder[hidden]{display:none}.title{margin:20px 0 6px;font-size:clamp(1.3rem,4vw,1.75rem);font-weight:800}.status{min-height:1.5em;margin:0 0 18px;color:#57546b}.actions{display:grid;gap:10px}.button{display:flex;min-height:48px;align-items:center;justify-content:center;border-radius:12px;padding:12px 18px;text-decoration:none;font-weight:750}.primary{background:#5346aa;color:white}.secondary{border:1px solid #cbc8dc;background:white;color:#39354d}.hint{margin:16px 0 0;color:#77738a;font-size:.8rem}
</style>
</head>
<body>
<main class="card"><p class="brand">hymecymeyseh</p><div class="placeholder" id="placeholder">Loading a public photo…</div>
<img class="photo" id="social-preview" src="${escapeHtml(media.imageUrl)}" alt="Public photo from the Minami Gessel profile" fetchpriority="high">
<h1 class="title">Continue to ${escapeHtml(targetLabel)}</h1><p class="status" id="countdown-status" aria-live="polite">Continue whenever you’re ready.</p>
<nav class="actions" aria-label="Choose where to go"><a class="button primary" id="continue-link" href="${escapeHtml(destination)}">Continue to ${escapeHtml(targetLabel)}</a><a class="button secondary" id="gallery-link" href="${escapeHtml(galleryUrl.toString())}">Explore Gallery</a></nav>
<p class="hint">You’re leaving hymecymeyseh.fun for ${escapeHtml(new URL(destination).hostname)}.</p></main>
<script nonce="${nonce}">${script}</script>
</body></html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "X-Robots-Tag": "noindex, nofollow",
      Vary: "User-Agent",
      "Content-Security-Policy": `default-src 'none'; img-src ${origin.origin}; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    },
  });
}

async function handleEvent(request, env) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return errorResponse(403, "Forbidden");
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > 4096) return errorResponse(413, "Request too large");
  let body;
  try {
    const text = await request.text();
    if (text.length > 4096) return errorResponse(413, "Request too large");
    body = JSON.parse(text);
  } catch {
    return errorResponse(400, "Invalid event");
  }
  if (!EVENT_TYPES.has(body?.type)) return errorResponse(400, "Invalid event");
  const context = await verifyEventContext(body.token, env);
  if (!context) return errorResponse(403, "Invalid event token");
  await writeEvent(env, context, body.type);
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/event") {
      if (request.method !== "POST") return errorResponse(405, "Method not allowed");
      return handleEvent(request, env);
    }
    if (request.method !== "GET" && request.method !== "HEAD") return errorResponse(405, "Method not allowed");
    const match = /^\/go\/([a-z0-9]+)\/?$/.exec(url.pathname);
    if (!match || !PLATFORMS.has(match[1])) return errorResponse(404, "Redirect not found");

    const platform = match[1];
    const destination = getDestination(platform);
    if (!destination) return errorResponse(404, "Redirect not found");
    if (request.method === "HEAD") return redirectResponse(destination);

    const context = await requestContext(request, platform, "", env);
    if (context.trafficType !== "human") {
      await writeEvent(env, context, "crawler_bypass");
      return redirectResponse(destination);
    }

    let candidates;
    try {
      candidates = await readPreviewCandidates(env);
    } catch (error) {
      await writeEvent(env, context, "preview_error");
      await writeEvent(env, context, "automatic_redirect");
      console.error(JSON.stringify({ event: "social_preview_unavailable", platform, error: error instanceof Error ? error.message : "unknown" }));
      return redirectResponse(destination);
    }
    if (!candidates.length) {
      await writeEvent(env, context, "preview_error");
      await writeEvent(env, context, "automatic_redirect");
      return redirectResponse(destination);
    }

    const media = candidates[Math.floor(Math.random() * candidates.length)];
    context.mediaId = media.id;
    try {
      return await previewPage(request, env, platform, destination, context, media);
    } catch (error) {
      await writeEvent(env, context, "preview_error");
      await writeEvent(env, context, "automatic_redirect");
      console.error(JSON.stringify({ event: "social_preview_render_failed", platform, error: error instanceof Error ? error.message : "unknown" }));
      return redirectResponse(destination);
    }
  },
};
