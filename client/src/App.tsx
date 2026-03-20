import { useState } from 'react'
import { SpacetimeDBProvider, useTable, useSpacetimeDB } from 'spacetimedb/react'
import { DbConnection, tables } from './module_bindings'
import GameCanvas from './GameCanvas'
import CharacterSelect from './CharacterSelect'
import PlayerList from './PlayerList'
import Chat from './Chat'

function buildConnection() {
  const token = localStorage.getItem('stdb_token') ?? undefined
  return DbConnection.builder()
    .withUri('https://maincloud.spacetimedb.com')
    .withDatabaseName('spacetime-pathfinding')
    .withToken(token)
    .onConnect((_conn, _identity, newToken) => {
      localStorage.setItem('stdb_token', newToken)
    })
    .onConnectError((_conn, err) => {
      // Stale token (e.g. switched from local → maincloud) — clear and reload
      if (String(err).includes('401') || String(err).includes('Unauthorized')) {
        localStorage.removeItem('stdb_token')
        window.location.reload()
      }
    })
}

const connectionBuilder = buildConnection()

function GameLayout() {
  const { identity } = useSpacetimeDB()
  const [players] = useTable(tables.player)
  const [profileSet, setProfileSet] = useState(false)

  const myHex = identity?.toHexString()
  const myPlayer = players.find(p => p.identity.toHexString() === myHex)

  // Show character select if we're connected but haven't set a profile yet
  const needsProfile = myPlayer !== undefined && !profileSet && myPlayer.name === ''

  return (
    <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', justifyContent: 'center', padding: 24 }}>
      {needsProfile && <CharacterSelect onDone={() => setProfileSet(true)} />}
      <Chat />
      <GameCanvas />
      <PlayerList />
    </div>
  )
}

export default function App() {
  return (
    <SpacetimeDBProvider connectionBuilder={connectionBuilder}>
      <GameLayout />
    </SpacetimeDBProvider>
  )
}
