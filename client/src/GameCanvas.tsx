import { useEffect, useRef } from 'react'
import { useTable, useReducer, useSpacetimeDB } from 'spacetimedb/react'
import { tables, reducers } from './module_bindings'
import type { MapTile, Player, PlayerPath, Position } from './module_bindings/types'
import { spriteUrl } from './CharacterSelect'

const TILE_SIZE = 48
const MAP_W = 20
const MAP_H = 20
const CANVAS_W = MAP_W * TILE_SIZE
const CANVAS_H = MAP_H * TILE_SIZE
const MS_PER_STEP = 200 // must match server tick interval

// Colors
const COLOR_WALL = '#1e2a3a'
const COLOR_FLOOR = '#d4c5a9'
const COLOR_GRID = '#c4b599'
const COLOR_PATH = 'rgba(80, 160, 255, 0.55)'
const COLOR_PATH_STROKE = 'rgba(40, 120, 220, 0.8)'

// ---------------------------------------------------------------------------
// Full-path animation (avoids per-tick pauses)
// ---------------------------------------------------------------------------

type PathAnim = {
  // waypoints[0] = position when path started, waypoints[1..] = path steps
  waypoints: Array<{ x: number; y: number }>
  startTime: number
}

function getPathPosition(anim: PathAnim, now: number): { x: number; y: number } {
  const elapsed = now - anim.startTime
  const stepFloat = elapsed / MS_PER_STEP
  const stepIdx = Math.floor(stepFloat)

  if (stepIdx >= anim.waypoints.length - 1) {
    return anim.waypoints[anim.waypoints.length - 1]
  }

  // Linear — constant velocity keeps movement seamless across tile boundaries
  const t = stepFloat - stepIdx
  const from = anim.waypoints[stepIdx]
  const to = anim.waypoints[stepIdx + 1]
  return {
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t,
  }
}

// ---------------------------------------------------------------------------
// Sprite sheet
// ---------------------------------------------------------------------------

// Row index per direction (matches sprite sheet layout)
const DIR_DOWN  = 0
const DIR_LEFT  = 1
const DIR_RIGHT = 2
const DIR_UP    = 3

type PlayerState = { dir: number; prevX: number; prevY: number }

// Pegador (tagger) indicator colors
const COLOR_TAGGER_BORDER = '#ff3333'
const COLOR_TAGGER_GLOW   = 'rgba(255, 50, 50, 0.5)'

function drawSprite(
  ctx: CanvasRenderingContext2D,
  sprite: HTMLImageElement | null,
  x: number,   // fractional tile coordinate
  y: number,
  dir: number,
  frame: number,
  isMe: boolean,
  name: string,
  isTagger: boolean,
) {
  const dx = x * TILE_SIZE
  const dy = y * TILE_SIZE

  // Pegador: pulsing red glow border around the tile
  if (isTagger) {
    const pulse = 0.6 + 0.4 * Math.sin(performance.now() / 200)
    ctx.save()
    ctx.shadowColor = COLOR_TAGGER_GLOW
    ctx.shadowBlur = 10 * pulse
    ctx.strokeStyle = COLOR_TAGGER_BORDER
    ctx.lineWidth = 3
    ctx.strokeRect(dx + 2, dy + 2, TILE_SIZE - 4, TILE_SIZE - 4)
    ctx.restore()
  }

  // Shadow ellipse
  ctx.beginPath()
  ctx.ellipse(dx + TILE_SIZE / 2, dy + TILE_SIZE * 0.9, TILE_SIZE * 0.28, TILE_SIZE * 0.1, 0, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(0,0,0,0.3)'
  ctx.fill()

  if (sprite) {
    ctx.drawImage(sprite, frame * 32, dir * 32, 32, 32, dx, dy, TILE_SIZE, TILE_SIZE)
  } else {
    // Fallback circle while sprite loads
    ctx.beginPath()
    ctx.arc(dx + TILE_SIZE / 2, dy + TILE_SIZE / 2, TILE_SIZE * 0.38, 0, Math.PI * 2)
    ctx.fillStyle = isMe ? '#f5c518' : '#4a90e2'
    ctx.fill()
  }

  // Name label above sprite (pegador gets a red "PEGA!" tag)
  if (name || isTagger) {
    ctx.font = 'bold 10px monospace'
    ctx.textAlign = 'center'
    ctx.shadowColor = 'rgba(0,0,0,0.9)'
    ctx.shadowBlur = 3

    const label = isTagger ? `${name || '???'} [PEGA!]` : name
    ctx.fillStyle = isTagger ? COLOR_TAGGER_BORDER : (isMe ? '#f5c518' : '#e0e8ff')
    ctx.fillText(label, dx + TILE_SIZE / 2, dy - 5)
    ctx.shadowBlur = 0
  }
}

// ---------------------------------------------------------------------------
// Drawing helpers
// ---------------------------------------------------------------------------

function drawTiles(ctx: CanvasRenderingContext2D, tiles: readonly MapTile[]) {
  const walkable = new Map<string, boolean>()
  for (const tile of tiles) walkable.set(`${tile.x},${tile.y}`, tile.walkable)

  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const isWalkable = walkable.get(`${x},${y}`) ?? false
      ctx.fillStyle = isWalkable ? COLOR_FLOOR : COLOR_WALL
      ctx.fillRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE)
      if (isWalkable) {
        ctx.strokeStyle = COLOR_GRID
        ctx.lineWidth = 0.5
        ctx.strokeRect(x * TILE_SIZE + 0.5, y * TILE_SIZE + 0.5, TILE_SIZE - 1, TILE_SIZE - 1)
      }
    }
  }
}

function drawPath(ctx: CanvasRenderingContext2D, path: Position[]) {
  const r = TILE_SIZE * 0.18
  for (const pos of path) {
    const cx = pos.x * TILE_SIZE + TILE_SIZE / 2
    const cy = pos.y * TILE_SIZE + TILE_SIZE / 2
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.fillStyle = COLOR_PATH
    ctx.fill()
    ctx.strokeStyle = COLOR_PATH_STROKE
    ctx.lineWidth = 1
    ctx.stroke()
  }
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function GameCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  // Latest state in refs so the RAF loop always reads fresh values
  const tilesRef = useRef<readonly MapTile[]>([])
  const playersRef = useRef<readonly Player[]>([])
  const pathsRef = useRef<readonly PlayerPath[]>([])
  const myIdentityRef = useRef<string | undefined>(undefined)

  // Full-path animations keyed by identity hex string
  const pathAnimMap = useRef<Map<string, PathAnim>>(new Map())

  // Per-player sprite image cache: spritePath → HTMLImageElement (null while loading)
  const spriteCacheRef = useRef<Map<string, HTMLImageElement | null>>(new Map())

  // Per-player facing direction + previous position (for delta detection)
  const playerStateMap = useRef<Map<string, PlayerState>>(new Map())

  const { identity } = useSpacetimeDB()
  myIdentityRef.current = identity?.toHexString()

  const [tiles] = useTable(tables.map_tile)
  tilesRef.current = tiles

  const [players] = useTable(tables.player)
  playersRef.current = players

  // Player path events drive full-path animation
  const [paths] = useTable(tables.player_path, {
    onInsert: (row) => {
      const key = row.playerId.toHexString()
      const now = performance.now()

      // Start from the current player position (or mid-animation position)
      const existing = pathAnimMap.current.get(key)
      const startPos = existing
        ? getPathPosition(existing, now)
        : (() => {
            const p = playersRef.current.find(
              (pl) => pl.identity.toHexString() === key,
            )
            return p ? { x: p.x, y: p.y } : { x: 1, y: 1 }
          })()

      pathAnimMap.current.set(key, {
        waypoints: [startPos, ...row.path.map(p => ({ x: p.x, y: p.y }))],
        startTime: now,
      })
    },
    onUpdate: (_, newRow) => {
      // Re-route: build new animation from current interpolated position
      const key = newRow.playerId.toHexString()
      const now = performance.now()
      const existing = pathAnimMap.current.get(key)
      const startPos = existing ? getPathPosition(existing, now) : { x: 1, y: 1 }
      pathAnimMap.current.set(key, {
        waypoints: [startPos, ...newRow.path.map(p => ({ x: p.x, y: p.y }))],
        startTime: now,
      })
    },
    onDelete: (row) => {
      // Player arrived — clear animation so next frame uses Player.x/y
      pathAnimMap.current.delete(row.playerId.toHexString())
    },
  })
  pathsRef.current = paths

  // Continuous RAF render loop — reads from refs, no restarts needed
  useEffect(() => {
    let alive = true

    function render() {
      if (!alive) return
      requestAnimationFrame(render)

      const canvas = canvasRef.current
      if (!canvas) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      ctx.imageSmoothingEnabled = false

      const now = performance.now()
      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H)

      drawTiles(ctx, tilesRef.current)

      for (const pp of pathsRef.current) {
        drawPath(ctx, pp.path)
      }

      for (const player of playersRef.current) {
        const hex = player.identity.toHexString()
        const isMe = hex === myIdentityRef.current

        const pathAnim = pathAnimMap.current.get(hex)
        const pos = pathAnim
          ? getPathPosition(pathAnim, now)
          : { x: player.x, y: player.y }

        // Detect direction from position delta
        const prev = playerStateMap.current.get(hex)
        let dir = prev?.dir ?? DIR_DOWN
        if (prev) {
          const dx = pos.x - prev.prevX
          const dy = pos.y - prev.prevY
          if (Math.abs(dx) > 0.005 || Math.abs(dy) > 0.005) {
            dir = Math.abs(dx) >= Math.abs(dy)
              ? (dx > 0 ? DIR_RIGHT : DIR_LEFT)
              : (dy > 0 ? DIR_DOWN  : DIR_UP)
          }
        }
        playerStateMap.current.set(hex, { dir, prevX: pos.x, prevY: pos.y })

        // Cycle walk frames when moving, stand still (frame 1) when idle
        const isMoving = pathAnimMap.current.has(hex)
        const frame = isMoving ? Math.floor(now / 100) % 3 : 1

        // Resolve per-player sprite from cache, loading on first encounter
        const cache = spriteCacheRef.current
        const spritePath = player.sprite
        let sprite: HTMLImageElement | null = null
        if (spritePath) {
          if (!cache.has(spritePath)) {
            cache.set(spritePath, null) // sentinel while loading
            const img = new Image()
            img.src = spriteUrl(spritePath)
            img.onload = () => { cache.set(spritePath, img) }
          }
          sprite = cache.get(spritePath) ?? null
        }

        drawSprite(ctx, sprite, pos.x, pos.y, dir, frame, isMe, player.name, player.isTagger)
      }
    }

    requestAnimationFrame(render)
    return () => { alive = false }
  }, [])

  const movePlayerTo = useReducer(reducers.movePlayerTo)

  function handleClick(e: React.MouseEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const tileX = Math.floor((e.clientX - rect.left) / TILE_SIZE)
    const tileY = Math.floor((e.clientY - rect.top) / TILE_SIZE)
    if (tileX >= 0 && tileX < MAP_W && tileY >= 0 && tileY < MAP_H) {
      movePlayerTo({ targetX: tileX, targetY: tileY }).catch(console.error)
    }
  }

  return (
    <div style={{ textAlign: 'center' }}>
      <h2 style={{ color: '#a0c4ff', fontFamily: 'monospace', marginBottom: 12 }}>
        SpacetimeDB Pathfinding
      </h2>
      <canvas
        ref={canvasRef}
        width={CANVAS_W}
        height={CANVAS_H}
        onClick={handleClick}
        style={{
          cursor: 'crosshair',
          border: '2px solid #334',
          boxShadow: '0 0 24px rgba(80,120,255,0.3)',
        }}
      />
      <p style={{ color: '#778', fontFamily: 'monospace', marginTop: 8, fontSize: 13 }}>
        Click any floor tile to move your player
      </p>
    </div>
  )
}
