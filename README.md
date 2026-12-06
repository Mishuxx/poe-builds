# PoE Build Atlas (Path of Exile 1)

Interactive Path of Exile 1 web app combining live data from **GGG Official Ladder**, **poe.ninja**, **poe.watch**, **pobb.in**, and **GGG Passive Skill Tree**.

## Features

- **Ascendancy Meta (`/`)**: Live GGG official ladder breakdown by ascendancy & base class, top characters, filters, and links to `poe.ninja/poe1/builds`.
- **Uniques & Gems Prices (`/uniques`, `/gems`)**: Side-by-side price comparison between `poe.ninja` and `poe.watch`, 7-day trends, link/level/corrupted filters, and **Instant Buyout** official PoE Trade links.
- **DPS Calculator & Interactive Build Advisor (`/calculator`)**:
  - Import builds directly from **Path of Building**, **pobb.in**, **pastebin**, or **poe.ninja/pob**.
  - Level-calibrated upgrade suggestions (Early Campaign, Late Campaign, Early Maps, Endgame) with an interactive **PoE Trade Search Builder** (item category, max req level, links, socket colors, mods, and **Instant Buyout**).
  - **Interactive Passive Skill Tree Map & Next-Levels Node Path Planner** computed via BFS on GGG's official `skilltree-export` graph.
  - Full manual PoE 1 DPS calculator with presets, conversions, crits, enemy mitigation, upgrade sensitivity, and A/B baseline comparison.
- **Build Cost List (`/list`)**: Persistent Chaos/Divine cost estimator for saved items.
- **Bilingual UI**: Spanish / English toggle.

## Running Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Environment Variables (Optional)

- `POE_USER_AGENT`: Custom `User-Agent` header for requests to GGG / `pobb.in`.
