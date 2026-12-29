import type { Metadata } from "next";
import { MediaFeed } from "@/components/MediaFeed";
import { getInitialPublicMedia } from "@/lib/public-media";

export const metadata: Metadata = {
  title: "Videos | Hymecymeyseh",
  description: "Browse public videos on Hymecymeyseh.",
  alternates: { canonical: "/videos" },
};

export default async function VideosPage() {
  const page = await getInitialPublicMedia("video");
  return <MediaFeed initialPage={page} mediaType="video" />;
}
