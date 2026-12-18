import type { Metadata } from "next";
import Link from "next/link";
import { getServerSession } from "next-auth";
import { authOptions, isAdmin } from "@/lib/auth";
import { readSocialRedirectAnalytics } from "@/lib/social-redirect-analytics";
import { AdminModeBanner } from "@/components/AdminModeBanner";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Social redirect analytics | MediaSpace", robots: { index: false, follow: false } };

export default async function SocialRedirectAnalyticsPage() {
  const session = await getServerSession(authOptions);
  if (!isAdmin(session?.user as { isAdmin?: boolean } | undefined)) {
    return <main className="mx-auto max-w-3xl px-5 py-10"><h1 className="text-2xl font-black">Administrator access required</h1><Link className="mt-4 inline-block font-bold text-indigo-700" href="/admin">Go to sign in</Link></main>;
  }

  let rows: Awaited<ReturnType<typeof readSocialRedirectAnalytics>> = [];
  let unavailable = false;
  try {
    rows = await readSocialRedirectAnalytics();
  } catch {
    unavailable = true;
  }

  return <main className="mx-auto min-h-screen max-w-6xl px-5 py-8 sm:px-8">
    <AdminModeBanner mode="manage" context="social redirect analytics" href="/admin" action="Admin dashboard" />
    <Link href="/admin" className="font-bold text-indigo-700">← Admin dashboard</Link>
    <header className="my-6"><p className="text-xs font-bold uppercase tracking-[0.2em] text-indigo-600">MediaSpace</p><h1 className="mt-2 text-3xl font-black text-slate-950">Social redirect analytics</h1><p className="mt-2 text-sm text-slate-600">Preview views and outbound actions from the last seven days, grouped by UTC day, platform, photo, referrer domain, country, device, and traffic type.</p></header>
    <p className="mb-5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">Events distinguish a displayed photo preview, manual Continue, automatic redirect, Explore Gallery, preview failures, and crawler bypasses. Repeat estimates use a daily rotating pseudonymous identifier. Raw IP addresses, full user-agent strings, referrer paths, and query strings are not stored. A redirect event records an outbound attempt, not arrival at the social site.</p>
    {unavailable ? <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-950"><h2 className="font-bold">Analytics are not available yet</h2><p className="mt-2 text-sm">Cloudflare analytics credentials may not be configured, or no event data has been written yet. Try again after setup.</p></section> : <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white"><table className="w-full min-w-[1250px] border-collapse text-left text-sm"><thead className="bg-slate-50 text-slate-600"><tr>{["Day (UTC)", "Platform", "Event", "Photo ID", "Referrer domain", "Country", "Device", "Traffic", "Events", "Unique per day", "Repeat estimate"].map((heading) => <th key={heading} className="border-b border-slate-200 px-4 py-3 font-semibold">{heading}</th>)}</tr></thead><tbody>{rows.length ? rows.map((row, index) => {
      const eventCount = Number(row.event_count) || 0;
      const visitors = Number(row.daily_visitors) || 0;
      return <tr key={`${row.day}-${row.platform}-${row.event_type}-${row.media_id}-${row.referrer}-${row.country}-${row.device}-${row.traffic_type}-${index}`} className="text-slate-700"><td className="border-b border-slate-100 px-4 py-3">{String(row.day).slice(0, 10)}</td><td className="border-b border-slate-100 px-4 py-3 font-semibold">{row.platform}</td><td className="border-b border-slate-100 px-4 py-3">{row.event_type || "legacy_click"}</td><td className="border-b border-slate-100 px-4 py-3 font-mono text-xs">{row.media_id || "—"}</td><td className="border-b border-slate-100 px-4 py-3">{row.referrer}</td><td className="border-b border-slate-100 px-4 py-3">{row.country}</td><td className="border-b border-slate-100 px-4 py-3">{row.device}</td><td className="border-b border-slate-100 px-4 py-3">{row.traffic_type}</td><td className="border-b border-slate-100 px-4 py-3">{eventCount.toLocaleString()}</td><td className="border-b border-slate-100 px-4 py-3">{visitors.toLocaleString()}</td><td className="border-b border-slate-100 px-4 py-3">{Math.max(0, eventCount - visitors).toLocaleString()}</td></tr>;
    }) : <tr><td colSpan={11} className="px-4 py-8 text-center text-slate-500">No social redirect events recorded for the last seven days.</td></tr>}</tbody></table></div>}
  </main>;
}
