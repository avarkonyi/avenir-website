# Neon compute exhaustion and public-data cache

Date: 28 November 2026. Status: implementation prepared locally; not deployed.

## Finding

The `avenir-db` project (`calm-glade-02466781`) exhausted its Free-plan
compute allowance. A credential-redacted, read-only staging SELECT received
HTTP 402 with a quota-exceeded response outside the local sandbox as well.
The sandbox's DNS restriction is a separate local issue.

Neon reports the consumption period as 1 November to 1 December 2026 UTC:

| Branch | Compute CU-hours | Active hours | Share |
| --- | ---: | ---: | ---: |
| production `br-divine-silence-almpoz68` | 108.13 | 431.39 | 98.1% |
| staging `br-round-fog-al4isa1i` | 2.08 | 8.14 | 1.9% |
| backup and preserved branches | 0 | 0 | 0% |

Both endpoints are fixed at 0.25 CU. `suspend_timeout_seconds=0` means the
plan default, not disabled suspension. Successful start/suspend operations
confirm that scale-to-zero was operating. Across 445 complete production
start/suspend pairs in the inspected 7–22 November sample, average active
duration was approximately 42 minutes. Repeated queries extend the idle timeout.

## Identified traffic and code path

Vercel Observability, scoped to project
`prj_3UalZAUm7I0jR8S62GvH9G22u8Db`, reports for
**21 November 00:00 to 22 November 00:00 UTC**:

- production STALE requests: **1,061**;
- STALE requests declaring `AhrefsSiteAudit` in `client_user_agent`: **944**,
  approximately **89%** of the sample;
- STALE requests in every hour of that day;
- many legal, utility, service and news paths with 13–15 STALE requests each;
- function-invocation summaries corroborating repeated rendering of those paths.

Reproducible metric inputs: `vercel.request.count`, aggregation `sum`,
group by `environment` or `client_user_agent`, filter
`cache_result eq 'STALE'`; add
`contains(client_user_agent, 'AhrefsSiteAudit')` for the audit subset.
Use the explicit project/team scope. Static-asset HITs are not DB activity.

This identifies the dominant declared crawler in the sample, not a verified
identity from User-Agent alone or the SQL count for the entire month.
No historical per-statement attribution was available from the suspended DB.
Do not equate every STALE request with a separate successful SQL query.

The pre-change production source confirms the amplification mechanism:

1. Public layout, homepage, service and news routes use hourly ISR. It is
   request-triggered, not a cron that runs when there is no traffic.
2. Each layout regeneration queried certifications for JSON-LD, including
   legal/utility pages. The homepage queried them again for visible cards.
3. Service queries used React `cache`: render-level deduplication, not a
   persistent cross-request cache.
4. Article metadata/page/index/alternates/path discovery repeated news reads;
   alternate discovery queried each news locale separately.

The only repository cron is the daily Redis health check. It imports no
Postgres client. The consent-gated Ahrefs browser measurement script is
distinct from Site Audit; there is no evidence it sends requests to Neon.

## Implemented reduction

- Next persistent Data Cache for public service projections, certification
  data and positions, with a daily fallback TTL.
- One certification projection shared by layout schema and visible cards,
  across locales, retaining localized output and publication gates.
- Service hreflang availability derived from the cached readiness manifest,
  without a second readiness SELECT for each slug.
- One hourly news snapshot shared by index, detail, metadata, alternates and
  sitemap/path discovery. Unknown news slugs cause no individual SQL lookup.
  Unpublished locale drafts are stripped before storage.
- Scheduled, approved articles stay server-side; the publication-time check
  runs after cache reads. No public consumer receives future articles. Existing
  page ISR still determines when rendered pages regenerate.
- Date restoration at public helper boundaries after JSON cache serialization.
- Existing authenticated CMS mutations expire the public-data tag and retain
  path/sitemap invalidation. News mutations also expire the news tag.
- Cache identity hashes DB host/database, deployment environment/ID and Git
  commit, never credentials. Explicit query names and a bound callback keep
  Next's callback-source key independent of SSR/sitemap compiler aliases.
  A new Vercel deployment also
  gets a fresh scope when rebuilding the same commit after a reviewed DB sync.
- Cache-miss logs contain fixed query names only, not SQL, arguments,
  credentials, emails, messages or lead data.
- DB failures throw and are never cached as empty successful content.

No session/contact/admin-inbox data is cached. No bot is blocked. No consent,
service copy, route or indexing policy changes. No DB writes, migrations,
seeds, billing changes or deployment were performed.

## Verification and release gate

Tests exercise the installed Next `unstable_cache` and `IncrementalCache`, not
a replacement cache implementation. Loader integration tests mock the DB
boundary and prohibit real network access. Coverage includes hits, expiry,
CMS invalidation, environment isolation, credential-free keys, cross-bundle
query identity, safe failures,
shared SELECT counts, Date restoration, unknown slugs, locale publication
and scheduled visibility.

The improvement does **not** restore an already exhausted Neon allowance.
A successful actual staging-backed build remains mandatory before pushing or
deploying the cards or this optimization. Do not bypass that gate with fake
rows, an incomplete sitemap, production-DB substitution or offline fixtures.
Owner-controlled quota restoration/plan review is a separate requirement.
The local build compiled and typechecked, then failed on service path discovery
because the staging DB remained unavailable. TypeScript, lint, 255 unit tests,
the copy guard and whitespace checks passed; this is not a green release build.

After quota restoration, build and test a preview. Compare identical route/time
windows using Vercel function/ISR metrics and `[public-data] cache-miss` counts.
Check CMS edit/unpublish freshness in staging, then compare Neon active/CU-hours
over a representative day. No measured production savings are claimed yet.
Review Ahrefs crawl cadence separately; it was not changed here. If the article
library grows materially, check snapshot size against the per-entry cache limit
and paginate/shard before reaching it.
