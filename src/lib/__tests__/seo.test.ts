import { afterEach, describe, expect, it } from "vitest";
import manifest from "@/app/manifest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { buildVideoGameJsonLd, getSiteUrl } from "@/lib/siteConfig";

describe("Search Engine & SEO configuration", () => {
  const prevSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;

  afterEach(() => {
    if (prevSiteUrl === undefined) {
      delete process.env.NEXT_PUBLIC_SITE_URL;
    } else {
      process.env.NEXT_PUBLIC_SITE_URL = prevSiteUrl;
    }
  });

  it("resolves canonical site URL with safe default and strips trailing slashes", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    expect(getSiteUrl()).toBe("https://skytoon-tower.vercel.app");

    process.env.NEXT_PUBLIC_SITE_URL = "https://play.skytoontower.com///";
    expect(getSiteUrl()).toBe("https://play.skytoontower.com");

    process.env.NEXT_PUBLIC_SITE_URL = "javascript:alert(1)";
    expect(getSiteUrl()).toBe("https://skytoon-tower.vercel.app");
  });

  it("generates robots.txt allowing game & guide while blocking /api/", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    const cfg = robots();
    expect(cfg.sitemap).toBe("https://skytoon-tower.vercel.app/sitemap.xml");
    const rules = Array.isArray(cfg.rules) ? cfg.rules : [cfg.rules];
    expect(rules[0]?.userAgent).toBe("*");
    expect(rules[0]?.allow).toContain("/");
    expect(rules[0]?.disallow).toContain("/api/");
  });

  it("generates sitemap.xml containing root and /guide entries", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    const entries = sitemap();
    const urls = entries.map((e) => e.url);
    expect(urls).toContain("https://skytoon-tower.vercel.app");
    expect(urls).toContain("https://skytoon-tower.vercel.app/guide");
  });

  it("generates a valid PWA web manifest and Schema.org VideoGame JSON-LD", () => {
    const webManifest = manifest();
    expect(webManifest.start_url).toBe("/");
    expect(webManifest.icons?.length).toBeGreaterThanOrEqual(2);

    const jsonLd = buildVideoGameJsonLd();
    expect(jsonLd["@context"]).toBe("https://schema.org");
    expect(jsonLd["@type"]).toBe("VideoGame");
    expect(jsonLd.isAccessibleForFree).toBe(true);
    expect(jsonLd.offers.price).toBe("0");
    expect(jsonLd.image).toBe("https://skytoon-tower.vercel.app/opengraph-image");
  });
});
