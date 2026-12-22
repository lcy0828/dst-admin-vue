import { managementAPI } from './v2'

export const roomShares = {
  get: (roomId, signal) => managementAPI('getRoomShare', { path: { roomId } }, { signal }),
  save: (roomId, body) => managementAPI('saveRoomShare', { path: { roomId }, body }),
  revoke: (roomId, revision) => managementAPI('revokeRoomShare', { path: { roomId }, body: { revision } })
}
