import { createHash } from "node:crypto";
import { unstable_cache } from "next/cache";
import { databaseErrorDiagnostic } from "./error-diagnostic";
import {
  PUBLIC_CONTENT_CACHE_TAG,
  PUBLIC_CONTENT_REVALIDATE_SECONDS,
} from "../public-cache-policy";

export { PUBLIC_CONTENT_REVALIDATE_SECONDS } from "../public-cache-policy";

// Only public CMS projections belong here. Never cache sessions, messages,
// contact payloads, admin queries, or request-specific data with this helper.
export function cachePublicQuery<Args extends unknown[], Result>(
  name: string,
  load: (...args: Args) => Promise<Result>,
  { revalidate = PUBLIC_CONTENT_REVALIDATE_SECONDS, tags = [] }: {
    revalidate?: number;
    tags?: string[];
  } = {},
): (...args: Args) => Promise<Result> {
  const database = new URL(process.env.DATABASE_URL ?? "postgresql://missing.invalid/missing");
  const scope = createHash("sha256").update(JSON.stringify([
    database.hostname, database.pathname,
    process.env.VERCEL_ENV ?? "development",
    process.env.VERCEL_GIT_COMMIT_SHA ?? "local",
    process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_URL ?? "local",
  ])).digest("hex");

  const execute = async (...args: Args): Promise<Result> => {
    console.info(`[public-data] cache-miss query=${name}`);
    try {
      return await load(...args);
    } catch (error) {
      // Next may log background revalidation errors itself. Do not let driver
      // errors/causes (SQL, connection strings or parameters) escape into it.
      throw new Error(`[public-data] ${name}: ${databaseErrorDiagnostic(error)}`);
    }
  };
  // Next includes callback.toString() in its key. A bound callback has stable
  // native source across SSR/sitemap bundles; explicit query names and release
  // scope identify the projection instead of compiler-specific variable names.
  return unstable_cache(execute.bind(undefined), ["afm-public-data-v1", name, scope], {
    revalidate,
    tags: [PUBLIC_CONTENT_CACHE_TAG, ...tags],
  });
}
