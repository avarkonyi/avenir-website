import assert from "node:assert/strict";
import test from "node:test";

const implementation = import("../lib/news-public-snapshot").catch(() => null);
const source = {
  id: 1, slug: "launch", date: new Date("2026-10-01T00:00:00Z"), updatedAt: new Date("2026-10-02T00:00:00Z"), deletedAt: null, imageUrl: "/cover.png",
  publishedHu: true, publishedEn: true, publishedDe: true,
  titleHu: "HU title", leadHu: "HU lead", bodyHu: "HU body",
  titleEn: "EN title", leadEn: "EN lead", bodyEn: "EN body",
  titleDe: "DE title", leadDe: "DE lead", bodyDe: "DE body",
};

test("news snapshot preserves locale copy, field order and JSON-safe date values", async () => {
  const newsApi = await implementation;
  assert.ok(newsApi);
  const snapshot = newsApi.toPublicNewsSnapshot([source]);
  assert.deepEqual(snapshot.map(row => row.locale), ["hu", "en", "de"]);
  for (const [index, prefix] of ["HU", "EN", "DE"].entries()) {
    assert.equal(snapshot[index].title, `${prefix} title`);
    assert.equal(snapshot[index].body, `${prefix} body`);
    assert.equal(snapshot[index].date, source.date.toISOString());
    assert.equal(snapshot[index].updatedAt, source.updatedAt.toISOString());
  }
});

test("public news view excludes drafts, incomplete translations, future articles and deleted rows", async () => {
  const newsApi = await implementation;
  assert.ok(newsApi);
  const snapshot = newsApi.publishedNewsAt(newsApi.toPublicNewsSnapshot([
    { ...source, publishedEn: false, bodyEn: "unpublished-private-translation", bodyDe: "  " },
    { ...source, id: 2, slug: "future", date: new Date("2027-01-01T00:00:00Z") },
    { ...source, id: 3, slug: "deleted", deletedAt: new Date("2026-10-15T00:00:00Z") },
  ]), new Date("2026-11-28T00:00:00Z"));
  assert.equal(snapshot.length, 1);
  assert.equal(snapshot[0].locale, "hu");
  assert.doesNotMatch(JSON.stringify(snapshot), /unpublished-private-translation|future|deleted/);
});

test("scheduled news becomes visible at its publication time without another DB read", async () => {
  const newsApi = await implementation;
  assert.ok(newsApi);
  const snapshot = newsApi.toPublicNewsSnapshot([{ ...source, date: new Date("2026-11-28T12:00:00Z") }]);
  assert.equal(newsApi.publishedNewsAt(snapshot, new Date("2026-11-28T11:59:59Z")).length, 0);
  assert.equal(newsApi.publishedNewsAt(snapshot, new Date("2026-11-28T12:00:00Z")).length, 3);
});
