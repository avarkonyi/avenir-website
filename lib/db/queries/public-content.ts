import { cache } from "react";
import { and, asc, eq } from "drizzle-orm";
import { db, certifications, positions } from "@/lib/db";
import { cachePublicQuery } from "@/lib/db/public-cache";

const getCertificationRows = cache(cachePublicQuery("certifications", async () =>
  db.select({
    id: certifications.id,
    slug: certifications.slug,
    name: certifications.name,
    fullNameHu: certifications.fullNameHu,
    fullNameEn: certifications.fullNameEn,
    fullNameDe: certifications.fullNameDe,
    fullNameZh: certifications.fullNameZh,
    descriptionHu: certifications.descriptionHu,
    descriptionEn: certifications.descriptionEn,
    descriptionDe: certifications.descriptionDe,
    descriptionZh: certifications.descriptionZh,
    scopeHu: certifications.scopeHu,
    scopeEn: certifications.scopeEn,
    scopeDe: certifications.scopeDe,
    scopeZh: certifications.scopeZh,
    standardCode: certifications.standardCode,
    certificateNumber: certifications.certificateNumber,
    issuer: certifications.issuer,
    issuerUrl: certifications.issuerUrl,
    accreditationBody: certifications.accreditationBody,
    accreditationNumber: certifications.accreditationNumber,
    verifyUrl: certifications.verifyUrl,
    issuedDate: certifications.issuedDate,
    expiresDate: certifications.expiresDate,
    credentialCategory: certifications.credentialCategory,
    logoUrl: certifications.logoUrl,
    pdfUrl: certifications.pdfUrl,
  }).from(certifications)
    .where(and(eq(certifications.active, true), eq(certifications.isPublished, true)))
    .orderBy(asc(certifications.sortOrder)),
));

// Shared by the Organization schema and visible certificate cards. The cached
// projection has only published public fields; locale selection stays outside.
export async function getPublicCertifications(locale: string) {
  return (await getCertificationRows()).map((row) => {
    const { fullNameHu, fullNameEn, fullNameDe, fullNameZh,
      descriptionHu, descriptionEn, descriptionDe, descriptionZh,
      scopeHu, scopeEn, scopeDe, scopeZh, ...common } = row;
    const content = locale === "en" || locale === "ko" || locale === "fr"
      ? { fullName: fullNameEn, description: descriptionEn, scope: scopeEn }
      : locale === "de"
        ? { fullName: fullNameDe, description: descriptionDe, scope: scopeDe }
        : locale === "zh"
          ? { fullName: fullNameZh, description: descriptionZh, scope: scopeZh }
          : { fullName: fullNameHu, description: descriptionHu, scope: scopeHu };
    return { ...common, ...content };
  });
}

export const getPublicPositions = cache(cachePublicQuery("positions", async (locale: string) => {
  const cols = locale === "en" || locale === "ko" || locale === "fr"
    ? { title: positions.titleEn, location: positions.locationEn, type: positions.typeEn }
    : locale === "de"
      ? { title: positions.titleDe, location: positions.locationDe, type: positions.typeDe }
      : locale === "zh"
        ? { title: positions.titleZh, location: positions.locationZh, type: positions.typeZh }
        : { title: positions.titleHu, location: positions.locationHu, type: positions.typeHu };
  return db.select({ id: positions.id, ...cols, applyEmail: positions.applyEmail })
    .from(positions).where(eq(positions.active, true)).orderBy(asc(positions.sortOrder));
}));
