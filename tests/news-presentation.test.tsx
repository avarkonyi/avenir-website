import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { ImageConfigContext } from "next/dist/shared/lib/image-config-context.shared-runtime";
import { imageConfigDefault } from "next/dist/shared/lib/image-config";
import { News } from "../components/News";
import { hu } from "../lib/i18n/hu";
import { SEO_DATA } from "../lib/seo-data";
import nextConfig from "../next.config";

const implementation = import("../lib/news-presentation").catch(() => null);
const slug = "megujult-az-avenir-weboldala-es-arculata";
const original = "https://cxjb0dhuxuehxkhw.public.blob.vercel-storage.com/news/7323ef3e-84e3-4f0c-914b-5a9a25e98f00.jpg";
const optimized = "/news/avenir-website-launch.webp";

test("launch article HU/EN SEO titles shorten only the company suffix", async () => {
  const api = await implementation;
  assert.ok(api, "news presentation helper exists");
  for (const [locale, title] of [
    ["hu", "Megújult az Avenir weboldala és arculata"],
    ["en", "Avenir Launches Renewed Website and Brand Identity"],
  ]) {
    const result = api.getNewsSeoTitle(locale, slug, title);
    assert.equal(result, `${title} | Avenir`);
    assert.ok(result.length <= 60);
  }
});

test("other article slugs and DE titles retain the existing SEO title pattern", async () => {
  const api = await implementation;
  assert.ok(api);
  for (const [locale, articleSlug] of [["hu", "another-article"], ["en", "another-article"], ["de", slug]]) {
    assert.equal(api.getNewsSeoTitle(locale, articleSlug, "CMS title"), `CMS title - ${SEO_DATA.legalNameShort}`);
  }
});

test("news image mapping replaces only the exact approved original image", async () => {
  const api = await implementation;
  assert.ok(api);
  assert.equal(api.getNewsImageSrc(original), optimized);
  assert.equal(api.getNewsImageSrc(` ${original} `), optimized);
  const replacement = original.replace("7323ef3e-84e3-4f0c-914b-5a9a25e98f00", "future-cms-image");
  assert.equal(api.getNewsImageSrc(replacement), replacement);
  assert.equal(api.getNewsImageSrc("/uploads/another.webp"), "/uploads/another.webp");
  assert.equal(api.getNewsImageQuality(original, 90), 75);
  assert.equal(api.getNewsImageQuality(replacement, 90), 90);
});

test("news image mapping preserves the existing image URL safety boundary", async () => {
  const api = await implementation;
  assert.ok(api);
  for (const value of [null, undefined, "", "//untrusted.example/image.jpg", "javascript:alert(1)", "https://untrusted.example/image.jpg"]) {
    assert.equal(api.getNewsImageSrc(value), null);
  }
});

test("homepage news card renders the compressed image at an allowed quality", () => {
  const html = renderToStaticMarkup(<ImageConfigContext.Provider value={{ ...imageConfigDefault, ...nextConfig.images }}><News
    t={hu}
    locale="hu"
    articles={[{ id: 1, title: "Unchanged CMS title", lead: "Unchanged CMS lead", date: "2026-05-01", imageUrl: original, href: `/hu/hirek/${slug}` }]}
  /></ImageConfigContext.Provider>);
  assert.ok(html.includes(encodeURIComponent(optimized)), "card uses the local optimized asset");
  assert.match(html, /q=75/);
  assert.ok(html.includes("Unchanged CMS title"));
  assert.ok(html.includes("Unchanged CMS lead"));
});

test("launch cover is WebP, retina-sized and below its file-size budget", async () => {
  const file = `public${optimized}`;
  assert.ok(existsSync(file), "optimized launch cover exists");
  assert.ok(statSync(file).size < 300_000, "launch cover is below 300 kB");
  const metadata = await sharp(file).metadata();
  assert.equal(metadata.format, "webp");
  assert.ok(metadata.width && metadata.width <= 1720);
  assert.ok(metadata.width && metadata.width >= 1200);
});

test("article metadata uses the presentation helper without replacing body or H1", () => {
  const source = readFileSync("app/[locale]/hirek/[slug]/page.tsx", "utf8");
  assert.match(source, /getNewsSeoTitle\(locale, article\.slug, article\.title\)/);
  assert.match(source, /<h1[\s\S]*?>\s*\{article\.title\}\s*<\/h1>/);
  assert.ok(source.includes("<RichText text={article.body} />"));
  assert.ok(source.includes("headline: article.title"));
  assert.ok(source.includes("getNewsImageSrc(article.imageUrl)"));
});
