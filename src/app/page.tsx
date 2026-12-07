import Link from "next/link";
import { GameRoot } from "@/components/GameRoot";

export default function HomePage() {
  return (
    <main className="w-screen h-dvh overflow-hidden">
      {/* Semantic game overview for search engine crawlers & assistive technologies */}
      <section className="sr-only" aria-label="About SkyToon Tower">
        <h1>SkyToon Tower — Free 3D Cartoon SimTower &amp; Skyscraper Builder</h1>
        <p>
          SkyToon Tower is a free browser-based 3D isometric cartoon skyscraper simulation game
          inspired by SimTower. Design multi-floor 2D floorplates with basement car parks, shopping
          malls, food courts, commercial offices, luxury hotel suites, residential apartments,
          mall escalators, and smart standard, express, and VIP elevator shafts.
        </p>
        <p>
          Simulate up to 1,000 live animated residents, office commuters, shoppers, and guests with
          realistic daily rush-hour schedules, lift queue engineering, star progression, and four
          playable real-world landmarks: Hong Kong One IFC, Burj Khalifa, Marina Bay Sands, and
          Taipei 101.
        </p>
        <nav aria-label="Game Guide">
          <Link href="/guide">Read the SkyToon Tower Architecture &amp; Gameplay Guide</Link>
        </nav>
      </section>

      <noscript>
        <div className="p-6 max-w-2xl mx-auto text-slate-900 bg-sky-100 rounded-2xl m-4">
          <h2 className="text-xl font-bold mb-2">SkyToon Tower requires JavaScript &amp; WebGL</h2>
          <p className="mb-3">
            Enable JavaScript in your browser to play SkyToon Tower — the free 3D cartoon SimTower
            skyscraper builder.
          </p>
          <a href="/guide" className="underline font-semibold">
            View the SkyToon Tower Guide
          </a>
        </div>
      </noscript>

      <GameRoot />
    </main>
  );
}
