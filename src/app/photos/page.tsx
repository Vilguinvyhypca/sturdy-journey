import type { Metadata } from "next";
import { MediaFeed } from "@/components/MediaFeed";
import { getInitialPublicMedia } from "@/lib/public-media";

export const metadata: Metadata = {
  title: "Photos | Hymecymeyseh",
  description: "Browse public photos on Hymecymeyseh.",
  alternates: { canonical: "/photos" },
};

export default async function PhotosPage() {
  const page = await getInitialPublicMedia("photo");
  return <MediaFeed initialPage={page} mediaType="photo" />;
}
