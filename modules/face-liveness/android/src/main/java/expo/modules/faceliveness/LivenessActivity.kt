package expo.modules.faceliveness

import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import aws.smithy.kotlin.runtime.time.Instant
import com.amplifyframework.auth.AWSCredentials
import com.amplifyframework.auth.AWSCredentialsProvider
import com.amplifyframework.auth.AWSTemporaryCredentials
import com.amplifyframework.auth.AuthException
import com.amplifyframework.core.Consumer
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.graphics.Color
import com.amplifyframework.ui.liveness.ui.FaceLivenessDetector
import com.amplifyframework.ui.liveness.ui.LivenessColorScheme

// AWS API is pinned in build.gradle. A compile pass still needs device QA.
class LivenessActivity : ComponentActivity() {
  private var ownedRequest: LivenessRequest.Pending? = null
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    // Keep the face video out of screenshots, screen recording and recents.
    window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)

    // After process death the in-memory request is gone: never resume it.
    val request = LivenessRequest.current?.takeIf {
      it.requestId == intent.getStringExtra(LivenessRequest.REQUEST_ID)
    }
    if (request == null || savedInstanceState != null) {
      request?.let { LivenessRequest.finish(it, "SESSION_EXPIRED") }
      finish()
      return
    }
    ownedRequest = request
    request.activity = java.lang.ref.WeakReference(this)
    val provider = object : AWSCredentialsProvider<AWSCredentials> {
      override fun fetchAWSCredentials(onSuccess: Consumer<AWSCredentials>, onError: Consumer<AuthException>) {
        if (request.expirationEpochSeconds <= java.time.Instant.now().epochSecond || LivenessRequest.current !== request) {
          onError.accept(AuthException("Session expired", "Start a new liveness session"))
          return
        }
        onSuccess.accept(AWSTemporaryCredentials(
          request.accessKeyId, request.secretAccessKey, request.sessionToken,
          Instant.fromEpochSeconds(request.expirationEpochSeconds),
        ))
      }
    }
    setContent {
      // AWS's own colors with CampusMate's blue for buttons and the oval.
      val scheme = LivenessColorScheme.default().copy(primary = Color(0xFF2869C7), onPrimary = Color.White)
      MaterialTheme(colorScheme = scheme) {
        FaceLivenessDetector(
          sessionId = request.sessionId,
          region = request.region,
          credentialsProvider = provider,
          // The app's consent screen already showed the instructions and the
          // flashing-light warning, so open straight into the camera check.
          disableStartView = true,
          onComplete = {
            LivenessRequest.finish(request, null)
            finish()
          },
          onError = { error ->
            val name = error::class.simpleName.orEmpty()
            LivenessRequest.finish(request,
              when {
                name.contains("UserCancelled") -> "CANCELLED"
                name.contains("CameraPermission") -> "CAMERA_UNAVAILABLE"
                name.contains("SessionTimedOut") || name.contains("SessionNotFound") -> "SESSION_EXPIRED"
                else -> "SERVICE_UNAVAILABLE"
              },
            )
            finish()
          },
        )
      }
    }
  }

  override fun onDestroy() {
    // Leaving the screen any other way counts as cancelling.
    val request = ownedRequest
    ownedRequest = null
    if (isFinishing && request != null) LivenessRequest.finish(request, "CANCELLED")
    super.onDestroy()
  }

  override fun onStop() {
    super.onStop()
    if (!isFinishing && !isChangingConfigurations) {
      ownedRequest?.let { LivenessRequest.finish(it, "CANCELLED") }
      finish()
    }
  }
}
