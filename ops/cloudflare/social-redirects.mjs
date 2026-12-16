const PLATFORMS = new Map([
  ['instagram', new Set(['instagram.com', 'www.instagram.com'])],
  ['github', new Set(['github.com', 'www.github.com'])],
  ['dailymotion', new Set(['dailymotion.com', 'www.dailymotion.com'])],
  ['livejournal', new Set(['minamigessel.livejournal.com', 'livejournal.com', 'www.livejournal.com', 'livejournal.ru', 'www.livejournal.ru'])],
  ['dribbble', new Set(['dribbble.com', 'www.dribbble.com'])],
  ['soundcloud', new Set(['soundcloud.com', 'www.soundcloud.com'])],
  ['steam', new Set(['steamcommunity.com', 'www.steamcommunity.com'])],
]);

const DESTINATIONS = new Map([
  ['instagram', 'https://www.instagram.com/itskanaekase'],
  ['github', 'https://github.com/minamigessel'],
  ['dailymotion', 'https://www.dailymotion.com/minamigessel'],
  ['livejournal', 'https://minamigessel.livejournal.com'],
  ['dribbble', 'https://dribbble.com/minamigessel'],
  ['soundcloud', 'https://soundcloud.com/minamigessel'],
  ['steam', 'https://steamcommunity.com/profiles/76561198590080758/'],
]);

const PREVIEW_AGENT = /facebookexternalhit|twitterbot|slackbot|discordbot|whatsapp|telegrambot|linkedinbot|pinterest|embedly|iframely|skypeuripreview|applebot/i;
const CRAWLER_AGENT = /bot|crawler|spider|slurp|preview|monitor|headless|inspectiontool/i;
const encoder = new TextEncoder();

function classifyDevice(userAgent) {
  if (!userAgent) return 'unknown';
  if (/ipad|tablet|kindle|silk/i.test(userAgent)) return 'tablet';
  if (/mobile|iphone|ipod|android/i.test(userAgent)) return 'mobile';
  return 'desktop';
}

function classifyTraffic(userAgent) {
  if (PREVIEW_AGENT.test(userAgent)) return 'preview';
  if (CRAWLER_AGENT.test(userAgent)) return 'crawler';
  return 'human';
}

function referrerDomain(request) {
  const value = request.headers.get('referer');
  if (!value) return 'direct';
  try {
    return new URL(value).hostname.toLowerCase().slice(0, 253) || 'unknown';
  } catch {
    return 'unknown';
  }
}

function countryCode(request) {
  const value = request.headers.get('cf-ipcountry')?.toUpperCase();
  return value && /^[A-Z]{2}$/.test(value) ? value : 'unknown';
}

function base64UrlToBytes(value) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function decodeJwtPart(value) {
  return JSON.parse(new TextDecoder().decode(base64UrlToBytes(value)));
}

async function verifyAccess(request, env) {
  const teamDomain = env.CF_ACCESS_TEAM_DOMAIN?.replace(/\/$/, '');
  const audience = env.CF_ACCESS_AUD;
  const allowedEmail = env.ADMIN_EMAIL?.toLowerCase();
  if (!teamDomain || !audience || !allowedEmail) return false;

  let issuer;
  try {
    issuer = new URL(teamDomain);
  } catch {
    return false;
  }
  if (issuer.protocol !== 'https:' || !/^[a-z0-9-]+\.cloudflareaccess\.com$/i.test(issuer.hostname)) return false;

  const token = request.headers.get('cf-access-jwt-assertion');
  if (!token) return false;
  const [encodedHeader, encodedPayload, encodedSignature, extra] = token.split('.');
  if (!encodedHeader || !encodedPayload || !encodedSignature || extra !== undefined) return false;

  let header;
  let claims;
  try {
    header = decodeJwtPart(encodedHeader);
    claims = decodeJwtPart(encodedPayload);
  } catch {
    return false;
  }
  if (header.alg !== 'RS256' || !header.kid) return false;
  if (claims.iss !== teamDomain) return false;
  if (!(Array.isArray(claims.aud) ? claims.aud : [claims.aud]).includes(audience)) return false;
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(claims.exp) || claims.exp <= now) return false;
  if (Number.isFinite(claims.nbf) && claims.nbf > now) return false;
  if (claims.email?.toLowerCase() !== allowedEmail) return false;

  let keySet;
  try {
    const response = await fetch(`${teamDomain}/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(3000) });
    if (!response.ok) return false;
    keySet = await response.json();
  } catch {
    return false;
  }
  const jwk = keySet.keys?.find((candidate) => candidate.kid === header.kid && candidate.kty === 'RSA');
  if (!jwk) return false;

  try {
    const publicKey = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const valid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      publicKey,
      base64UrlToBytes(encodedSignature),
      encoder.encode(`${encodedHeader}.${encodedPayload}`),
    );
    return valid;
  } catch {
    return false;
  }
}

async function dailyVisitorHash(request, env) {
  if (!env.REPEAT_HASH_SECRET) return null;
  const ip = request.headers.get('cf-connecting-ip');
  if (!ip) return null;
  const day = new Date().toISOString().slice(0, 10);
  const userAgent = request.headers.get('user-agent')?.slice(0, 512) ?? '';
  const key = await crypto.subtle.importKey('raw', encoder.encode(env.REPEAT_HASH_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(`${day}\n${ip}\n${userAgent}`)));
  return Array.from(digest.slice(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function getDestination(platform) {
  const raw = DESTINATIONS.get(platform);
  const allowedHosts = PLATFORMS.get(platform);
  if (!raw || !allowedHosts) return null;
  try {
    const target = new URL(raw);
    if (target.protocol !== 'https:' || !allowedHosts.has(target.hostname.toLowerCase()) || target.username || target.password) return null;
    return target.toString();
  } catch {
    return null;
  }
}

function redirectResponse(destination) {
  return new Response(null, {
    status: 302,
    headers: {
      Location: destination,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}

async function recordClick(request, platform, env) {
  if (!env.REDIRECT_ANALYTICS || !env.REPEAT_HASH_SECRET) return;
  const userAgent = request.headers.get('user-agent') ?? '';
  try {
    const visitorHash = await dailyVisitorHash(request, env);
    env.REDIRECT_ANALYTICS.writeDataPoint({
      blobs: [
        platform,
        referrerDomain(request),
        countryCode(request),
        classifyDevice(userAgent),
        classifyTraffic(userAgent),
        visitorHash ?? '',
      ],
      doubles: [1],
      indexes: [platform],
    });
  } catch {
    console.error(JSON.stringify({ event: 'redirect_analytics_write_failed', platform }));
  }
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

async function analyticsRows(env) {
  const accountId = env.CLOUDFLARE_ACCOUNT_ID;
  const token = env.ANALYTICS_API_TOKEN;
  const dataset = env.ANALYTICS_DATASET ?? 'social_redirects';
  if (!accountId || !token || !/^[a-zA-Z0-9_]+$/.test(dataset)) throw new Error('Analytics query is not configured');
  const sql = `SELECT toStartOfInterval(timestamp, INTERVAL '1' DAY) AS day, blob1 AS platform, blob2 AS referrer, blob3 AS country, blob4 AS device, blob5 AS traffic_type, sum(_sample_interval) AS clicks, count(DISTINCT blob6) AS daily_visitors FROM ${dataset} WHERE timestamp >= NOW() - INTERVAL '7' DAY GROUP BY day, platform, referrer, country, device, traffic_type ORDER BY day DESC, clicks DESC LIMIT 100 FORMAT JSON`;
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/analytics_engine/sql`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'text/plain; charset=utf-8' },
    body: sql,
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`Analytics query returned ${response.status}`);
  const result = await response.json();
  if (!Array.isArray(result.data)) throw new Error('Analytics response is invalid');
  return result.data;
}

function dashboard(rows) {
  const body = rows.map((row) => {
    const clicks = Number(row.clicks) || 0;
    const visitors = Number(row.daily_visitors) || 0;
    const repeats = Math.max(0, clicks - visitors);
    return `<tr><td>${escapeHtml(row.day)}</td><td>${escapeHtml(row.platform)}</td><td>${escapeHtml(row.referrer)}</td><td>${escapeHtml(row.country)}</td><td>${escapeHtml(row.device)}</td><td>${escapeHtml(row.traffic_type)}</td><td>${clicks}</td><td>${visitors}</td><td>${repeats}</td></tr>`;
  }).join('');
  const content = body || '<tr><td colspan="9">No redirect activity recorded for the last seven days.</td></tr>';
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Social redirect analytics</title><style>body{font:16px system-ui,sans-serif;margin:2rem;color:#17202a}h1{font-size:1.5rem}p{color:#4b5563}div{overflow:auto}table{border-collapse:collapse;width:100%;min-width:900px}th,td{text-align:left;border-bottom:1px solid #ddd;padding:.65rem}th{position:sticky;top:0;background:#f4f5f7}</style><h1>Social redirect analytics</h1><p>Daily repeat counts are estimates based on a rotating pseudonymous identifier. Raw IP addresses and full user-agent strings are not stored. Crawlers and link previews are listed separately.</p><div><table><thead><tr><th>Day (UTC)</th><th>Platform</th><th>Referrer domain</th><th>Country</th><th>Device</th><th>Traffic type</th><th>Clicks</th><th>Unique per day</th><th>Repeat estimate</th></tr></thead><tbody>${content}</tbody></table></div></html>`, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'" },
  });
}

function errorResponse(status, message) {
  return new Response(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/admin' || url.pathname.startsWith('/admin/')) {
      if (request.method !== 'GET' && request.method !== 'HEAD') return errorResponse(405, 'Method not allowed');
      if (!await verifyAccess(request, env)) return errorResponse(403, 'Forbidden');
      try {
        const response = dashboard(await analyticsRows(env));
        if (request.method === 'HEAD') return new Response(null, { status: response.status, headers: response.headers });
        return response;
      } catch (error) {
        console.error(JSON.stringify({ event: 'redirect_analytics_query_failed', error: error instanceof Error ? error.message : 'unknown' }));
        return errorResponse(503, 'Analytics are temporarily unavailable.');
      }
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') return errorResponse(405, 'Method not allowed');
    const match = /^\/go\/([a-z]+)\/?$/.exec(url.pathname);
    if (!match || !PLATFORMS.has(match[1])) return errorResponse(404, 'Redirect not found');

    const destination = getDestination(match[1]);
    if (!destination) return errorResponse(404, 'Redirect not found');

    if (request.method === 'GET') await recordClick(request, match[1], env);
    return redirectResponse(destination);
  },
};
