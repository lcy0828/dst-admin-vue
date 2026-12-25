import { managementAPI } from './v2'

// The room identifies the placement. The controller handles all shards.
export const playerSelfAPI = {
  dashboard: (roomId, signal) => managementAPI('getRoomPlayerSelfService', { path: { roomId } }, { signal }),
  configure: (roomId, { revision, enabled, selfOnly }) => managementAPI('updateRoomPlayerSelfService', {
    path: { roomId }, body: { revision, enabled, selfOnly }
  }),
  revoke: (roomId, bindingId) => managementAPI('revokeRoomPlayerBinding', { path: { roomId, bindingId } }),
  review: (roomId, applicationId, approve) => managementAPI('reviewRoomWhitelistApplication', {
    path: { roomId, applicationId }, body: { approve }
  }, { timeout: 75_000 })
}
