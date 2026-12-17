package expo.modules.systemnavigationbar

import android.app.ActivityManager
import android.content.Context
import android.graphics.Color
import android.os.Build
import android.view.Window
import androidx.core.view.WindowInsetsControllerCompat
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.interfaces.ExtraWindowEventListener
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.Collections
import java.util.WeakHashMap

// The scrims React Native's edge-to-edge setup paints below Android 10 (WindowUtil.kt).
private val LightScrim = Color.argb(0xe6, 0xFF, 0xFF, 0xFF)
private val DarkScrim = Color.argb(0x80, 0x1b, 0x1b, 0x1b)

/**
 * React Native's edge-to-edge setup picks the navigation bar's light/dark look from the
 * *system* theme. On Android 10+ with 3-button navigation the OS then draws its contrast
 * scrim from that flag, so a dark in-app theme on a light phone gets a light grey strip.
 * This flips the same flag (and, below Android 10, RN's scrim color) to the app's theme.
 */
@Suppress("DEPRECATION")
private fun Window.applyNavigationBarAppearance(lightBackground: Boolean) {
  if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return // No light navigation bar before 8.0.

  if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
    // Only repaint RN's own scrim; an opaque bar from a non-edge-to-edge window keeps its color.
    if (navigationBarColor != LightScrim && navigationBarColor != DarkScrim) return
    navigationBarColor = if (lightBackground) LightScrim else DarkScrim
  } else if (Color.alpha(navigationBarColor) != 0) {
    // Not a transparent (edge-to-edge) bar: dark buttons on an opaque dark bar would vanish.
    return
  }

  WindowInsetsControllerCompat(this, decorView).isAppearanceLightNavigationBars = lightBackground
}

class SystemNavigationBarModule : Module(), ExtraWindowEventListener {
  private val reactContext get() = appContext.reactContext as? ReactApplicationContext

  private fun applyToAllWindows() {
    val lightBackground = requestedLightBackground ?: return
    appContext.currentActivity?.window?.applyNavigationBarAppearance(lightBackground)
    extraWindows.forEach { it.applyNavigationBarAppearance(lightBackground) }
  }

  override fun definition() = ModuleDefinition {
    Name("SystemNavigationBar")

    OnCreate {
      reactContext?.addExtraWindowEventListener(this@SystemNavigationBarModule)
    }

    OnDestroy {
      reactContext?.removeExtraWindowEventListener(this@SystemNavigationBarModule)
    }

    // RN redoes its edge-to-edge setup (system theme) whenever the activity is recreated,
    // e.g. after a font-size change, while JS keeps running and won't resend the style.
    OnActivityEntersForeground {
      applyToAllWindows()
    }

    // Same naming as expo-status-bar: "light" = light buttons on a dark bar.
    AsyncFunction("setStyle") { style: String ->
      if (style != "light" && style != "dark") return@AsyncFunction
      requestedLightBackground = style == "dark"
      applyToAllWindows()
    }.runOnQueue(Queues.MAIN)

    // Synchronous Android RAM + CPU + API probe for accurate hardware tiering.
    Function("getDeviceHardwareInfo") {
      val context = appContext.reactContext
      val activityManager = context?.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
      val memInfo = ActivityManager.MemoryInfo()
      var totalMemoryBytes = 0L
      var isLowRamDevice = false
      var memoryClassMb = 0
      if (activityManager != null) {
        try {
          activityManager.getMemoryInfo(memInfo)
          totalMemoryBytes = memInfo.totalMem
        } catch (_: Throwable) {}
        try {
          isLowRamDevice = activityManager.isLowRamDevice
        } catch (_: Throwable) {}
        try {
          memoryClassMb = activityManager.memoryClass
        } catch (_: Throwable) {}
      }
      mapOf(
        "totalMemoryBytes" to totalMemoryBytes.toDouble(),
        "isLowRamDevice" to isLowRamDevice,
        "memoryClassMb" to memoryClassMb,
        "cpuCores" to Runtime.getRuntime().availableProcessors(),
        "apiLevel" to Build.VERSION.SDK_INT,
      )
    }
  }

  // Modals are separate Dialog windows that RN makes edge-to-edge from the system theme too.
  override fun onExtraWindowCreate(window: Window) {
    extraWindows.add(window)
    requestedLightBackground?.let { window.applyNavigationBarAppearance(it) }
  }

  override fun onExtraWindowDestroy(window: Window) {
    extraWindows.remove(window)
  }

  companion object {
    // Main thread only. Kept static so a recreated activity or reloaded JS gets it back.
    private var requestedLightBackground: Boolean? = null
    private val extraWindows = Collections.newSetFromMap<Window>(WeakHashMap())
  }
}
