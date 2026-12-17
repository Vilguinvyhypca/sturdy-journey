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
  ['instagram', 'https://www.instagram.com/itskanae_kase'],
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

function errorResponse(status, message) {
  return new Response(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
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

export default {
  async fetch(request, env) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return errorResponse(405, 'Method not allowed');
    const url = new URL(request.url);
    const match = /^\/go\/([a-z]+)\/?$/.exec(url.pathname);
    if (!match || !PLATFORMS.has(match[1])) return errorResponse(404, 'Redirect not found');

    const destination = getDestination(match[1]);
    if (!destination) return errorResponse(404, 'Redirect not found');
    if (request.method === 'GET') await recordClick(request, match[1], env);
    return redirectResponse(destination);
  },
};
