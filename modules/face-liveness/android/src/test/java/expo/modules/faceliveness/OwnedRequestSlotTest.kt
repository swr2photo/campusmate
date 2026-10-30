package expo.modules.faceliveness

import org.junit.Assert.*
import org.junit.Test
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class OwnedRequestSlotTest {
  @Test fun oldActivityDestructionCannotCancelANewerRequest() {
    val slot = OwnedRequestSlot<Any>()
    val first = Any()
    val second = Any()
    assertTrue(slot.claim(first))
    assertSame(first, slot.release(first))
    assertTrue(slot.claim(second))
    assertNull(slot.release(first))
    assertSame(second, slot.current)
    assertSame(second, slot.release(second))
    assertNull(slot.current)
  }

  @Test fun competingPresentationsHaveOnlyOneOwnerAndOneFinish() {
    val slot = OwnedRequestSlot<Any>()
    val workers = Executors.newFixedThreadPool(2)
    val start = CountDownLatch(1)
    val first = Any()
    val second = Any()
    try {
      val futures = listOf(first, second).map { candidate ->
        workers.submit<Boolean> { start.await(); slot.claim(candidate) }
      }
      start.countDown()
      assertEquals(1, futures.count { it.get(3, TimeUnit.SECONDS) })
      val owner = slot.current!!
      assertSame(owner, slot.release(owner))
      assertNull(slot.release(owner))
      assertNull(slot.current)
    } finally { workers.shutdownNow() }
  }
}
