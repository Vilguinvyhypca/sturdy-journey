import type { MetadataRoute } from "next";
import { listMuxMedia, usesDatabase } from "@/lib/database";
import { readMedia } from "@/lib/db";
import { readProfiles } from "@/lib/profiles";
import { usesLocalStorage } from "@/lib/local-storage";
import { getSiteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();
  const home = { url: new URL("/", siteUrl).toString(), changeFrequency: "daily" as const, priority: 1 };

  if (usesDatabase) {
    const videos = await listMuxMedia().catch(() => []);
    return [home, ...videos.map((video) => ({
      url: new URL(`/videos/${encodeURIComponent(video.id)}`, siteUrl).toString(),
      changeFrequency: "monthly" as const,
      priority: 0.8,
    }))];
  }

  if (!usesLocalStorage) return [home];

  const [profiles, media] = await Promise.all([readProfiles(), readMedia()]);
  return [
    home,
    { url: new URL("/profiles", siteUrl).toString(), changeFrequency: "weekly" as const, priority: 0.7 },
    ...profiles.map((profile) => ({
      url: new URL(`/p/${encodeURIComponent(profile.slug)}`, siteUrl).toString(),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
    ...media.filter((item) => item.visibility === "public").map((item) => ({
      url: new URL(`/${item.type === "photo" ? "photos" : "videos"}/${encodeURIComponent(item.id)}`, siteUrl).toString(),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ];
}
