import { campusHoldsSpot, distanceMeters, isNearCampus } from './campusRadius.js';
import { getSpotCoordinates } from './mapCoordinates.js';

export const NEARBY_PLACE_RADIUS_METERS = 1000;
export const placeSelectionScope = spot => spot?.location?.scope === 'offCampus' || spot?.location?.offCampus === true ? 'offCampus' : 'campus';

export function isSelectableCampusPlace(campus, spot, scope = 'campus') {
  if (!campus || !spot) return false;
  if (scope === 'offCampus') {
    // The server resolves and checks the public venue; arbitrary off-campus pins
    // cannot be identified as public places and are not offered in this mode.
    return spot.location?.kind === 'google' && placeSelectionScope(spot) === 'offCampus'
      && spot.location?.campusId === campus.id && isNearCampus(campus, getSpotCoordinates(spot));
  }
  if (placeSelectionScope(spot) !== 'campus') return false;
  return campusHoldsSpot(campus, spot);
}

export function nearbyCampusPlaces(spots, campus, profile) {
  const origin = profile?.locationEnabled !== false ? getSpotCoordinates(profile) : null;
  if (!campus || !origin) return [];
  return spots.filter(spot => campusHoldsSpot(campus, spot) && getSpotCoordinates(spot))
    .map(spot => ({ spot, meters: distanceMeters(origin, getSpotCoordinates(spot)) }))
    .filter(entry => entry.meters <= NEARBY_PLACE_RADIUS_METERS)
    .sort((a, b) => a.meters - b.meters || String(a.spot.id).localeCompare(String(b.spot.id)))
    .map(entry => entry.spot);
}
