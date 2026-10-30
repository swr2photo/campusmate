import { CAMPUS_CENTER } from './mapCoordinates';
export const PSU_HAT_YAI = CAMPUS_CENTER;
export const PARTY_RADIUS_METERS = 3000;

export function distanceFromCampusMeters(point) {
  const rad = Math.PI / 180;
  const dLat = (point.latitude - PSU_HAT_YAI.latitude) * rad;
  const dLng = (point.longitude - PSU_HAT_YAI.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(point.latitude * rad) * Math.cos(PSU_HAT_YAI.latitude * rad) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function isWithinPartyRadius(point) {
  return Number.isFinite(point?.latitude) && Number.isFinite(point?.longitude)
    && distanceFromCampusMeters(point) <= PARTY_RADIUS_METERS;
}

// Campus scoping. `campus` is the summary listSpots returns:
// { id, name, latitude, longitude, radiusMeters, offCampusRadiusMeters }.
export const OFF_CAMPUS_RADIUS_METERS = 10000;

export function distanceMeters(from, to) {
  if (![from, to].every(validCampusPoint)) return Infinity;
  const rad = Math.PI / 180;
  const dLat = (to.latitude - from.latitude) * rad;
  const dLng = (to.longitude - from.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(from.latitude * rad) * Math.cos(to.latitude * rad) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function validCampusPoint(point) {
  return Number.isFinite(point?.latitude) && Math.abs(point.latitude) <= 90
    && Number.isFinite(point?.longitude) && Math.abs(point.longitude) <= 180;
}

export function isWithinCampus(campus, point) {
  return validCampusPoint(campus) && Number.isFinite(campus.radiusMeters) && campus.radiusMeters > 0
    && distanceMeters(campus, point) <= campus.radiusMeters;
}

export function isNearCampus(campus, point) {
  return Boolean(campus) && distanceMeters(campus, point) <= (campus.offCampusRadiusMeters || OFF_CAMPUS_RADIUS_METERS);
}

// Known metadata and coordinates must agree. Missing metadata never implies PSU.
export function campusHoldsSpot(campus, spot) {
  if (!campus) return false;
  if (spot?.campusId && spot.campusId !== campus.id) return false;
  const latitude = Number.isFinite(spot?.latitude) ? spot.latitude : spot?.lat;
  const longitude = Number.isFinite(spot?.longitude) ? spot.longitude : spot?.lng;
  if (latitude != null || longitude != null) return isWithinCampus(campus, { latitude, longitude });
  return spot?.campusId === campus.id;
}
