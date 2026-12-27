import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../ops/cloudflare/social-redirects.mjs';

const destinations = {
  facebook: 'https://www.facebook.com/kanaekasekanaekase/',
  flickr: 'https://www.flickr.com/photos/205223834@N06/',
  bluesky: 'https://bsky.app/profile/minamigessel.bsky.social',
  x: 'https://x.com/minamigessel',
  tiktok: 'https://www.tiktok.com/@minamigessell/',
  mix: 'https://mix.com/minamigessel',
  github: 'https://github.com/minamigess3l',
  dailymotion: 'https://www.dailymotion.com/user/minamigessel01',
  livejournal: 'https://minamigessel.livejournal.com/',
  dribbble: 'https://dribbble.com/minamigessel',
  soundcloud: 'https://soundcloud.com/minamigessel',
  steam: 'https://steamcommunity.com/profiles/76561198590080758/',
  pinterest: 'https://www.pinterest.com/minamigessel0812/_profile/',
  '9gag': 'https://9gag.com/u/minamigessel',
  giphy: 'https://giphy.com/channel/minamigessel',
};

for (const [platform, destination] of Object.entries(destinations)) {
  test(`/go/${platform} redirects to its configured social profile`, async () => {
    const response = await worker.fetch(new Request(`https://go.hymecymeyseh.fun/go/${platform}`, { method: 'HEAD' }), {});
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), destination);
  });
}

