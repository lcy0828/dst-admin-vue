// Display labels never replace a room's real name in API confirmations.
export function labeledRooms(items) {
  const counts = new Map()
  for (const room of items) counts.set(room.name, (counts.get(room.name) || 0) + 1)
  return items.map(room => {
    if (!room.name) return { ...room, displayName: room.directoryName || room.id }
    if (counts.get(room.name) === 1) return room
    return { ...room, displayName: [room.name, room.directoryName || room.id].join(' · ') }
  })
}

export function roomChoices(items) {
  return labeledRooms(items).map(room => ({ id: room.id, name: room.displayName || room.name }))
}
