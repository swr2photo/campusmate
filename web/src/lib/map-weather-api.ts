import { RUST_ADMIN, rustAdmin } from './rust-admin';

export const PSU_CENTER = { latitude: 7.0086, longitude: 100.4984 };

export type WeatherHourlyPoint = {
  time: string;
  hourLabel: string;
  temp: number;
  rainProb: number;
  code: number;
  emoji: string;
};

export type CampusWeatherSnapshot = {
  temperature: number;
  apparentTemperature: number;
  humidity: number;
  windSpeed: number;
  precipitation: number;
  rainProbability: number;
  cloudCover: number;
  uvIndex: number;
  pm25: number | null;
  usAqi: number | null;
  aqiLabel: string;
  aqiColor: string;
  condition: 'sunny' | 'cloudy' | 'rainy' | 'night';
  label: string;
  emoji: string;
  isDay: boolean;
  recommendation: string;
  outdoorScore: number; // 0 - 100
  hourly: WeatherHourlyPoint[];
  updatedAt: number;
};

export type MapDiscoveredPlace = {
  id: string;
  name: string;
  description: string;
  category: string;
  categoryLabel: string;
  group: string;
  emoji: string;
  busyTime: string;
  rating: string;
  latitude: number;
  longitude: number;
  source: 'google' | 'osm' | 'overpass';
  photoUrl?: string;
  photoCredit?: string;
  rawType?: string;
};

export type WikimediaPhotoCandidate = {
  title: string;
  url: string;
  thumbnailUrl: string;
  credit: string;
  license: string;
  sourceUrl: string;
};

function weatherCodeToMeta(code: number, isDay = true, wind = 0, cloud = 0, precip = 0): {
  condition: 'sunny' | 'cloudy' | 'rainy' | 'night';
  label: string;
  emoji: string;
} {
  const isRain = (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95 || precip >= 0.2;
  if (isRain) {
    if (code >= 95) return { condition: 'rainy', label: 'ฝนฟ้าคะนอง', emoji: '⛈️' };
    if ([65, 67, 82].includes(code) || precip >= 4) return { condition: 'rainy', label: 'ฝนตกหนัก', emoji: '🌧️' };
    if (code >= 51 && code <= 57) return { condition: 'rainy', label: 'ฝนปรอย', emoji: '🌦️' };
    return { condition: 'rainy', label: isDay ? 'ฝนพรำ' : 'ฝนตกยามค่ำ', emoji: '🌧️' };
  }
  if (code === 45 || code === 48) {
    return { condition: isDay ? 'cloudy' : 'night', label: isDay ? 'หมอกลงบางๆ' : 'หมอกยามค่ำ', emoji: '🌫️' };
  }
  if (!isDay) {
    if (cloud >= 70) return { condition: 'night', label: 'คืนนี้ฟ้าครึ้ม', emoji: '☁️' };
    if (cloud >= 35) return { condition: 'night', label: 'คืนนี้มีเมฆบางส่วน', emoji: '🌙' };
    return { condition: 'night', label: 'คืนฟ้าโปร่ง', emoji: '🌙' };
  }
  if (code <= 1 && cloud < 55) {
    return { condition: 'sunny', label: cloud < 25 ? 'แดดสดใส' : 'แดดปนเมฆ', emoji: '☀️' };
  }
  const windy = wind >= 22 ? ' ลมแรง' : wind >= 12 ? ' ลมเย็น' : '';
  return {
    condition: 'cloudy',
    label: `${cloud >= 80 || code >= 3 ? 'ฟ้าครึ้ม' : 'เมฆบางส่วน'}${windy}`,
    emoji: '⛅',
  };
}

function getAqiMeta(usAqi: number | null): { label: string; color: string } {
  if (usAqi == null || !Number.isFinite(usAqi)) return { label: 'ปกติ', color: '#10b981' };
  if (usAqi <= 50) return { label: 'อากาศดีมาก', color: '#10b981' };
  if (usAqi <= 100) return { label: 'ปานกลาง', color: '#f59e0b' };
  if (usAqi <= 150) return { label: 'เริ่มมีผลต่อกลุ่มเสี่ยง', color: '#f97316' };
  return { label: 'ไม่ดีต่อสุขภาพ', color: '#ef4444' };
}

export async function fetchCampusWeatherLive(
  lat = PSU_CENTER.latitude,
  lng = PSU_CENTER.longitude,
): Promise<CampusWeatherSnapshot> {
  const weatherUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}` +
    '&current=temperature_2m,apparent_temperature,relative_humidity_2m,is_day,precipitation,weather_code,cloud_cover,wind_speed_10m,uv_index' +
    '&hourly=temperature_2m,precipitation_probability,weather_code,is_day' +
    '&forecast_hours=12&timezone=Asia%2FBangkok';

  const aqiUrl =
    `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}` +
    '&current=pm2_5,us_aqi&timezone=Asia%2FBangkok';

  const [weatherRes, aqiRes] = await Promise.allSettled([
    fetch(weatherUrl),
    fetch(aqiUrl),
  ]);

  if (weatherRes.status !== 'fulfilled' || !weatherRes.value.ok) {
    throw new Error('ไม่สามารถดึงข้อมูลสภาพอากาศจาก Open-Meteo ได้');
  }

  const data = await weatherRes.value.json();
  const cur = data?.current || {};
  const isDay = cur.is_day === 1;
  const code = Number(cur.weather_code ?? 0);
  const windSpeed = Math.round(Number(cur.wind_speed_10m ?? 0));
  const cloudCover = Math.round(Number(cur.cloud_cover ?? 0));
  const precipitation = Number(cur.precipitation ?? 0);
  const temperature = Math.round(Number(cur.temperature_2m ?? 30));
  const apparentTemperature = Math.round(Number(cur.apparent_temperature ?? temperature));
  const humidity = Math.round(Number(cur.relative_humidity_2m ?? 70));
  const uvIndex = Number(Number(cur.uv_index ?? 0).toFixed(1));

  let pm25: number | null = null;
  let usAqi: number | null = null;
  if (aqiRes.status === 'fulfilled' && aqiRes.value.ok) {
    try {
      const aqiData = await aqiRes.value.json();
      if (Number.isFinite(aqiData?.current?.pm2_5)) pm25 = Number(aqiData.current.pm2_5.toFixed(1));
      if (Number.isFinite(aqiData?.current?.us_aqi)) usAqi = Math.round(aqiData.current.us_aqi);
    } catch {}
  }

  const hourlyTimes: string[] = data?.hourly?.time || [];
  const hourlyTemps: number[] = data?.hourly?.temperature_2m || [];
  const hourlyRainProbs: number[] = data?.hourly?.precipitation_probability || [];
  const hourlyCodes: number[] = data?.hourly?.weather_code || [];
  const hourlyIsDay: number[] = data?.hourly?.is_day || [];

  const hourly: WeatherHourlyPoint[] = hourlyTimes.slice(0, 8).map((timeStr, idx) => {
    const dt = new Date(timeStr);
    const hourLabel = Number.isNaN(dt.getTime())
      ? String(timeStr).slice(-5)
      : dt.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', hour12: false });
    const hCode = Number(hourlyCodes[idx] ?? code);
    const hDay = (hourlyIsDay[idx] ?? 1) === 1;
    const meta = weatherCodeToMeta(hCode, hDay);
    return {
      time: timeStr,
      hourLabel,
      temp: Math.round(Number(hourlyTemps[idx] ?? temperature)),
      rainProb: Math.round(Number(hourlyRainProbs[idx] ?? 0)),
      code: hCode,
      emoji: meta.emoji,
    };
  });

  const rainProbability = hourly.length > 0
    ? Math.max(hourly[0].rainProb, hourly[1]?.rainProb ?? 0)
    : (precipitation > 0 ? 85 : 15);

  const meta = weatherCodeToMeta(code, isDay, windSpeed, cloudCover, precipitation);
  const aqiMeta = getAqiMeta(usAqi);

  // Compute outdoor suitability score (0 - 100) & smart campus recommendation
  let outdoorScore = 90;
  if (meta.condition === 'rainy' || rainProbability >= 65) outdoorScore -= 55;
  else if (rainProbability >= 40) outdoorScore -= 25;
  if (temperature >= 35 || apparentTemperature >= 39) outdoorScore -= 25;
  if (uvIndex >= 8) outdoorScore -= 15;
  if (usAqi && usAqi > 100) outdoorScore -= 20;
  outdoorScore = Math.max(5, Math.min(100, outdoorScore));

  let recommendation = 'อากาศกำลังดี เหมาะกับทั้งกิจกรรมกลางแจ้งริมอ่างเก็บน้ำ และนัดเจอเพื่อนตามคาเฟ่';
  if (meta.condition === 'rainy' || rainProbability >= 60) {
    recommendation = '🌧️ มีโอกาสฝนตกสูง แนะนำเลือกสถานที่ในร่ม เช่น หอสมุดคุณหญิงหลง, LRC, ยิมเนเซียม หรือคาเฟ่ในอาคาร';
  } else if (uvIndex >= 8 || apparentTemperature >= 38) {
    recommendation = '☀️ แดดแรงและอากาศร้อน แนะนำคาเฟ่แอร์เย็นๆ หรือโซนอ่านหนังสือ Co-working Space ช่วงกลางวัน แล้วค่อยออกกำลังกายหลัง 16:30 น.';
  } else if (!isDay) {
    recommendation = '🌙 ช่วงค่ำอากาศสบาย เหมาะกับโซนอ่านหนังสือ 24 ชม. (หอสมุด KYL), วิ่งรอบสนามกีฬากลาง หรือหาของกินโซนโรงช้าง';
  }

  return {
    temperature,
    apparentTemperature,
    humidity,
    windSpeed,
    precipitation,
    rainProbability,
    cloudCover,
    uvIndex,
    pm25,
    usAqi,
    aqiLabel: aqiMeta.label,
    aqiColor: aqiMeta.color,
    condition: meta.condition,
    label: meta.label,
    emoji: meta.emoji,
    isDay,
    recommendation,
    outdoorScore,
    hourly,
    updatedAt: Date.now(),
  };
}

/**
 * Classifies an OSM/Google place tag or name into CampusMate spot schema fields.
 */
export function classifyPlaceToSpotMeta(
  name: string,
  tags: Record<string, string> = {},
  rawType = '',
): {
  category: string;
  categoryLabel: string;
  group: string;
  emoji: string;
  busyTime: string;
} {
  const lower = `${name} ${rawType} ${tags.amenity || ''} ${tags.leisure || ''} ${tags.sport || ''} ${tags.tourism || ''} ${tags.building || ''} ${tags.shop || ''}`.toLowerCase();

  if (
    tags.amenity === 'cafe' ||
    tags.shop === 'coffee' ||
    tags.cuisine?.includes('coffee') ||
    /คาเฟ่|กาแฟ|cafe|coffee|bistro|tea|ชานม|เบเกอรี่|bakery|starbucks|amazon/i.test(lower)
  ) {
    return {
      category: 'cafe',
      categoryLabel: 'คาเฟ่ & เครื่องดื่ม',
      group: 'คาเฟ่และร้านกาแฟ (Cafes)',
      emoji: '☕',
      busyTime: 'คนเยอะช่วง 11:30–14:00',
    };
  }

  if (
    tags.amenity === 'library' ||
    tags.amenity === 'college' ||
    tags.amenity === 'university' ||
    tags.building === 'university' ||
    /หอสมุด|ห้องสมุด|library|lrc|co-working|coworking|เรียนรวม|อ่านหนังสือ|คณะ|ภาควิชา|faculty|building|ตึก/i.test(lower)
  ) {
    return {
      category: 'study',
      categoryLabel: 'อ่านหนังสือ & ทำงานกลุ่ม',
      group: 'โซนอ่านหนังสือ / Co-working Space',
      emoji: '📚',
      busyTime: 'คนเยอะช่วง 13:00–18:00',
    };
  }

  if (
    tags.leisure === 'fitness_centre' ||
    tags.leisure === 'fitness_station' ||
    /ฟิตเนส|fitness|gym|เวท/i.test(lower)
  ) {
    return {
      category: 'gym',
      categoryLabel: 'ฟิตเนส & ยิม',
      group: 'สนามกีฬา และออกกำลังกาย (Sports & Fitness)',
      emoji: '💪',
      busyTime: 'คนเยอะช่วง 16:30–20:00',
    };
  }

  if (
    tags.leisure === 'track' ||
    /วิ่ง|running|jogging|ลู่วิ่ง/i.test(lower)
  ) {
    return {
      category: 'running',
      categoryLabel: 'วิ่ง & เดินออกกำลังกาย',
      group: 'สนามกีฬา และออกกำลังกาย (Sports & Fitness)',
      emoji: '🏃',
      busyTime: 'คนเยอะช่วง 17:00–19:30',
    };
  }

  if (
    tags.leisure === 'sports_centre' ||
    tags.leisure === 'stadium' ||
    tags.leisure === 'pitch' ||
    tags.leisure === 'swimming_pool' ||
    Boolean(tags.sport) ||
    /สนามกีฬา|ยิม|เทนนิส|แบดมินตัน|สระว่ายน้ำ|บาส|ฟุตบอล|วอลเลย์บอล|เปตอง|stadium|sport|court/i.test(lower)
  ) {
    return {
      category: 'sports',
      categoryLabel: 'สนามกีฬา & ออกกำลังกาย',
      group: 'สนามกีฬา และออกกำลังกาย (Sports & Fitness)',
      emoji: '🏟️',
      busyTime: 'คนเยอะช่วง 16:30–19:30',
    };
  }

  if (
    tags.amenity === 'restaurant' ||
    tags.amenity === 'food_court' ||
    tags.amenity === 'fast_food' ||
    tags.amenity === ' canteen' ||
    /โรงอาหาร|โรงช้าง|ศูนย์อาหาร|ร้านอาหาร|canteen|food|ตลาดนัด/i.test(lower)
  ) {
    return {
      category: 'dining',
      categoryLabel: 'โรงอาหาร & ร้านอาหาร',
      group: 'โซนนั่งเล่นและพักผ่อนหย่อนใจ (Chill & Relax Zones)',
      emoji: '🍜',
      busyTime: 'คนเยอะช่วง 11:30–13:30 และ 17:00–19:00',
    };
  }

  return {
    category: 'chill',
    categoryLabel: 'โซนพักผ่อน & จุดนัดพบ',
    group: 'โซนนั่งเล่นและพักผ่อนหย่อนใจ (Chill & Relax Zones)',
    emoji: '🌿',
    busyTime: 'คนเยอะช่วง 16:30–19:00',
  };
}

function slugifySpotId(name: string, lat: number, lng: number): string {
  const ascii = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  const coordHash = `${Math.abs(Math.round(lat * 10000) % 1000)}${Math.abs(Math.round(lng * 10000) % 1000)}`;
  return `spot-${ascii || 'map'}-${coordHash}`;
}

/**
 * Reverse geocodes a clicked point on the map into a real place name & metadata.
 */
export async function reverseGeocodeMapPoint(
  lat: number,
  lng: number,
  campusNameTh = 'ม.อ. หาดใหญ่',
): Promise<MapDiscoveredPlace | null> {
  const url =
    `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}` +
    '&zoom=18&addressdetails=1&extratags=1&namedetails=1&accept-language=th,en';

  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) return null;
  const data = await res.json();
  if (!data || data.error) return null;

  const tags: Record<string, string> = data.extratags || {};
  const addr = data.address || {};
  const rawName =
    data.namedetails?.['name:th'] ||
    data.namedetails?.name ||
    data.name ||
    addr.amenity ||
    addr.building ||
    addr.university ||
    addr.leisure ||
    addr.road ||
    `จุดนัดพบใน ${campusNameTh}`;

  const meta = classifyPlaceToSpotMeta(rawName, tags, `${data.category || ''} ${data.type || ''}`);
  const descParts = [
    addr.university,
    addr.suburb || addr.Floating || addr.neighbourhood,
    addr.city || addr.town || addr.province || campusNameTh,
  ].filter(Boolean);

  return {
    id: slugifySpotId(rawName, lat, lng),
    name: String(rawName).trim(),
    description: descParts.length > 0
      ? `${rawName} (${descParts.join(' · ')}) ดึงพิกัดจากแผนที่โดยตรง`
      : `${rawName} บริเวณ ${campusNameTh}`,
    category: meta.category,
    categoryLabel: meta.categoryLabel,
    group: meta.group,
    emoji: meta.emoji,
    busyTime: meta.busyTime,
    rating: '4.7',
    latitude: Number(lat.toFixed(6)),
    longitude: Number(lng.toFixed(6)),
    source: 'osm',
    rawType: `${data.category || ''}:${data.type || ''}`,
  };
}

function haversineKmBetween(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/**
 * Searches real places around the selected university campus
 * from OpenStreetMap Nominatim (bounded to the campus area), Overpass API,
 * and Backend Google Places (only when within range of the selected campus).
 */
export async function searchPlacesFromMap(
  query: string,
  centerLat = PSU_CENTER.latitude,
  centerLng = PSU_CENTER.longitude,
  radiusMeters = 2500,
  campusNameTh = '',
): Promise<MapDiscoveredPlace[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const results: MapDiscoveredPlace[] = [];
  const seenKeys = new Set<string>();
  const maxDistanceKm = Math.max(12, (radiusMeters / 1000) * 4);
  const isNearPsuHatYai = haversineKmBetween(centerLat, centerLng, PSU_CENTER.latitude, PSU_CENTER.longitude) <= 15;

  // 1. Try Backend Google Places RPC ONLY if searching near PSU Hat Yai or if the result is near the selected campus
  if (RUST_ADMIN && isNearPsuHatYai) {
    try {
      const searchQ = campusNameTh && !q.includes(campusNameTh) ? `${q} ${campusNameTh}` : q;
      const gpRes: any = await rustAdmin.rpc('searchCampusPlaces', { query: searchQ });
      const predictions = Array.isArray(gpRes?.places) ? gpRes.places.slice(0, 4) : [];
      const resolvedList = await Promise.allSettled(
        predictions.map((p: any) => rustAdmin.rpc('resolveCampusPlace', { placeId: p.placeId })),
      );
      for (let i = 0; i < resolvedList.length; i++) {
        const item = resolvedList[i];
        if (item.status === 'fulfilled' && item.value?.place) {
          const pl = item.value.place;
          const lat = Number(pl.latitude);
          const lng = Number(pl.longitude);
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            if (haversineKmBetween(centerLat, centerLng, lat, lng) > maxDistanceKm) {
              continue;
            }
            const name = String(pl.name || predictions[i]?.name || '').trim();
            const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
            seenKeys.add(key);
            const meta = classifyPlaceToSpotMeta(name);
            results.push({
              id: slugifySpotId(name, lat, lng),
              name,
              description: `${predictions[i]?.name || name} (ดึงข้อมูลจากแผนที่ ${campusNameTh || 'แคมปัส'})`,
              category: meta.category,
              categoryLabel: meta.categoryLabel,
              group: meta.group,
              emoji: meta.emoji,
              busyTime: meta.busyTime,
              rating: '4.8',
              latitude: Number(lat.toFixed(6)),
              longitude: Number(lng.toFixed(6)),
              source: 'google',
            });
          }
        }
      }
    } catch {
      // Fallback gracefully to OpenStreetMap
    }
  }

  // 2. Query OpenStreetMap Nominatim strictly bounded around the selected university campus first
  const delta = Math.max(0.035, (radiusMeters / 111000) * 2.2);
  const lon1 = (centerLng - delta).toFixed(4);
  const lat1 = (centerLat + delta).toFixed(4);
  const lon2 = (centerLng + delta).toFixed(4);
  const lat2 = (centerLat - delta).toFixed(4);
  const viewbox = `${lon1},${lat1},${lon2},${lat2}`;

  const queriesToTry = [
    { qText: q, bounded: 1 },
    ...(campusNameTh ? [{ qText: `${q} ${campusNameTh}`, bounded: 0 }] : []),
  ];

  for (const attempt of queriesToTry) {
    if (results.length >= 8) break;
    try {
      const osmUrl =
        `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=th&q=${encodeURIComponent(attempt.qText)}` +
        `&viewbox=${viewbox}&bounded=${attempt.bounded}&limit=12&addressdetails=1&extratags=1&namedetails=1&accept-language=th,en`;
      const res = await fetch(osmUrl, { headers: { Accept: 'application/json' } });
      if (res.ok) {
        const items = await res.json();
        if (Array.isArray(items)) {
          for (const item of items) {
            const lat = Number(item.lat);
            const lng = Number(item.lon);
            if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
            if (haversineKmBetween(centerLat, centerLng, lat, lng) > maxDistanceKm) continue;
            const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
            if (seenKeys.has(key)) continue;
            seenKeys.add(key);

            const rawName =
              item.namedetails?.['name:th'] ||
              item.name ||
              String(item.display_name || '').split(',')[0] ||
              q;
            const meta = classifyPlaceToSpotMeta(
              rawName,
              item.extratags || {},
              `${item.category || ''} ${item.type || ''}`,
            );
            results.push({
              id: slugifySpotId(rawName, lat, lng),
              name: String(rawName).trim(),
              description: String(item.display_name || rawName)
                .split(',')
                .slice(0, 3)
                .map((s: string) => s.trim())
                .join(' · '),
              category: meta.category,
              categoryLabel: meta.categoryLabel,
              group: meta.group,
              emoji: meta.emoji,
              busyTime: meta.busyTime,
              rating: '4.7',
              latitude: Number(lat.toFixed(6)),
              longitude: Number(lng.toFixed(6)),
              source: 'osm',
              rawType: `${item.category || ''}:${item.type || ''}`,
            });
          }
        }
      }
    } catch {}
  }

  // 3. If still few results, scan Overpass POIs around the selected university and filter by keyword
  if (results.length < 4) {
    try {
      const overpassPlaces = await discoverCampusPOIsFromMap(
        'all',
        centerLat,
        centerLng,
        radiusMeters,
        campusNameTh || 'แคมปัส',
      );
      const qLower = q.toLowerCase();
      const matched = overpassPlaces.filter(
        (p) =>
          p.name.toLowerCase().includes(qLower) ||
          p.categoryLabel.toLowerCase().includes(qLower) ||
          p.description.toLowerCase().includes(qLower),
      );
      for (const p of matched.length > 0 ? matched : overpassPlaces.slice(0, 6)) {
        const key = `${p.latitude.toFixed(4)},${p.longitude.toFixed(4)}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        results.push(p);
      }
    } catch {}
  }

  return results;
}

/**
 * Discovers real campus POIs around any selected Thai university campus directly from OpenStreetMap Overpass API.
 */
export async function discoverCampusPOIsFromMap(
  categoryFilter: 'all' | 'cafe' | 'study' | 'sports' | 'chill' = 'all',
  centerLat = PSU_CENTER.latitude,
  centerLng = PSU_CENTER.longitude,
  radiusMeters = 1800,
  campusNameTh = 'ม.อ. หาดใหญ่',
): Promise<MapDiscoveredPlace[]> {
  const lat = centerLat;
  const lng = centerLng;
  const radius = Math.min(3500, Math.max(1000, radiusMeters));

  let selector = `
    nwr["amenity"~"cafe|library|restaurant|food_court|university|college"](around:${radius},${lat},${lng});
    nwr["leisure"~"sports_centre|stadium|pitch|park|garden|fitness_centre|swimming_pool|track"](around:${radius},${lat},${lng});
    nwr["building"~"university|dormitory|library"](around:${radius},${lat},${lng});
  `;
  if (categoryFilter === 'cafe') {
    selector = `
      nwr["amenity"~"cafe|restaurant|food_court|ice_cream"](around:${radius},${lat},${lng});
      nwr["shop"~"coffee|bakery|tea"](around:${radius},${lat},${lng});
    `;
  } else if (categoryFilter === 'study') {
    selector = `
      nwr["amenity"~"library|university|college"](around:${radius},${lat},${lng});
      nwr["building"~"university|library|college"](around:${radius},${lat},${lng});
    `;
  } else if (categoryFilter === 'sports') {
    selector = `
      nwr["leisure"~"sports_centre|stadium|pitch|fitness_centre|swimming_pool|track"](around:${radius},${lat},${lng});
      nwr["sport"](around:${radius},${lat},${lng});
    `;
  } else if (categoryFilter === 'chill') {
    selector = `
      nwr["leisure"~"park|garden|nature_reserve"](around:${radius},${lat},${lng});
      nwr["natural"~"water"](around:${radius},${lat},${lng});
      nwr["tourism"~"museum|attraction|viewpoint"](around:${radius},${lat},${lng});
    `;
  }

  const query = `[out:json][timeout:12];(${selector});out center 40;`;
  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];

  let elements: any[] = [];
  for (const endpoint of endpoints) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
        body: `data=${encodeURIComponent(query)}`,
      });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json?.elements)) {
          elements = json.elements;
          break;
        }
      }
    } catch {}
  }

  const results: MapDiscoveredPlace[] = [];
  const seenNames = new Set<string>();

  for (const el of elements) {
    const tags = el.tags || {};
    const name = (tags['name:th'] || tags.name || tags['name:en'] || '').trim();
    if (!name || name.length < 2) continue;
    const normName = name.toLowerCase();
    if (seenNames.has(normName)) continue;

    const pLat = Number(el.lat ?? el.center?.lat);
    const pLng = Number(el.lon ?? el.center?.lon);
    if (!Number.isFinite(pLat) || !Number.isFinite(pLng)) continue;

    seenNames.add(normName);
    const meta = classifyPlaceToSpotMeta(name, tags);

    // Check if OSM tag has direct image or wikimedia commons reference
    let photoUrl: string | undefined;
    if (tags.image && /^https:\/\/.+\.(jpg|jpeg|png|webp)/i.test(tags.image)) {
      photoUrl = tags.image;
    }

    const descHints = [
      tags.description || tags['description:th'],
      tags.opening_hours ? `เวลาเปิด: ${tags.opening_hours}` : null,
      tags.operator || campusNameTh,
    ].filter(Boolean);

    results.push({
      id: slugifySpotId(name, pLat, pLng),
      name,
      description: descHints.join(' · ') || `${meta.categoryLabel} ในบริเวณ ${campusNameTh}`,
      category: meta.category,
      categoryLabel: meta.categoryLabel,
      group: meta.group,
      emoji: meta.emoji,
      busyTime: meta.busyTime,
      rating: '4.7',
      latitude: Number(pLat.toFixed(6)),
      longitude: Number(pLng.toFixed(6)),
      source: 'overpass',
      photoUrl,
    });
  }

  return results;
}

/**
 * Searches Wikimedia Commons for geo-tagged or keyword-matched photos near a spot,
 * so admins can pull photos from the map/commons and upload them directly to Cloudflare R2.
 */
export async function searchMapPhotosForSpot(
  lat: number,
  lng: number,
  spotName = '',
): Promise<WikimediaPhotoCandidate[]> {
  const candidates: WikimediaPhotoCandidate[] = [];
  const seenUrls = new Set<string>();

  const parsePages = (pagesObj: any) => {
    if (!pagesObj || typeof pagesObj !== 'object') return;
    for (const page of Object.values(pagesObj) as any[]) {
      const info = page?.imageinfo?.[0];
      if (!info) continue;
      const url = String(info.thumburl || info.url || '');
      const fullUrl = String(info.url || url);
      if (!url.startsWith('https://') || seenUrls.has(url)) continue;
      if (!/\.(jpg|jpeg|png|webp)$/i.test(fullUrl)) continue;
      seenUrls.add(url);
      const ext = info.extmetadata || {};
      const artist = String(ext.Artist?.value || 'Wikimedia Commons').replace(/<[^>]+>/g, '').trim();
      const license = String(ext.LicenseShortName?.value || 'CC BY-SA').trim();
      candidates.push({
        title: String(page.title || '').replace(/^File:/i, ''),
        url: fullUrl,
        thumbnailUrl: url,
        credit: artist.slice(0, 80) || 'Wikimedia Commons',
        license,
        sourceUrl: String(info.descriptionurl || 'https://commons.wikimedia.org'),
      });
    }
  };

  // 1. Geo-search around coordinates (within 2.5 km)
  try {
    const geoUrl =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=geosearch` +
      `&ggsprimary=all&ggsnamespace=6&ggsradius=2500&ggscoord=${lat.toFixed(5)}|${lng.toFixed(5)}` +
      `&ggslimit=12&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=960&format=json&origin=*`;
    const res = await fetch(geoUrl);
    if (res.ok) {
      const data = await res.json();
      parsePages(data?.query?.pages);
    }
  } catch {}

  // 2. Keyword search on Wikimedia Commons for Prince of Songkla University / Spot Name
  try {
    const searchQ = spotName
      ? `${spotName} Prince of Songkla University`
      : 'Prince of Songkla University Hat Yai';
    const textUrl =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search` +
      `&gsrsearch=${encodeURIComponent(`filetype:bitmap ${searchQ}`)}&gsrnamespace=6&gsrlimit=8` +
      `&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=960&format=json&origin=*`;
    const res = await fetch(textUrl);
    if (res.ok) {
      const data = await res.json();
      parsePages(data?.query?.pages);
    }
  } catch {}

  // 3. Fallback search for general Prince of Songkla University campus images if still few
  if (candidates.length < 4) {
    try {
      const fallbackUrl =
        `https://commons.wikimedia.org/w/api.php?action=query&generator=search` +
        `&gsrsearch=${encodeURIComponent('filetype:bitmap มหาวิทยาลัยสงขลานครินทร์ OR Prince of Songkla University')}&gsrnamespace=6&gsrlimit=8` +
        `&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=960&format=json&origin=*`;
      const res = await fetch(fallbackUrl);
      if (res.ok) {
        const data = await res.json();
        parsePages(data?.query?.pages);
      }
    } catch {}
  }

  return candidates.slice(0, 12);
}

/**
 * Fetches an external image URL as a Blob and uploads it directly to Cloudflare R2
 * so that the spot photo is hosted on our own Cloudflare R2 bucket.
 */
export async function transferRemotePhotoToR2(imageUrl: string): Promise<{ url: string; thumbnailUrl: string }> {
  const res = await fetch(imageUrl, { mode: 'cors' });
  if (!res.ok) throw new Error('ไม่สามารถดาวน์โหลดรูปภาพต้นทางได้');
  const blob = await res.blob();
  return rustAdmin.uploadImageToR2(blob);
}
