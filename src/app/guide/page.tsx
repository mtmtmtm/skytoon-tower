import type { Metadata } from "next";
import Link from "next/link";
import { SITE_NAME } from "@/lib/siteConfig";

export const metadata: Metadata = {
  title: "How to Play & Skyscraper Architecture Guide",
  description:
    "Learn how to build a 5-star skyscraper in SkyToon Tower: smart elevator dispatch, mall escalators, 2D floorplate traffic zoning, hotel & office economy, and playable landmark towers.",
  alternates: {
    canonical: "/guide",
  },
};

export default function GuidePage() {
  return (
    <div className="h-dvh overflow-y-auto bg-gradient-to-b from-sky-100 via-white to-indigo-50 text-slate-900 px-5 py-10">
      <article className="max-w-3xl mx-auto space-y-8 bg-white/90 backdrop-blur border border-slate-900/10 rounded-3xl p-6 sm:p-10 shadow-xl">
        <header className="space-y-3 border-b border-slate-200 pb-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-300/80 text-slate-950 text-xs font-extrabold uppercase tracking-wider">
            Free 3D Browser Simulation Game
          </div>
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-slate-950">
            {SITE_NAME} — Gameplay &amp; Skyscraper Architecture Guide
          </h1>
          <p className="text-base text-slate-600 leading-relaxed">
            SkyToon Tower is a free online 3D isometric cartoon SimTower game where you design
            bustling multi-floor skyscrapers, tune smart elevator banks, balance mall, office, and
            hotel economies, and watch up to 1,000 animated people live out their daily routines.
          </p>
          <div className="pt-2">
            <Link
              href="/"
              className="inline-flex items-center justify-center rounded-2xl bg-gradient-to-b from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-white font-extrabold px-5 py-2.5 text-sm shadow-md transition-all"
            >
              Play SkyToon Tower Free Now →
            </Link>
          </div>
        </header>

        <section className="space-y-3">
          <h2 className="text-xl font-black text-slate-950">Core Building &amp; Traffic Systems</h2>
          <ul className="list-disc pl-5 space-y-2 text-sm text-slate-700 leading-relaxed">
            <li>
              <strong>2D Floorplates in 3D Isometric View:</strong> Zone corridors, shopping malls,
              food courts, commercial offices, hotel suites, apartments, basements, and live stages
              across full 2D grid floorplates with organic room-shaped glass facades.
            </li>
            <li>
              <strong>Smart Lift Engineering &amp; Escalators:</strong> Build Standard, Express, and
              VIP elevator shafts, upgrade lift speed and capacity (Lv 1–3), configure rush-hour
              dispatch policies, and connect retail floors with animated 2×1 mall escalators.
            </li>
            <li>
              <strong>1,000-Person Living Ecosystem:</strong> Workers commute in the morning, fill
              food courts at lunch, shop and catch live stage shows in the evening, and return home
              at night — all with realistic queues, mood bubbles, and dynamic weather.
            </li>
            <li>
              <strong>Sector Star Progression:</strong> Grow Hotel, Office, and Mall star ratings
              independently to climb toward a 5-star landmark tower and unlock new heights and VIP
              inspections.
            </li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-black text-slate-950">Playable Real-World Landmarks</h2>
          <p className="text-sm text-slate-700 leading-relaxed">
            Explore four pre-built 10-floor landmark towers directly from the top-bar menu, or start
            from a fresh plot in Tycoon or Sandbox mode:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div className="rounded-2xl border border-slate-200 bg-sky-50/60 p-4">
              <h3 className="font-extrabold text-slate-900">Hong Kong One IFC &amp; ifc mall</h3>
              <p className="text-xs text-slate-600 mt-1">
                High-density waterfront retail podium topped by sleek commercial office decks.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-amber-50/60 p-4">
              <h3 className="font-extrabold text-slate-900">Burj Khalifa</h3>
              <p className="text-xs text-slate-600 mt-1">
                Stepped setback silhouette with express sky-lobby transfers and luxury suites.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-emerald-50/60 p-4">
              <h3 className="font-extrabold text-slate-900">Marina Bay Sands</h3>
              <p className="text-xs text-slate-600 mt-1">
                Multi-tower hotel complex bridged by a signature rooftop SkyPark crown.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-indigo-50/60 p-4">
              <h3 className="font-extrabold text-slate-900">Taipei 101</h3>
              <p className="text-xs text-slate-600 mt-1">
                Pagoda-inspired tiered tower balancing bustling lower malls and upper offices.
              </p>
            </div>
          </div>
        </section>

        <section className="space-y-2 border-t border-slate-200 pt-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <p className="text-xs text-slate-500">
            Supports Desktop &amp; Mobile browsers, English &amp; Traditional Chinese (繁體中文),
            local multi-slot saves, JSON share codes, and Google Cloud Sync.
          </p>
          <Link
            href="/"
            className="shrink-0 inline-flex items-center justify-center rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold px-4 py-2 text-xs"
          >
            Launch {SITE_NAME}
          </Link>
        </section>
      </article>
    </div>
  );
}
