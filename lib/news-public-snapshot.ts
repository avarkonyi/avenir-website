import type { news } from "./db/schema";
import { NEWS_PUBLIC_LOCALES, type NewsPublicLocale } from "./news-routing";

type SourceRow = Pick<typeof news.$inferSelect,
  "id" | "slug" | "date" | "updatedAt" | "deletedAt" | "imageUrl" |
  "publishedHu" | "publishedEn" | "publishedDe" |
  "titleHu" | "titleEn" | "titleDe" | "leadHu" | "leadEn" | "leadDe" |
  "bodyHu" | "bodyEn" | "bodyDe"
>;

export type PublicNewsSnapshotItem = {
  readonly locale: NewsPublicLocale;
  readonly id: number;
  readonly slug: string;
  readonly title: string;
  readonly lead: string;
  readonly body: string;
  readonly date: string;
  readonly updatedAt: string;
  readonly imageUrl: string | null;
};

// Store only renderable translations, not unpublished locale drafts. ISO dates
// keep cold reads and Next data-cache hits identical after JSON serialization.
export function toPublicNewsSnapshot(rows: readonly SourceRow[]): PublicNewsSnapshotItem[] {
  return rows.flatMap((row) => {
    if (row.deletedAt || !row.slug.trim()) return [];
    const translations = {
      hu: { published: row.publishedHu, title: row.titleHu, lead: row.leadHu, body: row.bodyHu },
      en: { published: row.publishedEn, title: row.titleEn, lead: row.leadEn, body: row.bodyEn },
      de: { published: row.publishedDe, title: row.titleDe, lead: row.leadDe, body: row.bodyDe },
    };
    return NEWS_PUBLIC_LOCALES.flatMap((locale) => {
      const { published, title, lead, body } = translations[locale];
      if (!published || !title?.trim() || !lead?.trim() || !body?.trim()) return [];
      return [{
        locale, id: row.id, slug: row.slug.trim(), title: title.trim(), lead: lead.trim(), body: body.trim(),
        date: row.date.toISOString(), updatedAt: (row.updatedAt ?? row.date).toISOString(), imageUrl: row.imageUrl,
      }];
    });
  });
}

// Evaluate scheduling after reading the cache so a future publication is not
// delayed by its TTL. Callers must never render the unfiltered stored snapshot.
export function publishedNewsAt(snapshot: readonly PublicNewsSnapshotItem[], now = new Date()): PublicNewsSnapshotItem[] {
  return snapshot.filter((row) => new Date(row.date) <= now);
}
