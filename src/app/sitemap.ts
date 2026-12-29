import type { MetadataRoute } from "next";
import { listDatabaseMedia, usesDatabase } from "@/lib/database";
import { readMedia } from "@/lib/db";
import { usesLocalStorage } from "@/lib/local-storage";
import { mediaSharePath } from "@/lib/media-share";
import { mediaProfileId } from "@/lib/profile-types";
import { readProfiles } from "@/lib/profiles";
import { getSiteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();
  const pages: MetadataRoute.Sitemap = ["/", "/photos", "/videos"].map((path) => ({
    url: new URL(path, siteUrl).toString(),
    changeFrequency: path === "/" ? "daily" : "weekly",
    priority: path === "/" ? 1 : 0.8,
  }));

  if (usesDatabase) {
    const media = await listDatabaseMedia().catch(() => []);
    return [
      ...pages,
      ...media.filter((item) => item.visibility === "public").map((item) => ({
        url: new URL(mediaSharePath(item, null), siteUrl).toString(),
        changeFrequency: "monthly" as const,
        priority: 0.7,
      })),
    ];
  }

  if (!usesLocalStorage) return pages;

  const [profiles, media] = await Promise.all([
    readProfiles().catch(() => []),
    readMedia().catch(() => []),
  ]);
  const profilesById = new Map(profiles.map((profile) => [profile.id, profile]));
  const publicMedia = media.filter((item) => (item.visibility ?? "public") === "public");

  return [
    ...pages,
    { url: new URL("/profiles", siteUrl).toString(), changeFrequency: "weekly", priority: 0.8 },
    ...profiles.map((profile) => ({
      url: new URL(`/p/${encodeURIComponent(profile.slug)}`, siteUrl).toString(),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
    ...publicMedia.map((item) => ({
      url: new URL(mediaSharePath(item, profilesById.get(mediaProfileId(item)) ?? null), siteUrl).toString(),
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
  ];
}
