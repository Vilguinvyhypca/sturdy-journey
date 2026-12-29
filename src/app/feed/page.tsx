import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getProfileBySlug } from "@/lib/profiles";
import { usesDatabase } from "@/lib/database";
import { usesLocalStorage } from "@/lib/local-storage";
import { VideoFeed } from "@/components/VideoFeed";

export const metadata: Metadata = {
  title: "Video feed | Hymecymeyseh",
  description: "Watch videos from the Hymecymeyseh public library in a full-screen vertical feed.",
  robots: { index: false, follow: true },
};

export default async function FeedPage({ searchParams }: { searchParams: Promise<{ profile?: string | string[] }> }) {
  const { profile: slug } = await searchParams;
  if (slug === undefined) return <VideoFeed />;
  if (typeof slug !== "string" || usesDatabase || !usesLocalStorage) notFound();
  const profile = await getProfileBySlug(slug);
  if (!profile) notFound();
  return <VideoFeed key={profile.id} profileId={profile.id} profileSlug={profile.slug} galleryHref={`/p/${profile.slug}`} />;
}
