const millis = value => value?.toMillis?.() ?? (value instanceof Date ? value.getTime()
  : typeof value === 'number' ? value : Number(value?.seconds || 0) * 1000);

export function optimisticMessageEdit(message, text, token, time = Date.now()) {
  const { localEdit: ignored, ...original } = message;
  return { ...message, text, editedAt: time, isEdited: true,
    localEdit: { token, text, original, confirmed: false } };
}

// Keep the visible edit over an older live-query frame. Reactions and deletion
// still come from the server. Acknowledgement removes the local overlay.
export function mergeMessageEdit(cached, incoming) {
  const edit = cached?.localEdit;
  if (!edit || !incoming || cached.id !== incoming.id) return incoming;
  if (incoming.isDeleted || incoming.unsent || incoming.isRemoved) return incoming;
  const acknowledged = !incoming.decryptionFailed && incoming.isEdited && incoming.text === edit.text;
  const changed = (incoming.ciphertext && edit.original.ciphertext && incoming.ciphertext !== edit.original.ciphertext)
    || millis(incoming.editedAt) !== millis(edit.original.editedAt);
  if (acknowledged || (edit.confirmed && changed && !incoming.decryptionFailed)) return incoming;
  return { ...incoming, text: edit.text, editedAt: cached.editedAt, isEdited: true,
    decryptionFailed: false, localEdit: edit };
}

export function settleMessageEdit(message, token, failed = false) {
  const edit = message?.localEdit;
  if (!edit || edit.token !== token) return message;
  if (!failed) return { ...message, localEdit: { ...edit, confirmed: true } };
  const { localEdit: ignored, ...rest } = message;
  return { ...rest, text: edit.original.text, editedAt: edit.original.editedAt,
    isEdited: edit.original.isEdited };
}
