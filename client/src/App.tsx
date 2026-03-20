import { useState } from 'react'
import { SpacetimeDBProvider, useTable, useSpacetimeDB } from 'spacetimedb/react'
import { DbConnection, tables } from './module_bindings'
import GameCanvas from './GameCanvas'
import CharacterSelect from './CharacterSelect'
import PlayerList from './PlayerList'

const connectionBuilder = DbConnection.builder()
  .withUri('http://127.0.0.1:3000')
  .withDatabaseName('spacetime-pathfinding')
  .withToken(localStorage.getItem('stdb_token') ?? undefined)
  .onConnect((_conn, _identity, token) => {
    localStorage.setItem('stdb_token', token)
  })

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
