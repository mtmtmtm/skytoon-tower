# SkyToon Tower

A bird's-eye isometric **3D cartoon SimTower** web game built with **Next.js**, **React Three Fiber (Three.js)**, **Zustand**, **Tailwind CSS**, and **Vitest**.

Design, expand, and optimize a bustling miniature skyscraper from underground car parks all the way up to 20-story commercial and residential sky-lobbies — while managing rush-hour elevator traffic and keeping every tenant smiling.

---

## Features

- **Bird's-Eye 3D Cartoon Isometric Dollhouse**
  - Open cutaway diorama view with stylized toon-shaded rooms, animated miniature commuters, rolling vehicles, dynamic day/night sky lighting, and instant camera presets (`Iso Right`, `Iso Left`, `Front`, `Bird's-Eye`).
- **Complete Vertical Ecosystem**
  - **Basement Car Park (`B1`–`B3`)**: Underground parking bays with animated arriving/leaving cars that bring extra shoppers and commuters while earning parking fees.
  - **Mall Boutiques & Cafe / Food Court**: Vibrant retail and lunchtime magnets that earn per-visitor revenue and lift tower satisfaction.
  - **Commercial Offices**: High-rent workplaces driving intense 8–10 AM and 5–7 PM rush waves.
  - **Residential Condos**: Cozy upper-floor homes providing steady daily rent and evening traffic.
  - **Lobby / Sky Lobby & Escalators / Stairs**: Transfer hubs and zero-wait adjacent-floor links.
- **Smart Lift Dispatch & Vertical Transit**
  - **Standard Lifts** (up to 2 cabins, all-floor stops) and **Express Lifts** (up to 3 high-speed cabins serving Basement, Ground Lobby, every 5F Sky Lobby, and top floor).
  - Live shaft extensions (`Up` / `Down`), multi-car cabin upgrades, and configurable dispatch policies: **Balanced**, **Morning Up-Peak**, **Evening Down-Peak**, and **Mall & Parking Shuttle**.
- **Traffic & Satisfaction Heatmaps + Analytics Dashboard**
  - Toggle live overlays (`Traffic`, `Satisfaction`, `Zones`) directly on the 3D tower and monitor per-floor wait times, congestion, cashflow, and 1★–5★ star progression in the Traffic Dashboard.
- **Bilingual UI (`EN` / `繁體中文`) & Procedural Cartoon SFX**
  - One-click language switching across the HUD, tooltips, inspector, and notifications.
  - Zero-dependency Web Audio API cartoon sound synthesizer (marimba build pops, throttled elevator chimes, coin sparkles, star-up fanfare, and mute toggle).
- **Save / Load & Sandbox Mode**
  - Instant `localStorage` persistence, pre-built Demo Tower & Fresh Tower presets, and a free-build Sandbox toggle.

---

## Controls & Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `Space` | Pause / Resume (`1x`) |
| `Esc` | Switch to Select tool & clear selection / close Help |
| `1` | Select tool |
| `2` – `8` | Build: Lobby (`2`), Car Park (`3`), Mall (`4`), Food Court (`5`), Commercial (`6`), Residential (`7`), Stairs (`8`) |
| `9` / `0` | Build: Standard Lift (`9`), Express Lift (`0`) |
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
# Install dependencies
npm install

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
