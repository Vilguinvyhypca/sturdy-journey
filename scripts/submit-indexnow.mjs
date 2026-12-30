import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

const siteUrl = new URL(process.env.INDEXNOW_SITE_URL || "https://hymecymeyseh.fun");
const sitemapUrl = new URL("/sitemap.xml", siteUrl);
const publicDirectory = join(process.cwd(), "public");
const keyFileName = (await readdir(publicDirectory)).find((name) => /^[a-f0-9]{32}\.txt$/.test(name));
if (!keyFileName) throw new Error("IndexNow key file is missing from public/.");

const key = (await readFile(join(publicDirectory, keyFileName), "utf8")).trim();
if (key !== keyFileName.slice(0, -4)) throw new Error("IndexNow key does not match its public filename.");

const sitemapResponse = await fetch(sitemapUrl);
if (!sitemapResponse.ok) throw new Error(`Could not fetch sitemap: HTTP ${sitemapResponse.status}.`);
const sitemapXml = await sitemapResponse.text();
const urls = [...sitemapXml.matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => match[1]
  .replaceAll("&amp;", "&")
  .replaceAll("&lt;", "<")
  .replaceAll("&gt;", ">")
  .replaceAll("&quot;", '"')
  .replaceAll("&apos;", "'"));
const urlList = [...new Set(urls)].filter((value) => {
  try {
    return new URL(value).origin === siteUrl.origin;
  } catch {
    return false;
  }
});
if (!urlList.length) throw new Error("The sitemap did not contain any same-origin URLs.");

for (let offset = 0; offset < urlList.length; offset += 10_000) {
  const batch = urlList.slice(offset, offset + 10_000);
  const response = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({
      host: siteUrl.host,
      key,
      keyLocation: new URL(`/${keyFileName}`, siteUrl).toString(),
      urlList: batch,
    }),
  });
  if (!response.ok) throw new Error(`IndexNow rejected batch at offset ${offset}: HTTP ${response.status}.`);
  console.log(`IndexNow accepted ${batch.length} URLs (HTTP ${response.status}).`);
}
