package expo.modules.faceliveness

/** A late callback may release only the object that originally owned the slot. */
internal class OwnedRequestSlot<T : Any> {
  @Volatile var current: T? = null
    private set

  @Synchronized fun claim(value: T): Boolean {
    if (current != null) return false
    current = value
    return true
  }

  @Synchronized fun release(expected: T): T? {
    if (current !== expected) return null
    current = null
    return expected
  }
}
