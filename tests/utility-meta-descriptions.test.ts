import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test, { type TestContext } from "node:test";
import ts from "typescript";
import { getResponsibleDisclosureContent } from "../lib/responsible-disclosure-content";

async function metadataPages(t: TestContext) {
  t.mock.method(globalThis, "fetch", async () => {
    throw new Error("Metadata tests must not make network or database requests");
  });
  // Imports initialize the Footer's DB client; these metadata functions never
  // query it. Match the existing legal-metadata test's non-routable target.
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgresql://test:test@localhost:1/metadata_test";
  try {
    return await Promise.all([
      import("../app/[locale]/hirek/page"),
      import("../app/[locale]/felelos-hibabejelentes/page"),
      import("../app/[locale]/responsible-disclosure/page"),
    ]);
  } finally {
    if (previous === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous;
  }
}

const CASES = [
  {
    locale: "hu", page: 0, path: "/hu/hirek",
    description: "Avenir hírek, szakmai cikkek és facility management témájú tudásanyagok vállalati döntéshozóknak, a cég és szolgáltatásai újdonságaival.",
  },
  {
    locale: "en", page: 0, path: "/en/hirek",
    description: "Avenir news, company updates and facility-management articles for business decision-makers, covering our services and developments at the company.",
  },
  {
    locale: "hu", page: 1, path: "/hu/felelos-hibabejelentes",
    description: "A www.afm.hu technikai biztonsági hibáinak felelős bejelentése: kapcsolattartók, szükséges információk, hatókör és kárminimalizálási útmutató.",
  },
  {
    locale: "en", page: 2, path: "/en/responsible-disclosure",
    description: "How to responsibly report technical security issues on www.afm.hu: contacts, information to include, testing scope and guidance on minimising harm.",
  },
] as const;

for (const entry of CASES) {
  test(`${entry.path} uses the expanded description only in page/social metadata`, async (t) => {
    const pages = await metadataPages(t);
    const metadata = await pages[entry.page].generateMetadata({ params: Promise.resolve({ locale: entry.locale }) });
    assert.equal(metadata.description, entry.description);
    assert.ok(entry.description.length >= 120 && entry.description.length <= 160);
    assert.equal(metadata.openGraph?.description, entry.description);
    assert.equal(metadata.twitter?.description, entry.description);
    assert.equal(metadata.alternates?.canonical, `https://www.afm.hu${entry.path}`);
    assert.equal((metadata.robots as { index: boolean; follow: boolean }).index, true);
    assert.equal((metadata.robots as { index: boolean; follow: boolean }).follow, true);
    assert.deepEqual(Object.keys(metadata.alternates?.languages ?? {}).sort(), ["en", "hu", "x-default"]);
  });
}

test("news index keeps the existing visible HU/EN intro and H1 separate from SEO copy", () => {
  const source = readFileSync("app/[locale]/hirek/page.tsx", "utf8");
  const file = ts.createSourceFile("page.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declaration = file.statements
    .filter(ts.isVariableStatement)
    .flatMap((statement) => [...statement.declarationList.declarations])
    .find((node) => node.name.getText(file) === "INDEX_COPY");
  assert.ok(declaration?.initializer && ts.isObjectLiteralExpression(declaration.initializer));
  const expected = {
    hu: { description: "Avenir hírek, szakmai cikkek és facility management témájú tudásanyagok vállalati döntéshozóknak.", h1: "Hírek és tudásanyag" },
    en: { description: "Avenir news, company updates and facility-management articles for business decision-makers.", h1: "News and knowledge base" },
  };
  for (const [locale, fields] of Object.entries(expected)) {
    const content: ts.ObjectLiteralElementLike | undefined = declaration.initializer.properties.find((node) => ts.isPropertyAssignment(node) && node.name.getText(file) === locale);
    assert.ok(content && ts.isPropertyAssignment(content) && ts.isObjectLiteralExpression(content.initializer));
    for (const [field, value] of Object.entries(fields)) {
      const property: ts.ObjectLiteralElementLike | undefined = content.initializer.properties.find((node) => ts.isPropertyAssignment(node) && node.name.getText(file) === field);
      assert.ok(property && ts.isPropertyAssignment(property) && ts.isStringLiteral(property.initializer));
      assert.equal(property.initializer.text, value);
    }
  }
  assert.ok(source.includes("{copy.description}"));
  assert.ok(source.includes("{copy.h1}"));
  assert.ok(!source.includes("{copy.metaDescription}"));
});

test("HU/EN disclosure title, date, intro and every section remain byte-for-byte unchanged", () => {
  const hashes = {
    hu: "2ce9c9f81a9a2b341022d820615f55d55c79c25d3b2bf2cd8737406f5bee86a3",
    en: "84f9f28bfb18f39f5b7a4cc65765ebe822447b36272a22387461c3d4dd40f08e",
  };
  for (const locale of ["hu", "en"] as const) {
    const { description, ...visible } = getResponsibleDisclosureContent(locale);
    assert.ok(description);
    assert.equal(createHash("sha256").update(JSON.stringify(visible)).digest("hex"), hashes[locale]);
  }
});

test("DE news metadata remains noindex with its existing description and without hreflang", async (t) => {
  const [news] = await metadataPages(t);
  const metadata = await news.generateMetadata({ params: Promise.resolve({ locale: "de" }) });
  assert.equal(metadata.description, "Avenir-Neuigkeiten, Fachbeiträge und Facility-Management-Inhalte für Unternehmensentscheider.");
  assert.equal((metadata.robots as { index: boolean }).index, false);
  assert.equal(metadata.alternates?.languages, undefined);
});
