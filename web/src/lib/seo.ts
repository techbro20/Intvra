import type { Metadata } from "next";
import { site } from "@/lib/site";

/**
 * Single source of truth for indexable pages. The sitemap and internal-link
 * blocks read from here, so a new SEO page only needs one entry in this list
 * (plus its route folder) to be included everywhere.
 */
export const seoPages = [
  { path: "/best-ai-interview-assistant-windows", label: "Best AI interview assistant for Windows" },
  { path: "/ai-interview-assistant-pricing", label: "AI interview assistant pricing" },
  { path: "/micro1-interview-help", label: "micro1 interview help" },
  { path: "/ai-interview-assistant-for-remote-jobs", label: "AI interview assistant for remote jobs" },
  { path: "/tell-me-about-yourself-ai-answer", label: "\u201CTell me about yourself\u201D AI answer" },
] as const;

export type Faq = { q: string; a: string };

export function pageMetadata(title: string, description: string, path: string): Metadata {
  const url = `${site.url}${path}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      url,
      siteName: site.name,
      title: `${title} · ${site.name}`,
      description,
      images: [{ url: "/og-image.jpg", width: 1200, height: 630, alt: site.name }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} · ${site.name}`,
      description,
      images: ["/og-image.jpg"],
    },
  };
}

export function faqJsonLd(faqs: Faq[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}

export function softwareJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: site.name,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Windows 10, Windows 11",
    url: site.url,
    description: site.description,
    offers: [
      { "@type": "Offer", name: "Free", price: "0", priceCurrency: "USD", description: "40 free credits, no card required" },
      { "@type": "Offer", name: "Pay as you go", price: "5", priceCurrency: "USD", description: "150 credits, credits never expire, no subscription" },
      { "@type": "Offer", name: "Pro", price: "15", priceCurrency: "USD", description: "700 credits every 30 days, no auto-charge" },
      { "@type": "Offer", name: "Lifetime", price: "200", priceCurrency: "USD", description: "One-time payment, unlimited with your own API key" },
    ],
  };
}

export function organizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${site.url}/#organization`,
        name: site.name,
        url: site.url,
        logo: `${site.url}/icon.png`,
        email: site.email,
        sameAs: [
          "https://www.instagram.com/ai_intvra/",
          "https://x.com/ai_intvra",
          "https://www.tiktok.com/@workfrmhom3",
        ],
      },
      {
        "@type": "WebSite",
        "@id": `${site.url}/#website`,
        name: site.name,
        url: site.url,
        publisher: { "@id": `${site.url}/#organization` },
      },
    ],
  };
}

/** Render helper: <script type="application/ld+json"> with escaped JSON. */
export function jsonLdScript(data: unknown) {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
