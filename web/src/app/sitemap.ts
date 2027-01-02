import type { MetadataRoute } from "next";
import { seoPages } from "@/lib/seo";
import { site } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  // Indexable pages only. /unsubscribe is intentionally excluded.
  // New SEO pages are picked up automatically from seoPages in @/lib/seo.
  const paths = ["", "/guide", "/contact", "/privacy", "/terms", ...seoPages.map((p) => p.path)];
  return paths.map((path) => ({
    url: `${site.url}${path}`,
    lastModified: new Date(),
  }));
}
