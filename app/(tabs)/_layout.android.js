import React from 'react';
import JsTabsLayout from '../../src/components/JsTabsLayout';
import FloatingGlassTabBar, { FloatingTabBarInsetProvider } from '../../src/components/FloatingGlassTabBar';

// Android: same tabs, guards and badges as the shared JS layout, with the
// iOS 26-style floating glass tab bar drawn over the scenes.
const renderTabBar = (props) => <FloatingGlassTabBar {...props} />;

export default function AndroidTabLayout() {
  return (
    <FloatingTabBarInsetProvider>
      <JsTabsLayout tabBar={renderTabBar} />
    </FloatingTabBarInsetProvider>
  );
}
