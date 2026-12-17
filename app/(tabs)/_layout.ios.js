// iOS uses the system tab bar (UITabBarController / Liquid Glass on iOS 26+).
// Android and web keep the JS tabs in ./_layout.js. The explicit `.ios` path is
// required: expo-router's route context also bundles this file for Android.
export { default } from '../../src/components/NativeTabsLayout.ios';
