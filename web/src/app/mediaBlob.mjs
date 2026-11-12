/** Wraps decrypted bytes as a Blob. Passes the view, not `.buffer`, because nacl returns a subarray with a byte offset. */
export function decryptedMediaBlob(plain, mime) {
  return new Blob([plain], { type: mime });
}