import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { References } from "../components/References";
import {
  APPROVED_HOMEPAGE_REFERENCES,
  getApprovedHomepageReferences,
  getReferenceSectionCopy,
  getReferenceServiceChips,
  shouldRenderHomepageReferences,
} from "../lib/references";
import { hu } from "../lib/i18n/hu";

test("AutoWallis Pest remains the first approved reference with unchanged scope", () => {
  assert.equal(APPROVED_HOMEPAGE_REFERENCES.length, 3);
  const [reference] = APPROVED_HOMEPAGE_REFERENCES;

  assert.equal(reference.key, "autowallis-pest");
  assert.equal(reference.displayName, "AutoWallis Pest");
  assert.equal(reference.legalEntity, "Wallis Motor Pest Kft.");
  assert.equal(reference.logoPath, "/references/autowallis-pest.png");
  assert.equal(reference.websiteUrl, "https://www.bmw-autowallis.hu");
  assert.equal(reference.approved, true);
  assert.equal(reference.usageApproved, true);
  assert.deepEqual(reference.services, ["objektumorzes", "portaszolgalat"]);

  assert.equal(
    existsSync(path.join(process.cwd(), "public", "references", "autowallis-pest.png")),
    true,
  );
});

test("reference section renders only for HU/EN/DE and stays hidden for partial locales", () => {
  assert.equal(shouldRenderHomepageReferences("hu"), true);
  assert.equal(shouldRenderHomepageReferences("en"), true);
  assert.equal(shouldRenderHomepageReferences("de"), true);
  assert.equal(shouldRenderHomepageReferences("zh"), false);
  assert.equal(shouldRenderHomepageReferences("ko"), false);

  for (const locale of ["hu", "en", "de"]) {
    assert.equal(getApprovedHomepageReferences(locale).length, 3);
  }
  assert.equal(getApprovedHomepageReferences("zh").length, 0);
});

test("FoxPost and PRÄZI-HUNGARIA references use only owner-confirmed guarding scope", () => {
  assert.deepEqual(APPROVED_HOMEPAGE_REFERENCES.map(({ key }) => key), [
    "autowallis-pest", "foxpost", "praezi-hungaria",
  ]);

  for (const [key, displayName, websiteUrl] of [
    ["foxpost", "FoxPost Kft.", "https://foxpost.hu"],
    ["praezi-hungaria", "PRÄZI-HUNGARIA Kft.", "https://praezi.com"],
  ]) {
    const reference = APPROVED_HOMEPAGE_REFERENCES.find((entry) => entry.key === key);
    assert.ok(reference);
    assert.equal(reference.displayName, displayName);
    assert.equal(reference.legalEntity, displayName);
    assert.equal(reference.websiteUrl, websiteUrl);
    assert.equal(reference.approved, true);
    assert.equal(reference.usageApproved, true);
    assert.deepEqual(reference.services, ["objektumorzes"]);
    assert.ok(existsSync(path.join(process.cwd(), "public", reference.logoPath)));
  }
});

test("new reference cards render accessible local logos and exactly one guarding chip", async () => {
  for (const locale of ["hu", "en", "de"]) {
    const html = renderToStaticMarkup(await References({ t: hu, locale }));
    const cards = html.match(/<a\b[\s\S]*?<\/a>/g) ?? [];
    assert.equal(cards.length, 3);
    for (const card of cards.slice(1)) {
      assert.ok(card.includes('target="_blank"'));
      assert.ok(card.includes('rel="noopener noreferrer"'));
      assert.ok(card.includes('aria-label="'));
      assert.ok(card.includes('alt="'));
      assert.ok(card.includes('src="/references/'));
      assert.equal((card.match(/class="approved-reference-chip"/g) ?? []).length, 1);
      assert.ok(card.includes(getReferenceServiceChips(locale, ["objektumorzes"])[0]));
      assert.equal(card.includes(getReferenceServiceChips(locale, ["portaszolgalat"])[0]), false);
    }
    assert.ok(html.includes("approved-reference-logo-artwork--dark"));
    assert.equal(html.includes("SODEXO"), false);
    assert.equal(html.includes(".pdf"), false);
  }
});

test("FoxPost SVG contains only inert artwork without Illustrator payload or external resources", () => {
  const svg = readFileSync("public/references/foxpost.svg", "utf8");
  assert.match(svg, /viewBox="0 0 129 129"/);
  assert.match(svg, /width="129" height="129"/);
  for (const forbidden of [/<!DOCTYPE/i, /<!ENTITY/i, /<script/i, /foreignObject/i, /aipgf/i, /\son\w+=/i, /\bhref=/i, /url\(/i]) {
    assert.doesNotMatch(svg, forbidden);
  }
});

test("reference service chips are locale-specific and limited to the approved services", () => {
  assert.deepEqual(getReferenceServiceChips("hu", ["objektumorzes", "portaszolgalat"]), [
    "Objektumőrzés",
    "Recepciós és portaszolgálat",
  ]);
  assert.deepEqual(getReferenceServiceChips("en", ["objektumorzes", "portaszolgalat"]), [
    "On-site Security Guarding",
    "Reception and Gatehouse Services",
  ]);
  assert.deepEqual(getReferenceServiceChips("de", ["objektumorzes", "portaszolgalat"]), [
    "Objektschutz vor Ort",
    "Empfangs- und Pförtnerdienst",
  ]);
});

test("reference card copy is short, locale-specific and proof-safe", () => {
  const [reference] = APPROVED_HOMEPAGE_REFERENCES;

  assert.equal(reference.description.hu, "Budapesti prémium autókereskedelmi és szervizhálózat.");
  assert.equal(reference.description.en, "Premium automotive retail and service network in Budapest.");
  assert.equal(reference.description.de, "Premium-Autohandels- und Servicenetz in Budapest.");

  const visibleCopy = Object.values(reference.description).join(" ");
  for (const forbidden of ["ajánlja", "recommends", "official BMW partner", "incident-free"]) {
    assert.equal(visibleCopy.includes(forbidden), false);
  }
});

test("reference section copy uses approved neutral wording", () => {
  assert.deepEqual(getReferenceSectionCopy("hu"), {
    title: "Referenciák",
    intro: "Jóváhagyott ügyfélmegjelenések.",
  });
  assert.deepEqual(getReferenceSectionCopy("en"), {
    title: "References",
    intro: "Approved client references.",
  });
  assert.deepEqual(getReferenceSectionCopy("de"), {
    title: "Referenzen",
    intro: "Freigegebene Kundenreferenzen.",
  });
});

test("References renders the AutoWallis card without testimonial or outcome claims", async () => {
  const html = renderToStaticMarkup(await References({ t: hu, locale: "hu" }));

  assert.ok(html.includes("Referenciák"));
  assert.ok(html.includes("Jóváhagyott ügyfélmegjelenések."));
  assert.ok(html.includes("/references/autowallis-pest.png"));
  assert.ok(html.includes("AutoWallis Pest logó"));
  assert.ok(html.includes("AutoWallis Pest"));
  assert.ok(html.includes("Budapesti prémium autókereskedelmi és szervizhálózat."));
  assert.ok(html.includes("Objektumőrzés"));
  assert.ok(html.includes("Recepciós és portaszolgálat"));
  assert.ok(html.includes('href="https://www.bmw-autowallis.hu"'));
  assert.equal(html.includes("https://autowallispest.hu/"), false);
  assert.ok(html.includes('target="_blank"'));
  assert.ok(html.includes('rel="noopener noreferrer"'));
  assert.ok(html.includes('aria-label="AutoWallis Pest hivatalos weboldal megnyitása"'));
  assert.equal(html.includes("Cégoldal megnyitása"), false);
  assert.equal(html.includes("Visit website"), false);
  assert.equal(html.includes("Website öffnen"), false);
  assert.equal(html.includes("↗"), false);
  assert.equal(html.includes("Wallis Motor Pest Kft."), false);
  assert.equal(html.includes("Szolgáltatások"), false);

  for (const carouselUi of ["pagination", "carousel", "dots", "swiper", "slick", "aria-roledescription=\"carousel\""]) {
    assert.equal(html.toLowerCase().includes(carouselUi), false);
  }

  for (const forbidden of [
    "testimonial",
    "case study",
    "trusted by",
    "official partner",
    "incident-free",
    "best-in-class",
    "recommends Avenir",
  ]) {
    assert.equal(html.toLowerCase().includes(forbidden), false);
  }
});

test("References renders locale service chips and hides partial locales", async () => {
  const enHtml = renderToStaticMarkup(await References({ t: hu, locale: "en" }));
  assert.ok(enHtml.includes('class="approved-reference-card"'));
  assert.ok(enHtml.includes('href="https://www.bmw-autowallis.hu"'));
  assert.ok(enHtml.includes("Premium automotive retail and service network in Budapest."));
  assert.ok(enHtml.includes("On-site Security Guarding"));
  assert.ok(enHtml.includes("Reception and Gatehouse Services"));
  assert.ok(enHtml.includes("AutoWallis Pest logo"));
  assert.ok(enHtml.includes('aria-label="Open AutoWallis Pest official website"'));
  assert.equal(enHtml.includes("Visit website"), false);
  assert.equal(enHtml.includes("↗"), false);

  const deHtml = renderToStaticMarkup(await References({ t: hu, locale: "de" }));
  assert.ok(deHtml.includes('class="approved-reference-card"'));
  assert.ok(deHtml.includes('href="https://www.bmw-autowallis.hu"'));
  assert.ok(deHtml.includes("Premium-Autohandels- und Servicenetz in Budapest."));
  assert.ok(deHtml.includes("Objektschutz vor Ort"));
  assert.ok(deHtml.includes("Empfangs- und Pförtnerdienst"));
  assert.ok(deHtml.includes("Logo von AutoWallis Pest"));
  assert.ok(deHtml.includes('aria-label="Offizielle Website von AutoWallis Pest öffnen"'));
  assert.equal(deHtml.includes("Website öffnen"), false);
  assert.equal(deHtml.includes("↗"), false);

  assert.equal(await References({ t: hu, locale: "zh" }), null);
  assert.equal(await References({ t: hu, locale: "ko" }), null);
});
