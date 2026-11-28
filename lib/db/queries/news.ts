import { databaseErrorDiagnostic } from "@/lib/db/error-diagnostic";
import { cache } from "react";
import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { db, news } from "@/lib/db";
import { cachePublicQuery } from "@/lib/db/public-cache";
import { PUBLIC_NEWS_CACHE_TAG } from "@/lib/public-cache-policy";
import { toPublicNewsSnapshot, publishedNewsAt, type PublicNewsSnapshotItem } from "@/lib/news-public-snapshot";
import { redactedDbIdentity, sanitizeDbErrorMessage } from "@/lib/db/redact";
import {
  NEWS_INDEXABLE_LOCALES,
  NEWS_PUBLIC_LOCALES,
  type NewsIndexableLocale,
  type NewsPublicLocale,
  newsDetailHref,
} from "@/lib/news-routing";

const NEWS_LOCALE_COLUMNS = {
  hu: {
    published: news.publishedHu,
    title: news.titleHu,
    lead: news.leadHu,
    body: news.bodyHu,
  },
  en: {
    published: news.publishedEn,
    title: news.titleEn,
    lead: news.leadEn,
    body: news.bodyEn,
  },
  de: {
    published: news.publishedDe,
    title: news.titleDe,
    lead: news.leadDe,
    body: news.bodyDe,
  },
} as const;

function publishedNewsPredicate(locale: NewsPublicLocale) {
  const cols = NEWS_LOCALE_COLUMNS[locale];

  return and(
    isNull(news.deletedAt),
    eq(cols.published, true),
    sql`nullif(trim(${news.slug}), '') is not null`,
    sql`nullif(trim(${cols.title}), '') is not null`,
    sql`nullif(trim(${cols.lead}), '') is not null`,
    sql`nullif(trim(${cols.body}), '') is not null`,
  );
}

export type PublishedNewsIndexItem = {
  readonly id: number;
  readonly slug: string;
  readonly title: string;
  readonly lead: string;
  readonly date: Date;
  readonly imageUrl: string | null;
};

export type PublishedNewsDetail = PublishedNewsIndexItem & {
  readonly body: string;
  readonly updatedAt: Date;
};

export type PublishedNewsIndexItemHu = PublishedNewsIndexItem;
export type PublishedNewsDetailHu = PublishedNewsDetail;

function indexItem(row: PublicNewsSnapshotItem): PublishedNewsIndexItem {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    lead: row.lead,
    date: new Date(row.date),
    imageUrl: row.imageUrl,
  };
}

const getStoredNewsSnapshot = cache(cachePublicQuery("news-snapshot", async () => {
  const rows = await db
    .select({
      id: news.id,
      slug: news.slug,
      date: news.date,
      updatedAt: news.updatedAt,
      deletedAt: news.deletedAt,
      imageUrl: news.imageUrl,
      publishedHu: news.publishedHu,
      publishedEn: news.publishedEn,
      publishedDe: news.publishedDe,
      titleHu: news.titleHu,
      titleEn: news.titleEn,
      titleDe: news.titleDe,
      leadHu: news.leadHu,
      leadEn: news.leadEn,
      leadDe: news.leadDe,
      bodyHu: news.bodyHu,
      bodyEn: news.bodyEn,
      bodyDe: news.bodyDe,
    })
    .from(news)
    .where(or(...NEWS_PUBLIC_LOCALES.map(publishedNewsPredicate)))
    .orderBy(desc(news.date));
  return toPublicNewsSnapshot(rows);
}, { revalidate: 3600, tags: [PUBLIC_NEWS_CACHE_TAG] }));

async function getPublishedNewsSnapshot(): Promise<PublicNewsSnapshotItem[]> {
  return publishedNewsAt(await getStoredNewsSnapshot());
}

export async function getPublishedNewsIndex(
  locale: NewsPublicLocale,
): Promise<PublishedNewsIndexItem[]> {
  return (await getPublishedNewsSnapshot()).filter((row) => row.locale === locale).map(indexItem);
}

export async function getPublishedNewsDetailBySlug(
  locale: NewsPublicLocale,
  slug: string,
): Promise<PublishedNewsDetail | null> {
  const row = (await getPublishedNewsSnapshot()).find((row) => row.locale === locale && row.slug === slug);
  if (!row) return null;
  return { ...indexItem(row), body: row.body, updatedAt: new Date(row.updatedAt) };
}

export type PublishedNewsPath = {
  readonly locale: NewsPublicLocale;
  readonly slug: string;
  readonly date: Date;
  readonly updatedAt: Date;
};

export type PublishedNewsIndexablePath = PublishedNewsPath & {
  readonly locale: NewsIndexableLocale;
};

export type PublishedNewsPathHu = PublishedNewsPath & {
  readonly locale: "hu";
};

export async function getAllPublishedNewsPaths(
  locales: readonly NewsPublicLocale[] = NEWS_PUBLIC_LOCALES,
): Promise<PublishedNewsPath[]> {
  const snapshot = await getPublishedNewsSnapshot();
  return locales.flatMap((locale) => snapshot.filter((row) => row.locale === locale).map((row) => ({
    locale, slug: row.slug, date: new Date(row.date), updatedAt: new Date(row.updatedAt),
  })));
}

export async function getAllPublishedNewsPathsHu(): Promise<
  PublishedNewsPathHu[]
> {
  return (await getAllPublishedNewsPaths(["hu"])) as PublishedNewsPathHu[];
}

export async function getPublishedNewsLocalesForSlug(
  slug: string,
  locales: readonly NewsPublicLocale[] = NEWS_PUBLIC_LOCALES,
): Promise<NewsPublicLocale[]> {
  const paths = await getAllPublishedNewsPaths(locales);
  return paths
    .filter((path) => path.slug === slug)
    .map((path) => path.locale);
}

async function runSanitizedNewsQuery<T>(
  surface: string,
  query: () => Promise<T>,
): Promise<T> {
  try {
    return await query();
  } catch (error) {
    console.error(
      [
        `[news-public] ${surface}: failed to read DB-backed article data.`,
        `DB target: ${redactedDbIdentity()}.`,
        `Cause: ${sanitizeDbErrorMessage(error)}.`,
        `Diagnostic: ${databaseErrorDiagnostic(error)}.`,
        "Full DATABASE_URL was not printed.",
      ].join(" "),
    );

    throw new Error(
      `[news-public] ${surface}: article data requires a reachable database.`,
    );
  }
}

export function getPublishedNewsIndexForPublic(
  locale: NewsPublicLocale,
  surface: string,
): Promise<PublishedNewsIndexItem[]> {
  return runSanitizedNewsQuery(surface, () => getPublishedNewsIndex(locale));
}

export function getPublishedNewsDetailBySlugForPublic(
  locale: NewsPublicLocale,
  slug: string,
  surface: string,
): Promise<PublishedNewsDetail | null> {
  return runSanitizedNewsQuery(surface, () =>
    getPublishedNewsDetailBySlug(locale, slug),
  );
}

export function getPublishedNewsLocalesForSlugForPublic(
  slug: string,
  surface: string,
): Promise<NewsPublicLocale[]> {
  return runSanitizedNewsQuery(surface, () =>
    getPublishedNewsLocalesForSlug(slug),
  );
}

export async function getAllPublishedNewsPathsForBuild(
  surface: string,
  locales: readonly NewsPublicLocale[] = NEWS_PUBLIC_LOCALES,
): Promise<PublishedNewsPath[]> {
  try {
    return await getAllPublishedNewsPaths(locales);
  } catch (error) {
    console.error(
      [
        `[news-paths] ${surface}: failed to read DB-backed published article paths.`,
        "Continuing with no pre-rendered news article paths; eligible articles can still render dynamically at request time.",
        `DB target: ${redactedDbIdentity()}.`,
        `Cause: ${sanitizeDbErrorMessage(error)}.`,
        `Diagnostic: ${databaseErrorDiagnostic(error)}.`,
        "Full DATABASE_URL was not printed.",
      ].join(" "),
    );

    return [];
  }
}

export async function getAllIndexablePublishedNewsPathsForBuild(
  surface: string,
): Promise<PublishedNewsIndexablePath[]> {
  return (await getAllPublishedNewsPathsForBuild(
    surface,
    NEWS_INDEXABLE_LOCALES,
  )) as PublishedNewsIndexablePath[];
}

// Unlike build-time static-param discovery, the sitemap must not silently
// lose all article URLs during a transient database failure. Throwing keeps
// the previous successful ISR response instead of caching an incomplete list.
export async function getAllIndexablePublishedNewsPathsForSitemap(): Promise<PublishedNewsIndexablePath[]> {
  return runSanitizedNewsQuery("sitemap.xml", () =>
    getAllPublishedNewsPaths(NEWS_INDEXABLE_LOCALES),
  ) as Promise<PublishedNewsIndexablePath[]>;
}

export function getPublishedNewsIndexHu(): Promise<PublishedNewsIndexItemHu[]> {
  return getPublishedNewsIndex("hu");
}

export function getPublishedNewsDetailBySlugHu(
  slug: string,
): Promise<PublishedNewsDetailHu | null> {
  return getPublishedNewsDetailBySlug("hu", slug);
}

export function getPublishedNewsIndexHuForPublic(
  surface: string,
): Promise<PublishedNewsIndexItemHu[]> {
  return getPublishedNewsIndexForPublic("hu", surface);
}

export function getPublishedNewsDetailBySlugHuForPublic(
  slug: string,
  surface: string,
): Promise<PublishedNewsDetailHu | null> {
  return getPublishedNewsDetailBySlugForPublic("hu", slug, surface);
}

export async function getAllPublishedNewsPathsHuForBuild(
  surface: string,
): Promise<PublishedNewsPathHu[]> {
  return (await getAllPublishedNewsPathsForBuild(surface, [
    "hu",
  ])) as PublishedNewsPathHu[];
}

export function newsDetailHrefHu(slug: string): string {
  return newsDetailHref("hu", slug);
}
