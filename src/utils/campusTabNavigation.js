const tabNames = new Set(['home', 'discover', 'chat', 'meetup', 'me']);
export function selectCampusTab(state, navigation, name) {
  if (!tabNames.has(name)) return;
  const route = state.routes.find(candidate => candidate.name === name);
  if (!route) return;
  const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
  if (state.routes[state.index]?.key !== route.key && !event.defaultPrevented) {
    // Target the existing navigator; never reset/replace the nested stacks.
    navigation.dispatch({ type: 'NAVIGATE', payload: { name: route.name, params: route.params }, target: state.key });
  }
}
