# SkyToon Tower

A bird's-eye isometric **3D cartoon SimTower** web game with full **10×10 2D floorplates**, walkable corridors, floor-slice cutaway inspection, single-car lift banks, physical FIFO lift queues, Star-gated landmarks, and VIP inspections — built with **Next.js**, **React Three Fiber (Three.js)**, **Zustand**, **Tailwind CSS**, and **Vitest**.

Design, expand, and optimize a bustling miniature skyscraper from underground basement car parks (`B2`–`B1`) all the way up to 16-story sky lobbies, cinemas, boutique hotels, and rooftop helipads — while laying out 2D hallways, tuning rush-hour elevator banks, and keeping every tenant smiling.

---

## What's New in v3.0

- **Star-Gated Landmark Rooms (`2★`–`4★`, or Free in Sandbox)**
  - **Security Hub (`2★`, `2×2`)**: Calms lift queues within 1 floor (`-45%` stress) and grants `+6%` `security_calm` room synergy.
  - **Hotel Suite (`2★`, `2×2`)**: Lucrative evening check-ins and morning check-outs that thrive on quiet outer-wall views.
  - **Sky Cinema (`3★`, `3×2`)**: Scheduled `13:00` / `17:30` / `20:30` showtimes generating dramatic rush bursts and `$320` tickets.
  - **Rooftop Helipad (`4★`, `3×3`)**: Lands cartoon helicopters carrying wealthy VIPs straight to upper floors (`$650` per landing).
- **VIP Star Inspections**: Summon a VIP Inspector to ride your lift network, measure wait times against star thresholds, and earn star upgrades and cash awards.
- **Comic Ink Outlines & Full-Tower Glass Facade**: Stylized toon outlines and a reflective full-tower glass curtain wall when viewing the whole skyscraper, paired with crisp interior cutaway slicing (`C`).
- **Clickable Commuter Inspector**: Click any 3D commuter or VIP directly in the scene to inspect their role, destination, stress, wait time, and active route.
- **Multi-Slot Saves, Auto-Save & Share Codes**: Manage 3 manual slots (`slot-1`–`slot-3`) plus 60-second automatic `autosave`, export/import JSON tower share codes, migrate legacy v2/v3 saves automatically, and recover safely from WebGL errors via the built-in 3D Scene Error Boundary.
- **Audio controls** let you adjust master volume, music, ambience and effects. Music changes with the time of day. Occupied offices, walking pedestrians, shoppers, parking traffic and moving lifts drive the soundscape. Click or tap the game to start audio.
- **Cloud recovery** loads the newest save for a signed-in player using durable storage. If recovery fails or another tab updates the autosave, open **Saves → Cloud** to load the latest tower or save your current work in a separate slot. The current tab also keeps a backup before sign-in or checkout.
- **Traffic contracts** track continuous performance in game minutes. Keep all rooms connected for two hours with 20 people, or serve 15 visitors and then maintain 82% efficiency with at least 15 people for 90 minutes.

---

## Core Features

- **Full 10×10 2D Floorplates & Walkable Corridors**
  - Every floor is a real `10×10` 2D grid (`col × row`) where multi-tile rooms connect to walkable **Corridors**, **Lobbies / Sky Lobbies**, **Escalators/Stairs**, and **Lift Wells**.
  - Commuters navigate 2D corridors around corners, enter rooms from their door-facing side, and transfer between vertical cores across floors.
- **Interactive Floor-Slice Cutaway (`Q` / `E` / `C`)**
  - Slice straight into any floor (`B2` to `16F`) to inspect interior furniture, corridor layouts, and live elevator queues — or toggle Full Tower glass-facade view at any time.
  - Dynamic day/night sky lighting, rolling basement vehicles, and instant camera presets (`Iso Right`, `Iso Left`, `Front`, `Bird's-Eye`).
- **Single-Car 10-Pax Lift Wells, Coordinated Lift Banks & Sky Lobby Express Stops**
  - Each `1×1` lift well houses **strictly one 10-person lift car** — **Standard Lift Well** (10 pax, all-floor stops) or **Express Lift Well** (10 pax, high-speed trunk stopping at Basement, Ground Lobby, every 5F, top floor, and any player-built **Sky Lobby**).
  - Adjacent wells of the same type automatically coordinate as a **Lift Bank** (`Bank A`, `Bank B`…), sharing hall calls with **True SCAN intermediate pickups**, **Auto Rush-Hour Scheduling**, **Served Floor Zone Filters** (`All` / `Low` / `High` / `Odd` / `Even`), and one-click **Sync to Bank**.
- **Factorio-Style Tower Efficiency, Power Grid, 2D Synergies & Blueprints**
  - **Power & HVAC Grid (`utility`, `2×2`, `+60 kW`)**: Keep Power Satisfaction at `100%` to prevent brownouts that slow lifts and reduce rent efficiency.
  - **2D Spatial Synergies**: Outer-wall Window View (`+12%`), Food/Mall Amenity Boost (`+10%`), Security Calm (`+6%`), and Residential/Hotel noise isolation.
  - **Blueprints & Fast Authoring**: Rotate rooms (`R`), Clone an entire 10×10 floor up one story (`Clone ↑`), Undo (`Ctrl+Z`), and jump straight to jammed lifts (`B`).
  - **Live Telemetry & Management Contracts**: Track **Tower Efficiency Grade (`S`–`D`)**, live `pax/h` throughput, 24h Wait & Throughput sparklines, and bonus-paying Engineering Management Contracts.
- **Physical FIFO Lift Queues & Full-Car Capacity**
  - Passengers queue at a connected landing, then walk to their assigned door. Neighbouring cars can help when both stops connect to the route. A standard car starts with 10 seats and reaches 20 with both upgrades and Smart Dispatch.
- **Bilingual UI (`EN` / `繁體中文`) & Zero-Dependency Web Audio**
  - One-click language switching across the HUD, modals, tooltips, inspector, and notifications.

---

## Tower Management

Press **M** or choose **Tower Management** in the mobile menu. The simulation keeps running while you plan. Use **Pause** in the header to inspect a queue or consider a lease without advancing the clock.

- **People & leases** covers residents, commercial tenants, staff and finance.
- **Transport** covers lift service, parking and connections to other buildings.
- **Hong Kong** shows upcoming events and the Harbour Post. Protect basement parking before a black rainstorm, run a relief shuttle during a typhoon or strike, or host an event to fill your shops. A clear north view earns a connected, occupied apartment an extra $120 each midnight.
- **Challenges** contains scenarios, weekly challenges, achievements and tower history. A five-star tower or a sandbox tower can reach floor 50.

The extra management fields are optional in v4 saves. Older towers start with default settings. Management actions are unavailable during a gallery visit.

## Controls & Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `M` | Open Tower Management |
| `E` / `PageUp` / `↑` | Step active floor **Up** 1 floor |
| `Q` / `PageDown` / `↓` | Step active floor **Down** 1 floor |
| `C` | Toggle **Floor Slice Cutaway** vs Full Tower Glass Facade |
| `Space` | Pause / Resume (`1x`) |
| `Esc` | Switch to Select tool & clear selection / close active modal |
| `1` | Select tool (click rooms, lifts, or commuters) |
| `2` – `9` | Build: Corridor (`2`), Lobby (`3`), Car Park (`4`), Mall (`5`), Food Court (`6`), Commercial (`7`), Residential (`8`), Stairs (`9`) |
| `0` / `-` / `U` | Build: Standard Lift Well (`0`), Express Lift Well (`-`), Power & HVAC Plant (`U`) |
| `X` or `Delete` | Demolish tool |
| `H` | Cycle Heatmap Overlay (`None` → `Traffic` → `Satisfaction` → `Zones`) |
| `R` | Rotate room while building (`3×2` ↔ `2×3`) / Reset camera in Select mode |
| `Ctrl+Z` | Undo last build, demolish, or floor clone |
| `B` | Jump straight to the worst traffic bottleneck |
| `T` | Toggle Traffic & Efficiency Dashboard |

---

## Local Development

### Prerequisites
- Node.js 20+ and npm

### Commands

```bash
# Install locked dependencies
npm ci

# Start development server (http://localhost:3000)
npm run dev

# Run TypeScript type check
npm run typecheck

# Run Vitest simulation & audio test suite
npm test

# Create production build
npm run build

# Start production server
npm start
```

---

## 1-Click Vercel Deployment

SkyToon Tower is a standard client-rendered Next.js App Router project with zero required environment variables or backend databases (save slots live locally in browser `localStorage`).

1. Push this repository to GitHub, GitLab, or Bitbucket.
2. Import the repository in [Vercel](https://vercel.com/new) (Framework Preset: **Next.js**).
3. Keep the default build command (`npm run build`) and output settings, then click **Deploy**.
4. Or deploy directly from the terminal with the Vercel CLI:

```bash
npx vercel --prod
```

## Save Compatibility & Share Codes

SkyToon Tower v3.0 uses save format **v4** across multi-slot storage (`slot-1`, `slot-2`, `slot-3`, and 60-second `autosave`). `slot-1` remains mapped to `skytoon_tower_save_v2` for backwards compatibility, and v2/v3 saves are automatically validated and migrated on load (including upgrading legacy lift capacities to 10-pax single-car wells). You can also export or import any tower as a portable JSON share code from the Save/Load modal or the 3D Error Boundary emergency backup button.

## Verification

`npm test` covers placement and overlap, star-gating, security synergy, express Sky Lobby stops, VIP inspections, corridor connectivity and routing, lift-door landings, single-car capacity, FIFO boarding, pause behavior, multi-slot persistence & migration, and procedural Web Audio synthesis. Run `npm run typecheck` and `npm run build` before deploying.
