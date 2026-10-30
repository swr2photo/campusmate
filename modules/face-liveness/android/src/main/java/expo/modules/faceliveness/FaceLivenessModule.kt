package expo.modules.faceliveness

import android.content.Intent
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.lang.ref.WeakReference
import java.util.UUID

// Bridge to the AWS-maintained Compose liveness detector. JS only learns that
// the stream finished or receives a safe error code; the server decides.
//
// Runs after the gesture phase. Compiled against Expo 58 in CI; device QA pending.
//
// The server's session preferences choose the challenge (movement + light, or
// movement only for photosensitive people); default options use the front
// camera. Confirm the pinned Amplify UI version supports FaceMovementChallenge.

class PresentOptions : Record {
  @Field val sessionId: String = ""
  @Field val region: String = ""
  @Field val credentials: Map<String, String> = emptyMap()
}

/** In-memory hand-off to the activity. Never placed in an Intent or on disk. */
internal object LivenessRequest {
  private val slot = OwnedRequestSlot<Pending>()
  val current: Pending? get() = slot.current
  private val cancelledSessions = linkedSetOf<String>()
  const val REQUEST_ID = "campusmate.liveness.requestId"

  class Pending(
    val sessionId: String,
    val region: String,
    val accessKeyId: String,
    val secretAccessKey: String,
    val sessionToken: String,
    val expirationEpochSeconds: Long,
    val promise: Promise,
    val owner: Any,
  ) {
    val requestId: String = UUID.randomUUID().toString()
    @Volatile var activity: WeakReference<LivenessActivity>? = null
  }

  @Synchronized fun claim(pending: Pending): Boolean {
    if (cancelledSessions.remove(pending.sessionId)) {
      pending.promise.reject("CANCELLED", "Liveness check cancelled", null)
      return false
    }
    if (!slot.claim(pending)) {
      pending.promise.reject("SERVICE_UNAVAILABLE", "A liveness check is already open", null)
      return false
    }
    return true
  }

  @Synchronized fun finish(expected: Pending, code: String?) {
    val pending = slot.release(expected) ?: return
    pending.activity = null
    if (code == null) pending.promise.resolve(mapOf("streamCompleted" to true))
    else pending.promise.reject(code, "Liveness check ended", null)
  }

  @Synchronized fun cancel(sessionId: String) {
    if (!sessionId.matches(Regex("[A-Za-z0-9_-]{20,128}"))) return
    // Handles cancellation arriving before the queued present() reaches the UI.
    cancelledSessions.add(sessionId)
    while (cancelledSessions.size > 4) cancelledSessions.remove(cancelledSessions.first())
    val pending = current?.takeIf { it.sessionId == sessionId } ?: return
    val activity = pending.activity?.get()
    finish(pending, "CANCELLED")
    activity?.runOnUiThread { activity.finish() }
  }
}

class FaceLivenessModule : Module() {
  private val requestOwner = Any()
  override fun definition() = ModuleDefinition {
    Name("FaceLiveness")
    Function("cancel") { sessionId: String -> LivenessRequest.cancel(sessionId) }
    OnDestroy { LivenessRequest.current?.takeIf { it.owner === requestOwner }?.let { LivenessRequest.cancel(it.sessionId) } }

    AsyncFunction("present") { options: PresentOptions, promise: Promise ->
      val activity = appContext.currentActivity
      val expiration = options.credentials["expiration"]
        ?.let { runCatching { java.time.Instant.parse(it).epochSecond }.getOrNull() }
      val accessKeyId = options.credentials["accessKeyId"]
      val secretAccessKey = options.credentials["secretAccessKey"]
      val sessionToken = options.credentials["sessionToken"]
      if (activity == null || !options.sessionId.matches(Regex("[A-Za-z0-9_-]{20,128}")) || options.region != "ap-southeast-7" ||
        accessKeyId.isNullOrEmpty() || secretAccessKey.isNullOrEmpty() || sessionToken.isNullOrEmpty() ||
        expiration == null || expiration <= java.time.Instant.now().epochSecond
      ) {
        promise.reject("SERVICE_UNAVAILABLE", "Invalid liveness session", null)
        return@AsyncFunction
      }
      // Reject overlap: an older activity must never finish a newer request.
      activity.runOnUiThread {
        val pending = LivenessRequest.Pending(
          options.sessionId, options.region, accessKeyId, secretAccessKey, sessionToken, expiration, promise, requestOwner,
        )
        if (LivenessRequest.claim(pending)) {
          // Only a random presentation nonce crosses the Intent, never AWS IDs or credentials.
          try { activity.startActivity(Intent(activity, LivenessActivity::class.java).putExtra(LivenessRequest.REQUEST_ID, pending.requestId)) }
          catch (_: Exception) { LivenessRequest.finish(pending, "SERVICE_UNAVAILABLE") }
        }
      }
    }
  }
}
