# spacetime-pathfinding

> A research/study project exploring [SpacetimeDB](https://spacetimedb.com) as a real-time game backend — A* pathfinding computed server-side in Rust/WASM, with live state sync to a React + Canvas client.

![demo](https://img.shields.io/badge/status-study%20project-blue)

---

## What it does

- A **20×20 tile map** with border walls and interior obstacles is managed entirely inside the database
- Click any floor tile → the server runs **A\*** to find the shortest path, avoiding all walls
- The player advances **one tile every 200 ms** via SpacetimeDB's scheduled reducers
- Every connected client sees movement in **real-time** through SpacetimeDB's subscription model
- The client animates the player **continuously** along the full path (no per-tick pauses) using a sprite sheet

## Demo
[Online Game](https://spacetimedb-path-finder.pages.dev/)

## Stack

| Layer | Tech |
|---|---|
| Database / backend | [SpacetimeDB](https://spacetimedb.com) |
| Server module | Rust → WASM |
| Pathfinding | A\* (Manhattan heuristic, 4-directional) |
| Client | React + TypeScript + Vite |
| Rendering | HTML Canvas |

## Architecture

```
Click on canvas
      │
      ▼
movePlayerTo(x, y)          ← SpacetimeDB reducer call
      │
      ▼
A* runs in Rust/WASM         ← server computes full path
      │
      ▼
PlayerPath table updated     ← client subscribes, starts animating
      │
      ▼
MoveTick scheduled every 200ms ← server advances Player.x/y
      │
      ▼
All clients sync in real-time  ← SpacetimeDB pushes diffs
```

### Server tables

| Table | Description |
|---|---|
| `map_config` | Singleton — map dimensions |
| `map_tile` | One row per tile (`x`, `y`, `walkable`) |
| `player` | One row per connected client (`identity`, `x`, `y`) |
| `player_path` | Full A\* result for each player (`Vec<Position>`) |
| `move_tick` | Scheduled — fires every 200 ms to advance the player |

## Getting started

### Prerequisites

- [SpacetimeDB CLI](https://spacetimedb.com/install)
- Rust toolchain (`rustup`) with `wasm32-unknown-unknown` target
- Node.js 22 (`nvm use 22`)

### 1. Start SpacetimeDB locally

```bash
spacetime start
```

### 2. Publish the server module

```bash
spacetime publish spacetime-pathfinding \
  --server local \
  --module-path server \
  --clear-database -y
```

### 3. Regenerate TypeScript bindings (after any server changes)

```bash
spacetime generate \
  --lang typescript \
  --out-dir client/src/module_bindings \
  --module-path server
```

### 4. Start the client

```bash
cd client
npm install
npm run dev
# → http://localhost:5173
```

## Project structure

```
spacetime-pathfinding/
├── server/
│   ├── src/lib.rs          # Rust module: tables, reducers, A*
│   └── Cargo.toml
└── client/
    ├── src/
    │   ├── App.tsx          # SpacetimeDBProvider setup
    │   ├── GameCanvas.tsx   # Canvas renderer, sprite animation, click handler
    │   └── module_bindings/ # Generated — run spacetime generate to update
    └── public/
        └── player.png       # Sprite sheet (32×32 frames, 4 directions × 3 walk frames)
```

## Sprite sheet format

`player.png` — 4 rows × 3 columns of 32×32 px frames:

```
Row 0 → walk DOWN
Row 1 → walk LEFT
Row 2 → walk RIGHT
Row 3 → walk UP
```

## Notes

- This is a **learning project** — not intended for production use
- The server module runs in a WASM sandbox inside SpacetimeDB, so no filesystem, network, or non-deterministic code is allowed in reducers
- SpacetimeDB v2.0.x SDK is used (`spacetimedb = "2.0.5"` on the server, `^2.0.4` on the client)
