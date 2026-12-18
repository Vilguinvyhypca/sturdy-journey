export type SocialRedirectAnalyticsRow = {
  day: string;
  platform: string;
  event_type: string;
  media_id: string;
  referrer: string;
  country: string;
  device: string;
  traffic_type: string;
  event_count: number | string;
  daily_visitors: number | string;
};

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID ?? "9afebf2e437a76d70fa9a90d9ca6a9d1";
const dataset = "social_redirects";

export async function readSocialRedirectAnalytics(): Promise<SocialRedirectAnalyticsRow[]> {
  const token = process.env.CLOUDFLARE_ANALYTICS_API_TOKEN;
  if (!token) throw new Error("Cloudflare analytics are not configured.");

  const query = `SELECT toStartOfInterval(timestamp, INTERVAL '1' DAY) AS day, blob1 AS platform, blob7 AS event_type, blob8 AS media_id, blob2 AS referrer, blob3 AS country, blob4 AS device, blob5 AS traffic_type, sum(_sample_interval) AS event_count, count(DISTINCT blob6) AS daily_visitors FROM ${dataset} WHERE timestamp >= NOW() - INTERVAL '7' DAY GROUP BY day, platform, event_type, media_id, referrer, country, device, traffic_type ORDER BY day DESC, event_count DESC LIMIT 200 FORMAT JSON`;
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/analytics_engine/sql`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "text/plain; charset=utf-8",
    },
    body: query,
    cache: "no-store",
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) throw new Error(`Cloudflare analytics returned ${response.status}.`);

  const result: unknown = await response.json();
  if (!result || typeof result !== "object" || !Array.isArray((result as { data?: unknown }).data)) {
    throw new Error("Cloudflare analytics returned an invalid response.");
  }
  return (result as { data: SocialRedirectAnalyticsRow[] }).data;
}
