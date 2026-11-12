import { getSpotCoordinates } from './mapCoordinates.js';
import { getCampusById } from '../data/thaiUniversities.js';

/**
 * Returns the university name in Thai (e.g. "มหาวิทยาลัยสงขลานครินทร์").
 */
export function getSpotUniversityName(spot, fallbackCampus) {
  const campusId = spot?.campusId || fallbackCampus?.campusId || fallbackCampus?.id;
  if (campusId) {
    const info = getCampusById(campusId);
    if (info?.nameTh) return info.nameTh;
  }
  return spot?.universityName || fallbackCampus?.universityName || fallbackCampus?.name || 'มหาวิทยาลัยสงขลานครินทร์';
}

/**
 * Returns the short campus label in Thai (e.g. "ม.อ. หาดใหญ่", "ม.อ. ปัตตานี").
 */
export function getSpotCampusLabel(spot, fallbackCampus) {
  const campusId = spot?.campusId || fallbackCampus?.campusId || fallbackCampus?.id;
  if (campusId) {
    const info = getCampusById(campusId);
    if (info?.campusNameTh) {
      return info.campusNameTh.replace(/\s*\([^)]*\)$/, '');
    }
    if (info?.nameTh) return info.nameTh;
  }
  return spot?.campusName || fallbackCampus?.name || spot?.universityName || 'ม.อ. หาดใหญ่';
}

/**
 * Returns the full university and campus description in Thai
 * (e.g. "มหาวิทยาลัยสงขลานครินทร์ (ม.อ. หาดใหญ่)").
 */
export function getSpotUniversityFull(spot, fallbackCampus) {
  const campusId = spot?.campusId || fallbackCampus?.campusId || fallbackCampus?.id;
  if (campusId) {
    const info = getCampusById(campusId);
    if (info?.nameTh) {
      const shortCampus = info.campusNameTh ? info.campusNameTh.replace(/\s*\([^)]*\)$/, '') : '';
      if (shortCampus && !info.nameTh.includes(shortCampus)) {
        return `${info.nameTh} (${shortCampus})`;
      }
      return info.nameTh;
    }
  }
  return spot?.universityName || fallbackCampus?.universityName || fallbackCampus?.name || 'มหาวิทยาลัยสงขลานครินทร์ (ม.อ. หาดใหญ่)';
}

export function placeDetailRows(spot, fallbackCampus) {
  const point = getSpotCoordinates(spot);
  const uniFull = getSpotUniversityFull(spot, fallbackCampus);
  return [
    { icon: 'building.columns.fill', label: 'มหาวิทยาลัย', value: uniFull },
    { icon: 'tag.fill', label: 'ประเภทสถานที่', value: spot?.categoryLabel },
    { icon: 'square.grid.2x2.fill', label: 'หมวดกิจกรรม', value: spot?.group },
    { icon: 'mappin.and.ellipse', label: 'ที่อยู่', value: spot?.address || spot?.formattedAddress },
    { icon: 'location.fill', label: 'ระยะทางจากคุณ', value: spot?.distance },
    { icon: 'star.fill', label: 'คะแนนสถานที่', value: spot?.rating != null ? `${spot.rating} / 5` : null },
    { icon: 'person.2.fill', label: 'ช่วงเวลาคนเยอะ', value: spot?.busyTime },
    { icon: 'clock.fill', label: 'เวลาเปิด', value: Array.isArray(spot?.openingHours) ? spot.openingHours.join('\n') : (typeof spot?.openingHours === 'string' ? spot.openingHours : null) },
    { icon: 'calendar', label: 'นัดหมายของคุณ', value: spot?.schedule?.date ? `${spot.schedule.date} · ${spot.schedule.startTime || ''}–${spot.schedule.endTime || ''}` : spot?.scheduledAt },
    { icon: 'map.fill', label: 'พิกัดสถานที่', value: point ? `${point.latitude.toFixed(6)}, ${point.longitude.toFixed(6)}` : null },
  ].filter((row) => row.value != null && row.value !== '');
}
