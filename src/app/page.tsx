import { MediaFeed } from "@/components/MediaFeed";
import { RecommendedProfile } from "@/components/RecommendedProfile";
import { usesDatabase } from "@/lib/database";
import { usesLocalStorage } from "@/lib/local-storage";
import { readMedia } from "@/lib/db";
import { getInitialPublicMedia } from "@/lib/public-media";
import { getPublicProfileAvatarUrl, getRandomProfile } from "@/lib/profile-recommendations";
import { defaultProfileId } from "@/lib/profile-types";

export const dynamic = "force-dynamic";

export default async function Home() {
  const media = !usesDatabase && usesLocalStorage ? await readMedia() : undefined;
  const page = await getInitialPublicMedia(undefined, defaultProfileId, media);
  const recommendedProfile = !usesDatabase && usesLocalStorage ? await getRandomProfile() : null;
  const profileAvatar = recommendedProfile && media ? getPublicProfileAvatarUrl(recommendedProfile, media) : undefined;
  return <>
    <MediaFeed initialPage={page} />
    {recommendedProfile && <RecommendedProfile profile={recommendedProfile} avatarUrl={profileAvatar} />}
  </>;
}
