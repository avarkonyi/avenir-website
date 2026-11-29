# Launch News Image and SEO Polish

## Scope

Work on `codex/approved-references-nov28`. Keep the article title/H1, lead,
body, dates, routes, publication policy and database unchanged. No deployment
or push is part of this change.

## Approach

Use a local, resized WebP derivative of the exact existing public launch
image. A news-only presentation helper maps that known source URL, leaving
future CMS images untouched. All news image surfaces reuse this mapping.
Only this launch article's HU/EN metadata suffix changes to `| Avenir`.

## Verification

- [x] Add failing tests for title scoping, safe image mapping, rendered news
  image quality and the local asset's size/format.
- [x] Download the existing public image and inspect it; generate a WebP
  derivative without changing its composition or aspect ratio.
- [x] Wire the shared helper into news metadata, detail, index and homepage
  cards/modal. Use the already allowed quality 75 for the mapped image only.
- [x] Run targeted tests, full unit tests, TypeScript, lint, copy guard and
  whitespace checks. Attempt the real staging-backed build only with the
  existing target guard; report the known quota blocker honestly.
- [x] Provide a DB-free local image comparison and inspect the compressed
  bitmap. Embedded-browser navigation to local files was blocked by URL policy;
  responsive HTML browser verification was not performed. This image preview
  is not a substitute for a successful site build.

## Results

- Original: 2,768,086 bytes, JPEG, 2300 x 1472.
- Derivative: 286,012 bytes, WebP, 1600 x 1024; 89.7% smaller than the source.
- Conversion: Sharp resize to width 1600 without enlargement, WebP quality 72,
  effort 6, no composition/aspect-ratio change. The public asset mapping uses
  Next image quality 75, already allowed by the unchanged global configuration.
- HU/EN launch SEO titles: 49/59 characters, unchanged CMS title plus `| Avenir`.
- Targeted tests: 7/7. Full unit tests: 266/266. TypeScript, lint, copy guard and
  whitespace checks pass.
- Real build not run: staging target preflight still returns HTTP 402 over
  quota, confirmed outside the sandbox. No production DB substitution or
  fixture-backed site build was used.
- No DB writes, migrations, deploy, push, package/config/consent changes.

## Release Gate

The cache/reference/dependency work already on this development branch remains
unreleased. A successful real build and separate owner approval are required
before any later production deployment.
