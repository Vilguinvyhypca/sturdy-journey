import type { Metadata } from "next";
import { MediaFeed } from "@/components/MediaFeed";
import { RecommendedProfile } from "@/components/RecommendedProfile";
import { usesDatabase } from "@/lib/database";
import { usesLocalStorage } from "@/lib/local-storage";
import { readMedia } from "@/lib/db";
import { getInitialPublicMedia } from "@/lib/public-media";
import { getPublicProfileAvatarUrl, getRandomProfile } from "@/lib/profile-recommendations";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default async function Home() {
  const page = await getInitialPublicMedia();
  const recommendedProfile = !usesDatabase && usesLocalStorage ? await getRandomProfile() : null;
  const profileAvatar = recommendedProfile ? getPublicProfileAvatarUrl(recommendedProfile, await readMedia()) : undefined;
  return <>
    <MediaFeed initialPage={page} />
    {recommendedProfile && <RecommendedProfile profile={recommendedProfile} avatarUrl={profileAvatar} />}
  </>;
}
