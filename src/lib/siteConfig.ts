const DEFAULT_SITE_URL = "https://skytoon-tower.vercel.app";

export function getSiteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, "");
  }
  return DEFAULT_SITE_URL;
}

export const SITE_NAME = "SkyToon Tower";
export const SITE_TITLE = "SkyToon Tower — Free 3D Cartoon SimTower & Skyscraper Builder";
export const SITE_DESCRIPTION =
  "Build and manage a bustling 3D isometric cartoon skyscraper right in your browser. Design 2D floorplates with malls, offices, hotels, apartments, smart elevator dispatch, escalators, and up to 1,000 live residents.";

export const SITE_KEYWORDS = [
  "SkyToon Tower",
  "SimTower",
  "3D SimTower",
  "skyscraper builder game",
  "tower tycoon game",
  "elevator simulator",
  "browser city builder",
  "isometric 3D web game",
  "free online simulation game",
  "vertical city simulator",
  "卡通摩天大樓遊戲",
  "模擬大樓",
];

export function buildVideoGameJsonLd() {
  const siteUrl = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "VideoGame",
    name: SITE_NAME,
    alternateName: "SkyToon Tower — 3D Cartoon SimTower",
    url: siteUrl,
    image: `${siteUrl}/opengraph-image`,
    description: SITE_DESCRIPTION,
    genre: ["Simulation", "City-building", "Business simulation", "Strategy"],
    playMode: "SinglePlayer",
    applicationCategory: "Game",
    operatingSystem: "Any (Web Browser)",
    inLanguage: ["en", "zh-Hant"],
    isAccessibleForFree: true,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
      availability: "https://schema.org/InStock",
    },
    featureList: [
      "Isometric 3D cartoon skyscraper builder with 2D floorplate zoning",
      "Smart standard, express, and VIP lift dispatch with escalators and queues",
      "Up to 1,000 concurrent animated residents, office workers, shoppers, and hotel guests",
      "Four playable landmark preset towers: HK One IFC, Burj Khalifa, Marina Bay Sands, and Taipei 101",
      "Bilingual English & Traditional Chinese UI with cross-platform cloud saves",
    ],
  };
}
