import "./setup-next-test-runtime";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test, { type TestContext } from "node:test";

const require = createRequire(import.meta.url);
const { IncrementalCache } = require("next/dist/server/lib/incremental-cache") as typeof import("next/dist/server/lib/incremental-cache");

function isolate(t: TestContext) {
  const runtime = globalThis as typeof globalThis & { __incrementalCache?: InstanceType<typeof IncrementalCache> };
  const previous = runtime.__incrementalCache;
  const { tagsManifest } = require("next/dist/server/lib/incremental-cache/tags-manifest.external");
  const previousTags = new Map(tagsManifest);
  tagsManifest.clear();
  const env = process.env;
  process.env = { ...env, DATABASE_URL: "postgresql://user:private-password@staging.invalid/db", VERCEL_GIT_COMMIT_SHA: "cache-test" };
  t.after(() => {
    runtime.__incrementalCache = previous; process.env = env;
    tagsManifest.clear();
    for (const [key, value] of previousTags) tagsManifest.set(key, value);
  });
  const preview = {
    previewModeId: "test-preview",
    previewModeSigningKey: "test-signing-key",
    previewModeEncryptionKey: "test-encryption-key",
  };
  const incrementalCache = new IncrementalCache({
    dev: false, requestHeaders: {}, flushToDisk: false,
    fs: require("next/dist/server/lib/node-fs-methods").nodeFs,
    serverDistDir: ".next/server",
    maxMemoryCacheSize: 2_000_000,
    previewProps: preview,
    prerenderManifest: { version: 4, routes: {}, dynamicRoutes: {}, notFoundRoutes: [], preview },
  });
  runtime.__incrementalCache = incrementalCache;
  return incrementalCache;
}

const implementation = import("../lib/db/public-cache").catch(() => null);

test("public data cache reuses Next's persistent cache across separate calls", async (t) => {
  isolate(t);
  const cacheApi = await implementation;
  assert.ok(cacheApi, "shared public data cache implementation exists");
  let reads = 0;
  const query = cacheApi.cachePublicQuery("test-repeat", async (locale: string) => ({ locale, reads: ++reads }));
  assert.deepEqual(await query("hu"), { locale: "hu", reads: 1 });
  assert.deepEqual(await query("hu"), { locale: "hu", reads: 1 });
  assert.equal(reads, 1);
  assert.deepEqual(await query("en"), { locale: "en", reads: 2 });
});

test("the same query identity shares its entry across differently compiled loaders", async (t) => {
  const backend = isolate(t);
  const keys: string[] = [];
  const originalKey = backend.generateSimpleCacheKey.bind(backend);
  t.mock.method(backend, "generateSimpleCacheKey", async (key: string) => { keys.push(key); return originalKey(key); });
  const cacheApi = await implementation;
  assert.ok(cacheApi);
  let reads = 0;
  const sitemapBundleLoader = async () => ({ reads: ++reads });
  const pageBundleLoader = async () => { return { reads: ++reads }; };
  assert.notEqual(sitemapBundleLoader.toString(), pageBundleLoader.toString());
  const sitemapQuery = cacheApi.cachePublicQuery("test-shared-bundle", sitemapBundleLoader);
  const pageQuery = cacheApi.cachePublicQuery("test-shared-bundle", pageBundleLoader);
  assert.deepEqual(await sitemapQuery(), { reads: 1 });
  assert.deepEqual(await pageQuery(), { reads: 1 });
  assert.equal(reads, 1);
  assert.equal(keys[0], keys[1]);
  // Next also keys on the callback source, so it must not contain compiler aliases.
  assert.match(keys[0], /^function \(\) \{ \[native code\] \}/);
});

test("public cache separates staging, production, releases and query identities without credentials", async (t) => {
  const backend = isolate(t);
  const keys: string[] = [];
  const originalKey = backend.generateSimpleCacheKey.bind(backend);
  t.mock.method(backend, "generateSimpleCacheKey", async (key: string) => { keys.push(key); return originalKey(key); });
  const cacheApi = await implementation;
  assert.ok(cacheApi);
  let reads = 0;
  const load = async () => ++reads;
  const staging = cacheApi.cachePublicQuery("test-scope", load);
  assert.equal(await staging(), 1);
  process.env.DATABASE_URL = "postgresql://user:another-secret@production.invalid/db";
  assert.equal(await cacheApi.cachePublicQuery("test-scope", load)(), 2);
  assert.equal(await cacheApi.cachePublicQuery("test-other", load)(), 3);
  process.env.VERCEL_GIT_COMMIT_SHA = "next-release";
  assert.equal(await cacheApi.cachePublicQuery("test-scope", load)(), 4);
  process.env.VERCEL_DEPLOYMENT_ID = "new-deployment-same-commit";
  assert.equal(await cacheApi.cachePublicQuery("test-scope", load)(), 5);
  assert.doesNotMatch(keys.join(" "), /private-password|another-secret|postgres(?:ql)?:\/\//);
});

test("cache failures are not stored as empty public content or logged with driver secrets", async (t) => {
  isolate(t);
  const cacheApi = await implementation;
  assert.ok(cacheApi);
  let reads = 0;
  const query = cacheApi.cachePublicQuery("test-failure", async () => {
    reads++;
    if (reads === 1) throw new Error("private-password submitted-personal-data postgres://user:secret@host/db");
    return ["public-content"];
  });
  await assert.rejects(query(), (error: Error) => {
    assert.doesNotMatch(error.message, /private-password|personal-data|secret|postgres:\/\//);
    return true;
  });
  assert.deepEqual(await query(), ["public-content"]);
  assert.equal(reads, 2);
});

test("public cache has a daily fallback TTL and CMS invalidation expires it immediately", async (t) => {
  const incrementalCache = isolate(t);
  const cacheApi = await implementation;
  assert.ok(cacheApi);
  const { revalidatePublicContent } = await import("../lib/public-content-revalidation");
  let reads = 0;
  const query = cacheApi.cachePublicQuery("test-expire", async () => ++reads);
  assert.equal(await query(), 1);
  assert.equal(await query(), 1);
  const pending: Promise<void>[] = [];
  const actualNow = performance.now.bind(performance);
  t.mock.method(Date, "now", () => performance.timeOrigin + actualNow() + 1000);
  t.mock.method(performance, "now", () => actualNow() + 1000);
  revalidatePublicContent(() => {}, {}, (tag) => { pending.push(incrementalCache.revalidateTag(tag, { expire: 0 })); });
  await Promise.all(pending);
  assert.equal(await query(), 2);
  assert.equal(cacheApi.PUBLIC_CONTENT_REVALIDATE_SECONDS, 86400);
});

test("public cache expires after its fallback TTL rather than refreshing on each render", async (t) => {
  isolate(t);
  const cacheApi = await implementation;
  assert.ok(cacheApi);
  let reads = 0;
  const query = cacheApi.cachePublicQuery("test-ttl", async () => ++reads, { revalidate: 3600 });
  assert.equal(await query(), 1);
  const now = performance.now();
  t.mock.method(performance, "now", () => now + 3601_000);
  assert.equal(await query(), 2);
});

test("all public service loaders use persistent data cache, not just request memoization", () => {
  const source = readFileSync("lib/db/queries/services.ts", "utf8");
  for (const loader of ["loadActiveTopLevelServices", "loadPublishedServiceDetailBySlug", "loadAllPublishedServicePaths", "loadPublishedServicesBySlugs"]) {
    assert.match(source, new RegExp(`cachePublicQuery\\([^;]*${loader}`, "s"));
  }
});

test("layout and homepage share the same certification query and public career data is cached", () => {
  for (const file of ["app/[locale]/layout.tsx", "components/Certifications.tsx"]) {
    const source = readFileSync(file, "utf8");
    assert.ok(source.includes("getPublicCertifications"), file);
    assert.doesNotMatch(source, /\.from\(certifications\)/);
  }
  assert.ok(readFileSync("components/Career.tsx", "utf8").includes("getPublicPositions"));
});

test("news shares one published snapshot for index, metadata, detail, alternates and paths", () => {
  const source = readFileSync("lib/db/queries/news.ts", "utf8");
  assert.ok(source.includes("getPublishedNewsSnapshot"));
  assert.equal((source.match(/\.from\(news\)/g) ?? []).length, 1);
  const actions = readFileSync("app/admin/(dashboard)/news/_actions.ts", "utf8");
  assert.ok(actions.includes("updateTag(PUBLIC_NEWS_CACHE_TAG)"));
});

test("news public consumers share one SELECT and preserve Date values on cache hits", async (t) => {
  isolate(t);
  const { db } = await import("../lib/db");
  const newsApi = await import("../lib/db/queries/news");
  let reads = 0;
  const rows = [{
    id: 1, slug: "launch", date: new Date("2026-01-01T00:00:00Z"), updatedAt: new Date("2026-01-02T00:00:00Z"), deletedAt: null, imageUrl: null,
    publishedHu: true, publishedEn: true, publishedDe: true,
    titleHu: "HU title", leadHu: "HU lead", bodyHu: "HU body",
    titleEn: "EN title", leadEn: "EN lead", bodyEn: "EN body",
    titleDe: "DE title", leadDe: "DE lead", bodyDe: "DE body",
  }];
  t.mock.method(db, "select", (() => {
    reads++;
    return { from: () => ({ where: () => ({ orderBy: async () => rows }) }) };
  }) as unknown as typeof db.select);
  t.mock.method(globalThis, "fetch", async () => { throw new Error("No real network request is permitted in this test"); });
  assert.equal((await newsApi.getPublishedNewsIndex("hu"))[0].title, "HU title");
  assert.equal((await newsApi.getPublishedNewsDetailBySlug("en", "launch"))?.body, "EN body");
  assert.deepEqual(await newsApi.getPublishedNewsLocalesForSlug("launch"), ["hu", "en", "de"]);
  const paths = await newsApi.getAllPublishedNewsPaths();
  assert.equal(paths.length, 3);
  assert.equal(paths[0].updatedAt.toISOString(), "2026-01-02T00:00:00.000Z");
  assert.equal(await newsApi.getPublishedNewsDetailBySlug("hu", "random-missing-slug"), null);
  assert.equal(reads, 1);
});

test("certification schema and cards across locales share one SELECT without caching admin data", async (t) => {
  isolate(t);
  const { db } = await import("../lib/db");
  const { getPublicCertifications } = await import("../lib/db/queries/public-content");
  let reads = 0;
  t.mock.method(db, "select", (() => {
    reads++;
    return { from: () => ({ where: () => ({ orderBy: async () => [{
      id: 1, slug: "test-certificate", name: "Certificate", fullNameHu: "HU", fullNameEn: "EN", fullNameDe: "DE", fullNameZh: "ZH",
      descriptionHu: null, descriptionEn: null, descriptionDe: null, descriptionZh: null,
      scopeHu: null, scopeEn: null, scopeDe: null, scopeZh: null,
    }] }) }) };
  }) as unknown as typeof db.select);
  t.mock.method(globalThis, "fetch", async () => { throw new Error("No real network request is permitted in this test"); });
  for (const [locale, expected] of [["hu", "HU"], ["en", "EN"], ["de", "DE"], ["ko", "EN"], ["fr", "EN"]]) {
    assert.equal((await getPublicCertifications(locale))[0].fullName, expected);
  }
  assert.equal(reads, 1);
});

test("service path cache restores updatedAt dates for sitemap consumers", async (t) => {
  isolate(t);
  const { db } = await import("../lib/db");
  const { getAllPublishedServicePaths, getPublishedServiceLocalesBySlug } = await import("../lib/db/queries/services");
  let reads = 0;
  t.mock.method(db, "select", (() => {
    reads++;
    return { from: () => ({ where: () => ({ orderBy: async () => [{
      slug: "objektumorzes", updatedAt: new Date("2026-01-02T00:00:00Z"),
      seoTitleHu: "Title", seoDescriptionHu: "Description", longDescHu: "Body", valuePropositionHu: "Value",
      seoTitleEn: null, seoDescriptionEn: null, longDescEn: null, valuePropositionEn: null,
      seoTitleDe: null, seoDescriptionDe: null, longDescDe: null, valuePropositionDe: null,
      seoTitleZh: null, seoDescriptionZh: null, longDescZh: null, valuePropositionZh: null,
    }] }) }) };
  }) as unknown as typeof db.select);
  t.mock.method(globalThis, "fetch", async () => { throw new Error("No real network request is permitted in this test"); });
  await getAllPublishedServicePaths();
  const paths = await getAllPublishedServicePaths();
  assert.equal(paths[0].updatedAt?.toISOString(), "2026-01-02T00:00:00.000Z");
  assert.deepEqual(await getPublishedServiceLocalesBySlug("objektumorzes"), ["hu"]);
  assert.deepEqual(await getPublishedServiceLocalesBySlug("not-published"), []);
  assert.equal(reads, 1);
});
