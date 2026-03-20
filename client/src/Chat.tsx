import { useEffect, useRef, useState } from 'react'
import { useTable, useReducer, useSpacetimeDB } from 'spacetimedb/react'
import { tables, reducers } from './module_bindings'

export default function Chat() {
  const { identity } = useSpacetimeDB()
  const [messages] = useTable(tables.chat_message)
  const [players] = useTable(tables.player)
  const [text, setText] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const myHex = identity?.toHexString()

  const sendChat = useReducer(reducers.sendChat)

  // Name lookup map
  const nameMap = new Map(players.map(p => [p.identity.toHexString(), p.name || '(unnamed)']))

  // Auto-scroll to latest message
  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length])

  async function handleSend() {
    const trimmed = text.trim()
    if (!trimmed) return
    setText('')
    await sendChat({ text: trimmed }).catch(console.error)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') handleSend()
  }

  // Sort by id (ascending = chronological)
  const sorted = [...messages].sort((a, b) => Number(a.id - b.id))

  return (
    <div style={container}>
      <div style={header}>
        <span style={headerTitle}>Chat</span>
        <span style={countBadge}>{sorted.length}</span>
      </div>

      <div ref={listRef} style={messageList}>
        {sorted.length === 0 && (
          <p style={emptyHint}>No messages yet…</p>
        )}
        {sorted.map(msg => {
          const senderHex = msg.senderId.toHexString()
          const isMe = senderHex === myHex
          const name = nameMap.get(senderHex) ?? '(unknown)'
          return (
            <div key={String(msg.id)} style={msgRow}>
              <span style={{ ...senderName, color: isMe ? '#f5c518' : '#a0c4ff' }}>
                {name}
              </span>
              <span style={msgText}>{msg.text}</span>
            </div>
          )
        })}
      </div>

      <div style={inputRow}>
        <input
          style={inputField}
          type="text"
          placeholder="Say something…"
          maxLength={200}
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        <button style={sendBtn} onClick={handleSend}>↵</button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const container: React.CSSProperties = {
  width: 200,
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

const countBadge: React.CSSProperties = {
  background: '#2a4fa8',
  color: '#a0c4ff',
  borderRadius: 10,
  padding: '1px 8px',
  fontSize: 11,
}

const messageList: React.CSSProperties = {
  overflowY: 'auto',
  maxHeight: 432,
  padding: '6px 4px',
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
}

const emptyHint: React.CSSProperties = {
  color: '#445',
  fontSize: 11,
  textAlign: 'center',
  margin: '16px 0',
}

const msgRow: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  background: 'rgba(255,255,255,0.03)',
  borderRadius: 6,
  padding: '4px 8px',
}

const senderName: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 'bold',
  marginBottom: 1,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}

const msgText: React.CSSProperties = {
  color: '#c0cce0',
  fontSize: 11,
  wordBreak: 'break-word',
  lineHeight: 1.4,
}

const inputRow: React.CSSProperties = {
  display: 'flex',
  borderTop: '1px solid #334',
  padding: 6,
  gap: 4,
}

const inputField: React.CSSProperties = {
  flex: 1,
  background: '#111827',
  border: '1px solid #334',
  borderRadius: 6,
  color: '#e0e8ff',
  fontFamily: 'monospace',
  fontSize: 11,
  padding: '5px 8px',
  outline: 'none',
  minWidth: 0,
}

const sendBtn: React.CSSProperties = {
  background: '#2a4fa8',
  border: 'none',
  borderRadius: 6,
  color: '#a0c4ff',
  fontFamily: 'monospace',
  fontSize: 14,
  cursor: 'pointer',
  padding: '0 10px',
  flexShrink: 0,
}
