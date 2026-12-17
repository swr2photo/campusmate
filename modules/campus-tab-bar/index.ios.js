import { requireNativeView, requireOptionalNativeModule } from 'expo';
let CampusTabBar = null;
try {
  if (requireOptionalNativeModule('CampusTabBar')?.isSupported()) {
    CampusTabBar = requireNativeView('CampusTabBar');
  }
} catch { /* Expo Go/older binaries retain the existing JS bar. */ }
export default CampusTabBar;
