export function isRoomClosed(conversation) {
  return conversation?.active === false || conversation?.isClosed === true;
}

export function canSendInRoom(conversation) {
  return Boolean(conversation?.id) && !isRoomClosed(conversation);
}
