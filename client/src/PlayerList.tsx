import { useTable, useSpacetimeDB } from 'spacetimedb/react'
import { tables } from './module_bindings'
import { SpriteThumbnail } from './CharacterSelect'

export default function PlayerList() {
  const { identity } = useSpacetimeDB()
  const [players] = useTable(tables.player)
  const myHex = identity?.toHexString()

  return (
    <div style={container}>
      <div style={header}>
        <span style={headerTitle}>Players Online</span>
        <span style={count}>{players.length}</span>
      </div>
      <ul style={list}>
        {players.map(p => {
          const hex = p.identity.toHexString()
          const isMe = hex === myHex
          const displayName = p.name || '(unnamed)'
          return (
            <li key={hex} style={{ ...row, background: isMe ? 'rgba(245,197,24,0.08)' : 'transparent' }}>
              <div style={avatarWrap}>
                {p.sprite
                  ? <SpriteThumbnail spritePath={p.sprite} size={32} />
                  : <div style={fallbackDot(isMe)} />}
              </div>
              <span style={{ ...playerName, color: isMe ? '#f5c518' : '#c0cce0' }}>
                {displayName}
              </span>
              {isMe && <span style={youBadge}>you</span>}
              {p.isTagger && <span style={taggerBadge}>pega!</span>}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

const container: React.CSSProperties = {
  width: 180,
  background: '#131b28',
  border: '2px solid #334',
  borderRadius: 10,
  display: 'flex',
  flexDirection: 'column',
  fontFamily: 'monospace',
  overflow: 'hidden',
  alignSelf: 'flex-start',
}

const header: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: '10px 14px 8px',
  borderBottom: '1px solid #334',
}

const headerTitle: React.CSSProperties = {
  color: '#a0c4ff',
  fontSize: 12,
  fontWeight: 'bold',
}

const count: React.CSSProperties = {
  background: '#2a4fa8',
  color: '#a0c4ff',
  borderRadius: 10,
  padding: '1px 8px',
  fontSize: 11,
}

const list: React.CSSProperties = {
  listStyle: 'none',
  margin: 0,
  padding: '6px 0',
  overflowY: 'auto',
  maxHeight: 480,
}

const row: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '5px 12px',
  borderRadius: 6,
  margin: '1px 4px',
  transition: 'background 0.15s',
}

const avatarWrap: React.CSSProperties = {
  width: 32,
  height: 32,
  flexShrink: 0,
  overflow: 'hidden',
  borderRadius: 4,
}

const playerName: React.CSSProperties = {
  fontSize: 12,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  flex: 1,
}

const youBadge: React.CSSProperties = {
  fontSize: 9,
  color: '#f5c518',
  background: 'rgba(245,197,24,0.15)',
  borderRadius: 4,
  padding: '1px 5px',
  flexShrink: 0,
}

const taggerBadge: React.CSSProperties = {
  fontSize: 9,
  color: '#ff3333',
  background: 'rgba(255,50,50,0.15)',
  borderRadius: 4,
  padding: '1px 5px',
  flexShrink: 0,
  fontWeight: 'bold',
}

function fallbackDot(isMe: boolean): React.CSSProperties {
  return {
    width: 28,
    height: 28,
    borderRadius: '50%',
    background: isMe ? '#f5c518' : '#4a90e2',
    margin: 2,
  }
}
