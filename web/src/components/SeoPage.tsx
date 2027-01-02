import Link from "next/link";
import { DownloadButton } from "@/components/DownloadButton";
import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";
import { getLatestRelease } from "@/lib/release";
import { faqJsonLd, jsonLdScript, seoPages, type Faq } from "@/lib/seo";

export type SeoSection = { heading: string; paragraphs: string[]; bullets?: string[] };

export async function SeoPage({
  eyebrow,
  title,
  intro,
  sections,
  faqs,
  currentPath,
}: {
  eyebrow: string;
  title: string;
  intro: string;
  sections: SeoSection[];
  faqs: Faq[];
  currentPath: string;
}) {
  const release = await getLatestRelease();
  const related = seoPages.filter((p) => p.path !== currentPath);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(faqJsonLd(faqs)) }}
      />
      <Navbar downloadUrl={release.downloadUrl} />
      <main className="mx-auto max-w-3xl px-5 py-16">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-cyan">{eyebrow}</p>
        <h1 className="mt-3 font-display text-4xl font-bold tracking-tight">{title}</h1>
        <p className="mt-5 text-lg leading-relaxed text-muted">{intro}</p>

        <div className="mt-8 flex flex-col gap-3">
          <DownloadButton release={release} />
          <p className="text-sm text-muted">
            40 free credits · No card required · Then $5 pay-as-you-go or $15/month Pro. No auto-charge.
          </p>
        </div>

        {sections.map((s) => (
          <section key={s.heading} className="mt-12">
            <h2 className="font-display text-2xl font-semibold tracking-tight">{s.heading}</h2>
            {s.paragraphs.map((p) => (
              <p key={p.slice(0, 40)} className="mt-4 leading-relaxed text-muted">
                {p}
              </p>
            ))}
            {s.bullets && (
              <ul className="mt-4 list-disc space-y-2 pl-5 leading-relaxed text-muted">
                {s.bullets.map((b) => (
                  <li key={b.slice(0, 40)}>{b}</li>
                ))}
              </ul>
            )}
          </section>
        ))}

        <section className="mt-14">
          <h2 className="font-display text-2xl font-semibold tracking-tight">Questions, answered</h2>
          <div className="mt-6 flex flex-col gap-3">
            {faqs.map((f) => (
              <details key={f.q} className="group rounded-2xl border border-line bg-panel/60 px-6 py-4 open:border-cyan/30">
                <summary className="flex cursor-pointer items-center justify-between gap-4 font-display font-semibold">
                  {f.q}
                  <span className="faq-icon text-2xl leading-none text-cyan transition-transform">+</span>
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="mt-14 rounded-3xl border border-line bg-panel/60 px-6 py-10 text-center">
          <h2 className="font-display text-2xl font-bold tracking-tight">Try it on a practice call first</h2>
          <p className="mx-auto mt-3 max-w-xl text-muted">
            Download Ai.Intvra free, use your 40 free credits on a practice interview, and only pay if it earns it.
          </p>
          <div className="mt-6 flex justify-center">
            <DownloadButton release={release} />
          </div>
        </section>

        <nav aria-label="Related pages" className="mt-14">
          <h2 className="font-display text-lg font-semibold">Keep reading</h2>
          <ul className="mt-4 space-y-2 text-muted">
            {related.map((p) => (
              <li key={p.path}>
                <Link href={p.path} className="text-cyan hover:underline">
                  {p.label}
                </Link>
              </li>
            ))}
            <li>
              <Link href="/guide" className="text-cyan hover:underline">
                How to use the overlay
              </Link>
            </li>
          </ul>
        </nav>
      </main>
      <Footer />
    </>
  );
}
