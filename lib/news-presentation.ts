import { getSafePublicImageSrc } from "./safe-public-image";
import { SEO_DATA } from "./seo-data";

const LAUNCH_NEWS_SLUG = "megujult-az-avenir-weboldala-es-arculata";
const LAUNCH_IMAGE_SOURCE = "https://cxjb0dhuxuehxkhw.public.blob.vercel-storage.com/news/7323ef3e-84e3-4f0c-914b-5a9a25e98f00.jpg";
const LAUNCH_IMAGE_OPTIMIZED = "/news/avenir-website-launch.webp";

export function getNewsSeoTitle(locale: string, slug: string, title: string): string {
  if (slug === LAUNCH_NEWS_SLUG && (locale === "hu" || locale === "en")) {
    return `${title} | Avenir`;
  }
  return `${title} - ${SEO_DATA.legalNameShort}`;
}

export function getNewsImageSrc(imageUrl: string | null | undefined): string | null {
  const safeSrc = getSafePublicImageSrc(imageUrl);
  // Map this exact asset only: a future CMS cover replacement must still win.
  return safeSrc === LAUNCH_IMAGE_SOURCE ? LAUNCH_IMAGE_OPTIMIZED : safeSrc;
}

export function getNewsImageQuality(imageUrl: string | null | undefined, fallback: number): number {
  return getNewsImageSrc(imageUrl) === LAUNCH_IMAGE_OPTIMIZED ? 75 : fallback;
}
