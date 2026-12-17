/**
 * Device Performance Tiering Engine
 *
 * Classifies hardware capability using real Android RAM / low-RAM flags / CPU / API level
 * when available from the native bridge, with accurate physical-pixel and model fallbacks
 * for older Android APKs (OTA compatibility).
 */

export const DeviceTier = {
  LOW: 'low',
  MID: 'mid',
  HIGH: 'high',
};

const GIB = 1024 * 1024 * 1024;
// Usable OS totalMem for a 4 GB Android phone typically reports ~3.4–4.1 GiB;
// a 6 GB phone reports ~5.3–5.9 GiB; an 8 GB+ phone reports >= 7.2 GiB.
const LOW_RAM_BYTES_THRESHOLD = 4.3 * GIB;
const HIGH_RAM_BYTES_THRESHOLD = 7.2 * GIB;

// Known entry-level / budget Android model prefixes that ship large screens with 2–4 GB RAM.
const BUDGET_ANDROID_MODEL_RE = /^(?:SM-[AM]0\d|SM-A1[0-5]|SM-G532|SM-J\d|Redmi\s*A\d|Redmi\s*(?:9A|9C|10A|10C|12C|13C|14C)|POCO\s*C\d|Moto\s*E|Nokia\s*C|itel|TECNO\s*(?:POP|SPARK\s*GO)|Infinix\s*SMART)/i;

let cachedTier = null;
let cachedHardwareInfo = undefined;

export function _resetDeviceTierCacheForTest() {
  cachedTier = null;
  cachedHardwareInfo = undefined;
}

function getPlatformInfo() {
  try {
    const { Platform } = require('react-native');
    const constants = Platform?.constants || {};
    const apiLevel = Platform?.OS === 'android' ? Number(Platform?.Version) || 0 : 0;
    return {
      os: Platform?.OS || 'unknown',
      apiLevel,
      model: String(constants.Model || ''),
      manufacturer: String(constants.Manufacturer || constants.Brand || ''),
    };
  } catch {
    return { os: 'node', apiLevel: 0, model: '', manufacturer: '' };
  }
}

function getDimensions() {
  try {
    const { Dimensions } = require('react-native');
    return Dimensions?.get?.('screen') || { width: 375, height: 812, scale: 2 };
  } catch {
    return { width: 375, height: 812, scale: 2 };
  }
}

function getNativeHardwareInfo() {
  if (cachedHardwareInfo !== undefined) return cachedHardwareInfo;
  cachedHardwareInfo = null;
  try {
    const { requireOptionalNativeModule } = require('expo');
    const navBar = requireOptionalNativeModule?.('SystemNavigationBar');
    if (navBar && typeof navBar.getDeviceHardwareInfo === 'function') {
      const info = navBar.getDeviceHardwareInfo();
      if (info && typeof info === 'object') {
        cachedHardwareInfo = info;
        return cachedHardwareInfo;
      }
    }
    const expoDevice = requireOptionalNativeModule?.('ExpoDevice');
    if (expoDevice && Number.isFinite(Number(expoDevice.totalMemory)) && Number(expoDevice.totalMemory) > 0) {
      cachedHardwareInfo = {
        totalMemoryBytes: Number(expoDevice.totalMemory),
        isLowRamDevice: false,
      };
      return cachedHardwareInfo;
    }
  } catch {
    // Optional native probes are unavailable in Node / web / older APKs.
  }
  return cachedHardwareInfo;
}

/**
 * Pure classifier so tests and runtime share identical Android/iOS tier rules.
 */
export function classifyDeviceTier({
  platform = 'unknown',
  width = 375,
  height = 812,
  scale = 2,
  apiLevel = 0,
  model = '',
  totalMemoryBytes = 0,
  isLowRamDevice = false,
  memoryClassMb = 0,
  cpuCores = 0,
} = {}) {
  if (platform === 'web' || platform === 'node' || platform === 'unknown') {
    return DeviceTier.MID;
  }

  if (platform === 'ios') {
    if (totalMemoryBytes > 0 && totalMemoryBytes <= 3.2 * GIB) {
      return DeviceTier.MID;
    }
    const isSmallScreen = Math.min(width, height) < 375; // e.g., iPhone SE
    return isSmallScreen ? DeviceTier.MID : DeviceTier.HIGH;
  }

  if (platform === 'android') {
    // 1. OS low-RAM flag (Android Go / low-memory devices) always classifies as LOW.
    if (isLowRamDevice) return DeviceTier.LOW;

    // 2. Real physical RAM from ActivityManager.MemoryInfo (independent of screen size!).
    if (Number.isFinite(totalMemoryBytes) && totalMemoryBytes > 0) {
      if (totalMemoryBytes <= LOW_RAM_BYTES_THRESHOLD) {
        return DeviceTier.LOW;
      }
      if (totalMemoryBytes >= HIGH_RAM_BYTES_THRESHOLD) {
        const modernOs = !apiLevel || apiLevel >= 31;
        const sufficientCores = !cpuCores || cpuCores >= 6;
        return modernOs && sufficientCores ? DeviceTier.HIGH : DeviceTier.MID;
      }
      return DeviceTier.MID;
    }

    // 3. Per-app ART heap memory class fallback if totalMem was unavailable.
    if (Number.isFinite(memoryClassMb) && memoryClassMb > 0 && memoryClassMb <= 192) {
      return DeviceTier.LOW;
    }

    // 4. Fallback heuristic for older APKs before native RAM probe shipped:
    //    Use physical pixel resolution (dp * scale), Android API level, and known budget models.
    const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 2;
    const minPhysicalPx = Math.round(Math.min(width, height) * safeScale);
    const isOldAndroid = apiLevel > 0 && apiLevel <= 29; // Android 10 or older
    const isBudgetModel = Boolean(model && BUDGET_ANDROID_MODEL_RE.test(model.trim()));
    const isLowResOrLowDensity = minPhysicalPx < 720 || safeScale < 2;

    if (isOldAndroid || isBudgetModel || isLowResOrLowDensity) {
      return DeviceTier.LOW;
    }

    // Never assume HIGH on Android without verified >= 8 GB RAM.
    return DeviceTier.MID;
  }

  return DeviceTier.MID;
}

export function getDeviceTier() {
  if (cachedTier) return cachedTier;

  const { os, apiLevel, model } = getPlatformInfo();
  const { width, height, scale } = getDimensions();
  const hw = os === 'android' || os === 'ios' ? getNativeHardwareInfo() : null;

  cachedTier = classifyDeviceTier({
    platform: os,
    width,
    height,
    scale,
    apiLevel: hw?.apiLevel || apiLevel,
    model,
    totalMemoryBytes: hw?.totalMemoryBytes || 0,
    isLowRamDevice: Boolean(hw?.isLowRamDevice),
    memoryClassMb: hw?.memoryClassMb || 0,
    cpuCores: hw?.cpuCores || 0,
  });
  return cachedTier;
}

/**
 * Returns optimized configuration for message lists (FlatList / FlashList)
 */
export function getFlatListPerformanceConfig() {
  const tier = getDeviceTier();
  const { os: platform } = getPlatformInfo();

  switch (tier) {
    case DeviceTier.LOW:
      return {
        initialNumToRender: 8,
        maxToRenderPerBatch: 5,
        windowSize: 5,
        removeClippedSubviews: true,
        updateCellsBatchingPeriod: 60,
        decryptionBatchSize: 6,
        enableHeavyDecorations: false,
      };
    case DeviceTier.MID:
      return {
        initialNumToRender: 12,
        maxToRenderPerBatch: 8,
        windowSize: 7,
        removeClippedSubviews: platform === 'android',
        updateCellsBatchingPeriod: 40,
        decryptionBatchSize: 15,
        enableHeavyDecorations: platform !== 'android',
      };
    case DeviceTier.HIGH:
    default:
      return {
        initialNumToRender: 16,
        maxToRenderPerBatch: 12,
        windowSize: 11,
        removeClippedSubviews: false,
        updateCellsBatchingPeriod: 30,
        decryptionBatchSize: 30,
        enableHeavyDecorations: true,
      };
  }
}

/**
 * Returns GPU/RAM-aware image carousel & heavy visual effect budgets.
 * Keeps Android LOW & MID free of multi-layer MaskedView + offscreen blur bitmaps.
 */
export function getMediaPerformanceConfig() {
  const tier = getDeviceTier();
  const { os: platform } = getPlatformInfo();

  if (platform === 'android') {
    if (tier === DeviceTier.HIGH) {
      return {
        carouselRenderRadius: 1,
        enableTopPhotoBlur: false,
        enableFooterPhotoBlur: true,
        footerBlurRadius: 24,
        neighborImagePriority: 'low',
      };
    }
    return {
      carouselRenderRadius: 1,
      enableTopPhotoBlur: false,
      enableFooterPhotoBlur: false,
      footerBlurRadius: 0,
      neighborImagePriority: 'low',
    };
  }

  return {
    carouselRenderRadius: 1,
    enableTopPhotoBlur: true,
    enableFooterPhotoBlur: true,
    footerBlurRadius: 44,
    neighborImagePriority: tier === DeviceTier.HIGH ? 'normal' : 'low',
  };
}
