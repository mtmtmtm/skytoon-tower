# SkyToon Tower

A bird's-eye isometric **3D cartoon SimTower** web game with full **10×10 2D floorplates**, walkable corridors, floor-slice cutaway inspection, single-car lift banks, and physical FIFO lift queues — built with **Next.js**, **React Three Fiber (Three.js)**, **Zustand**, **Tailwind CSS**, and **Vitest**.

Design, expand, and optimize a bustling miniature skyscraper from underground basement car parks (`B2`–`B1`) all the way up to 16-story commercial and residential sky-lobbies — while laying out 2D hallways, managing rush-hour elevator queues, and keeping every tenant smiling.

---

## Features

- **Full 10×10 2D Floorplates & Walkable Corridors**
  - Every floor is a real `10×10` 2D grid (`col × row`) where multi-tile rooms (`2×2` Car Parks, Mall Shops, & Cafes; `3×2` Commercial Offices & Residential Condos) connect to walkable **Corridors**, **Lobbies**, **Escalators/Stairs**, and **Lift Wells**.
  - Commuters navigate 2D corridors around corners, enter rooms from their door-facing side, and transfer between vertical cores across floors.
- **Interactive Floor-Slice Cutaway (`Q` / `E` / `C`)**
  - Slice straight into any floor (`B2` to `16F`) to inspect interior furniture, corridor layouts, and live elevator queues — or toggle Full Tower cutaway view at any time.
  - Stylized bird's-eye 3D cartoon dollhouse with animated miniature commuters, rolling basement vehicles, dynamic day/night sky lighting, and instant camera presets (`Iso Right`, `Iso Left`, `Front`, `Bird's-Eye`).
- **Strictly Single-Car Lift Wells & Side-by-Side Lift Banks**
  - Each `1×1` lift well houses **strictly one lift car** — **Standard Lift Well** (6 pax, all-floor stops) or **Express Lift Well** (10 pax, high-speed service to Basement, Ground Lobby, every 5F Sky Lobby, and top floor).
  - Build multiple lift wells side-by-side along a corridor to form high-capacity **lift banks**, extend shafts `Up` / `Down`, and configure dispatch policies: **Balanced**, **Morning Up-Peak**, **Evening Down-Peak**, and **Mall & Parking Shuttle**.
- **Physical FIFO Lift Queues & Full-Car Capacity**
  - When crowds gather at a lift well, commuters form a visible, spaced **FIFO lineup** along the corridor/lobby outside the lift doors.
  - When a lift car hits capacity (`FULL`), it boards strictly up to `car.capacity` in first-in-first-out order, leaves overflow commuters visibly frustrated in line, shuffles remaining waiters forward, and returns on the next trip to pick them up.
- **Complete Vertical Ecosystem**
  - **Basement Car Park (`B1`–`B2`, `2×2`)**: Underground 4-car parking bays with animated arriving/leaving cars that drive down the ramp and bring commuters/shoppers into your tower.
  - **Mall Boutiques & Cafe / Food Court (`2×2`)**: Vibrant retail and lunchtime magnets that earn per-visitor revenue and boost tower satisfaction.
  - **Commercial Offices (`3×2`)**: High-rent workplaces driving intense morning & evening rush waves.
  - **Residential Condos (`3×2`)**: Cozy upper-floor apartments with steady daily rent and evening traffic.
  - **Corridors, Lobby / Sky Lobby & Escalators / Stairs (`1×1`)**: Walkable hallways, queue zones, and zero-wait adjacent-floor links.
- **Traffic & Satisfaction Heatmaps + Analytics Dashboard**
  - Toggle live overlays (`Traffic`, `Satisfaction`, `Zones`) directly on the 3D tower and monitor per-floor queue lengths, wait times, full-lift rejections, congestion, cashflow, and `1★`–`5★` star progression in the Traffic Dashboard.
- **Bilingual UI (`EN` / `繁體中文`) & Procedural Cartoon SFX**
  - One-click language switching across the HUD, tooltips, inspector, and notifications.
  - Zero-dependency Web Audio API cartoon sound synthesizer (marimba build pops, throttled elevator chimes & crowd boops, coin sparkles, star-up fanfare, and mute toggle).
- **Save / Load & Sandbox Mode**
  - Instant `localStorage` persistence for 2D floorplates and single-car lift banks, pre-built Demo Tower & Fresh Tower presets, and a free-build Sandbox toggle.

---

## Controls & Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `E` / `PageUp` / `↑` | Step active floor **Up** 1 floor |
| `Q` / `PageDown` / `↓` | Step active floor **Down** 1 floor |
| `C` | Toggle **Floor Slice Cutaway** vs Full Tower view |
| `Space` | Pause / Resume (`1x`) |
| `Esc` | Switch to Select tool & clear selection / close Help |
| `1` | Select tool |
| `2` – `9` | Build: Corridor (`2`), Lobby (`3`), Car Park (`4`), Mall (`5`), Food Court (`6`), Commercial (`7`), Residential (`8`), Stairs (`9`) |
| `0` / `-` | Build: Standard Lift Well (`0`), Express Lift Well (`-`) |
| `X` or `Delete` | Demolish tool |
| `H` | Cycle Heatmap Overlay (`None` → `Traffic` → `Satisfaction` → `Zones`) |
| `R` | Reset camera to Isometric Right view |
| `T` | Toggle Traffic Dashboard |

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

# Run Vitest simulation test suite
npm test

# Create production build
npm run build

# Start production server
npm start
```

---

## 1-Click Vercel Deployment

SkyToon Tower is a standard client-rendered Next.js App Router project with zero required environment variables or backend databases (save data is stored locally in the browser).

1. Push this repository to GitHub, GitLab, or Bitbucket.
2. Import the repository in [Vercel](https://vercel.com/new) (Framework Preset: **Next.js**).
3. Keep the default build command (`npm run build`) and output settings, then click **Deploy**.
4. Or deploy directly from the terminal with the Vercel CLI:

```bash
npx vercel --prod
```

## Save compatibility

The 10 × 10 floorplate uses save format v2 (`skytoon_tower_save_v2`). Older one-dimensional saves remain in browser storage but are not loaded into this layout. Save and load preserve tower construction, funds, day, stars, and dispatch policies; commuters and parked vehicles are regenerated rather than restored mid-trip.

## Verification

`npm test` covers placement and overlap, corridor connectivity and routing, lift-door landings, express stops, single-car capacity, FIFO boarding and return trips, pause behavior, and save integrity. Run `npm run typecheck` and `npm run build` before deploying.
