import { useState } from 'react'
import { useReducer } from 'spacetimedb/react'
import { reducers } from './module_bindings'

// ---------------------------------------------------------------------------
// Sprite catalogue (all sprites from client/public/sprites/)
// ---------------------------------------------------------------------------

type SpriteEntry = { path: string; label: string }

const SPRITES: SpriteEntry[] = [
  // Animals
  { path: 'sprites/Animal/Dog 01-1.png', label: 'Dog' },
  { path: 'sprites/Animal/Cat 01-1.png', label: 'Cat' },
  // Enemies
  { path: 'sprites/Enemy/Enemy 15-1.png', label: 'Goblin' },
  { path: 'sprites/Enemy/Enemy 15-2.png', label: 'Goblin 2' },
  { path: 'sprites/Enemy/Enemy 15-3.png', label: 'Goblin 3' },
  { path: 'sprites/Enemy/Enemy 16-1.png', label: 'Orc' },
  { path: 'sprites/Enemy/Enemy 16-2.png', label: 'Orc 2' },
  { path: 'sprites/Enemy/Enemy 16-3.png', label: 'Orc 3' },
  { path: 'sprites/Enemy/Enemy 17-1.png', label: 'Skeleton' },
  { path: 'sprites/Enemy/Enemy 17-2.png', label: 'Skeleton 2' },
  { path: 'sprites/Enemy/Enemy 17-3.png', label: 'Skeleton 3' },
  // Boss
  { path: 'sprites/Boss/Boss 01.png', label: 'Boss' },
  // Xmas
  { path: 'sprites/Xmas/pipo-xmaschara02.png', label: 'Xmas 1' },
  { path: 'sprites/Xmas/pipo-xmaschara04.png', label: 'Xmas 2' },
  { path: 'sprites/Xmas/pipo-xmaschara05.png', label: 'Xmas 3' },
  { path: 'sprites/Xmas/pipo-xmaschara06.png', label: 'Xmas 4' },
  // School uniform 1 — pick every 3rd for variety
  { path: 'sprites/Japanese school characters/school uniform 1/su1 Student fmale 01.png', label: 'Uniform A-1' },
  { path: 'sprites/Japanese school characters/school uniform 1/su1 Student fmale 04.png', label: 'Uniform A-2' },
  { path: 'sprites/Japanese school characters/school uniform 1/su1 Student fmale 07.png', label: 'Uniform A-3' },
  { path: 'sprites/Japanese school characters/school uniform 1/su1 Student fmale 10.png', label: 'Uniform A-4' },
  // School uniform 2
  { path: 'sprites/Japanese school characters/school uniform 2/su2 Student fmale 01.png', label: 'Uniform B-1' },
  { path: 'sprites/Japanese school characters/school uniform 2/su2 Student fmale 04.png', label: 'Uniform B-2' },
  { path: 'sprites/Japanese school characters/school uniform 2/su2 Student fmale 07.png', label: 'Uniform B-3' },
  // School uniform 3
  { path: 'sprites/Japanese school characters/school uniform 3/su3 Student fmale 01.png', label: 'Uniform C-1' },
  { path: 'sprites/Japanese school characters/school uniform 3/su3 Student fmale 04.png', label: 'Uniform C-2' },
  { path: 'sprites/Japanese school characters/school uniform 3/su3 Student fmale 07.png', label: 'Uniform C-3' },
  // School uniform 4
  { path: 'sprites/Japanese school characters/school uniform 4/su4 Student fmale 01.png', label: 'Uniform D-1' },
  { path: 'sprites/Japanese school characters/school uniform 4/su4 Student fmale 04.png', label: 'Uniform D-2' },
  { path: 'sprites/Japanese school characters/school uniform 4/su4 Student fmale 07.png', label: 'Uniform D-3' },
]

// Build a URL-safe src for a sprite path (encodes spaces and special chars).
export function spriteUrl(spritePath: string): string {
  return '/' + spritePath.split('/').map(encodeURIComponent).join('/')
}

// Crops to the first frame (down, frame 0) of the spritesheet using background-image
// so the path spaces are properly encoded. Spritesheet is 96×128 (3 cols × 4 rows of 32×32).
export function SpriteThumbnail({ spritePath, size = 64 }: { spritePath: string; size?: number }) {
  const scale = size / 32
  return (
    <div style={{
      width: size,
      height: size,
      flexShrink: 0,
      backgroundImage: `url(${spriteUrl(spritePath)})`,
      backgroundSize: `${96 * scale}px ${128 * scale}px`,
      backgroundPosition: '0 0',
      backgroundRepeat: 'no-repeat',
      imageRendering: 'pixelated',
    }} />
  )
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

interface Props {
  onDone: () => void
}

export default function CharacterSelect({ onDone }: Props) {
  const [name, setName] = useState('')
  const [selectedSprite, setSelectedSprite] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const setPlayerProfile = useReducer(reducers.setPlayerProfile)

  async function handleConfirm() {
    const trimmed = name.trim()
    if (!trimmed) { setError('Please enter a name.'); return }
    if (!selectedSprite) { setError('Please pick a character.'); return }
    setError(null)
    setSubmitting(true)
    try {
      await setPlayerProfile({ name: trimmed, sprite: selectedSprite })
      onDone()
    } catch (e) {
      setError(String(e))
      setSubmitting(false)
    }
  }

  return (
    <div style={overlay}>
      <div style={modal}>
        <h2 style={title}>Choose Your Character</h2>

        {/* Name input */}
        <label style={label}>Display Name</label>
        <input
          style={input}
          type="text"
          maxLength={24}
          placeholder="Enter your name…"
          value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleConfirm()}
        />

        {/* Sprite grid */}
        <label style={{ ...label, marginTop: 16 }}>Pick a Character</label>
        <div style={grid}>
          {SPRITES.map(s => (
            <button
              key={s.path}
              title={s.label}
              onClick={() => setSelectedSprite(s.path)}
              style={{
                ...spriteCell,
                outline: selectedSprite === s.path ? '3px solid #f5c518' : '3px solid transparent',
                background: selectedSprite === s.path ? 'rgba(245,197,24,0.15)' : 'rgba(255,255,255,0.05)',
              }}
            >
              <SpriteThumbnail spritePath={s.path} />
              <span style={cellLabel}>{s.label}</span>
            </button>
          ))}
        </div>

        {error && <p style={errorStyle}>{error}</p>}

        <button
          style={{
            ...confirmBtn,
            opacity: submitting ? 0.6 : 1,
            cursor: submitting ? 'default' : 'pointer',
          }}
          disabled={submitting}
          onClick={handleConfirm}
        >
          {submitting ? 'Entering…' : 'Enter Game'}
        </button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const overlay: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(0,0,0,0.85)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 100,
}

const modal: React.CSSProperties = {
  background: '#1a2030',
  border: '2px solid #334',
  borderRadius: 12,
  padding: '28px 32px',
  width: 520,
  maxHeight: '90vh',
  display: 'flex',
  flexDirection: 'column',
  boxShadow: '0 0 40px rgba(80,120,255,0.35)',
}

const title: React.CSSProperties = {
  color: '#a0c4ff',
  fontFamily: 'monospace',
  marginTop: 0,
  marginBottom: 20,
  textAlign: 'center',
  fontSize: 22,
}

const label: React.CSSProperties = {
  color: '#778',
  fontFamily: 'monospace',
  fontSize: 12,
  marginBottom: 6,
  display: 'block',
}

const input: React.CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  background: '#111827',
  border: '1px solid #334',
  borderRadius: 6,
  color: '#e0e8ff',
  fontFamily: 'monospace',
  fontSize: 15,
  padding: '8px 12px',
  outline: 'none',
}

const grid: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(80px, 1fr))',
  gap: 8,
  overflowY: 'auto',
  maxHeight: 340,
  padding: '4px 2px',
  marginBottom: 16,
}

const spriteCell: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 4,
  padding: '6px 4px',
  borderRadius: 8,
  border: 'none',
  cursor: 'pointer',
  transition: 'outline 0.1s',
}

const cellLabel: React.CSSProperties = {
  color: '#778',
  fontFamily: 'monospace',
  fontSize: 9,
  textAlign: 'center',
  lineHeight: 1.2,
  maxWidth: 72,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}

const errorStyle: React.CSSProperties = {
  color: '#ff6b6b',
  fontFamily: 'monospace',
  fontSize: 12,
  margin: '0 0 12px',
}

const confirmBtn: React.CSSProperties = {
  marginTop: 'auto',
  background: 'linear-gradient(135deg, #3a6fd8, #2a4fa8)',
  color: '#e0e8ff',
  fontFamily: 'monospace',
  fontSize: 15,
  fontWeight: 'bold',
  border: 'none',
  borderRadius: 8,
  padding: '12px 0',
  width: '100%',
  transition: 'opacity 0.15s',
}
