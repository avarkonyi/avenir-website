import Link from "next/link";
import type { Translation } from "@/lib/i18n";
import { getPublicPositions } from "@/lib/db/queries/public-content";
import { getCareerPrivacyNotice } from "@/lib/locale-ui-helpers";
import { localizeCareerField } from "@/lib/homepage-content";
import { Icon } from "./Icon";

type CareerFallbacks = {
  readonly titles?: Readonly<Record<string, string>>;
  readonly locations?: Readonly<Record<string, string>>;
  readonly types?: Readonly<Record<string, string>>;
};

type TranslationWithCareerFallbacks = Translation & {
  readonly careerFallbacks?: CareerFallbacks;
};

export async function Career({
  t,
  locale,
}: {
  t: Translation;
  locale: string;
}) {
  const careerFallbacks = (t as TranslationWithCareerFallbacks).careerFallbacks;
  const privacyNotice = getCareerPrivacyNotice(locale);
  const rows = await getPublicPositions(locale);

  return (
    <section id="career" style={{ padding: "100px 5vw", background: "#fff" }}>
      <div style={{ maxWidth: 1200, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
          <div style={{ width: 40, height: 3, background: "#D1172E" }} />
          <span
            style={{
              fontFamily: "var(--font-head)",
              fontSize: 13,
              letterSpacing: 2.5,
              color: "#D1172E",
              textTransform: "uppercase",
              fontWeight: 600,
            }}
          >
            {t.careerSub}
          </span>
        </div>
        <div className="career-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 60, marginBottom: 52 }}>
          <h2
            style={{
              fontFamily: "var(--font-head)",
              fontWeight: 800,
              fontSize: "clamp(36px, 4vw, 54px)",
              color: "#0B1E3E",
              lineHeight: 1.1,
            }}
          >
            {t.careerTitle}
          </h2>
          <p style={{ color: "var(--avenir-text-muted)", fontSize: 17, lineHeight: 1.7, fontWeight: 300, paddingTop: 8, whiteSpace: "pre-line" }}>
            {t.careerText}
          </p>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(280px, 100%), 1fr))",
            gap: 16,
          }}
        >
          {rows.map((p) => {
            const title = localizeCareerField(locale, p.title, careerFallbacks?.titles) ?? "";
            const location =
              localizeCareerField(locale, p.location, careerFallbacks?.locations) ?? "";
            const type = localizeCareerField(locale, p.type, careerFallbacks?.types) ?? "";
            if (!title) return null;

            return (
            <div key={p.id} className="career-card">
              <div>
                <h3 style={{ fontFamily: "var(--font-head)", fontWeight: 700, fontSize: 20, color: "#0B1E3E", marginBottom: 8 }}>
                  {title}
                </h3>
                <div style={{ display: "flex", gap: 16 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                    <Icon name="pin" size={13} color="#475569" />
                    <span style={{ fontSize: 13, color: "var(--avenir-text-soft)" }}>{location}</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                    <Icon name="clock" size={13} color="#475569" />
                    <span style={{ fontSize: 13, color: "var(--avenir-text-soft)" }}>{type}</span>
                  </div>
                </div>
              </div>
              <a
                href={`mailto:${p.applyEmail}?subject=${encodeURIComponent(`${t.applyBtn} - ${title}`)}`}
                className="career-apply-btn"
              >
                {t.applyBtn}
              </a>
            </div>
            );
          })}
        </div>

        {/* PL-091: HU/EN link their own recruitment privacy notice;
            DE/FR/KO/ZH explicitly label the English destination. */}
        {privacyNotice && (
          <p
            style={{
              marginTop: 24,
              fontSize: 13,
              lineHeight: 1.6,
              color: "var(--avenir-text-soft)",
            }}
          >
            {privacyNotice.before}
            <Link
              href={privacyNotice.href}
              style={{
                color: "#D1172E",
                textDecoration: "underline",
                fontWeight: 500,
              }}
            >
              {privacyNotice.linkLabel}
            </Link>
            {privacyNotice.after}
          </p>
        )}
      </div>
    </section>
  );
}
