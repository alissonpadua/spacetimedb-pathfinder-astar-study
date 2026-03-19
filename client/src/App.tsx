import { SpacetimeDBProvider } from 'spacetimedb/react'
import { DbConnection } from './module_bindings'
import GameCanvas from './GameCanvas'

const connectionBuilder = DbConnection.builder()
  .withUri('http://127.0.0.1:3000')
  .withDatabaseName('spacetime-pathfinding')
  .withToken(localStorage.getItem('stdb_token') ?? undefined)
  .onConnect((_conn, _identity, token) => {
    localStorage.setItem('stdb_token', token)
  })

export default function App() {
  return (
    <SpacetimeDBProvider connectionBuilder={connectionBuilder}>
      <GameCanvas />
    </SpacetimeDBProvider>
  )
}
