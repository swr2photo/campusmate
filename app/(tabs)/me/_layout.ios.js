import React from 'react';
import DeferUntilFocused from '../../../src/components/DeferUntilFocused';
// Exact path: on iOS a bare './_layout' would resolve back to this file.
import SharedLayout from 'campusmate-exact/./_layout.js';

// iOS native tabs mount every tab at launch; build this one on first visit.
export default function DeferredTabLayout() {
  return (
    <DeferUntilFocused>
      <SharedLayout />
    </DeferUntilFocused>
  );
}
