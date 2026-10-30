import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useAppFeed } from './AppContext';
import { THAI_UNIVERSITY_CAMPUSES } from '../data/thaiUniversities';

// Live weather for a campus, used to tint banners, backdrops and the
// mascot's outfit. By default the user's own campus (from listSpots); the
// campus map asks for whichever campus it shows. Only campus centre
// coordinates are sent (never the person's location). Open-Meteo needs no
// key; offline we estimate from the sun so the UI still has a sensible mood.
const CAMPUS = { latitude: 7.0069, longitude: 100.4987 };
const DEFAULT_PLACE = { key: 'psu-hatyai', label: 'ม.อ. หาดใหญ่', ...CAMPUS };
const endpoint = ({ latitude, longitude }) => `https://api.open-meteo.com/v1/forecast?latitude=${latitude.toFixed(4)}&longitude=${longitude.toFixed(4)}`
  + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,is_day,weather_code,wind_speed_10m,cloud_cover,precipitation,uv_index'
  + '&hourly=temperature_2m,precipitation_probability,weather_code'
  + '&daily=sunrise,sunset&forecast_days=2&forecast_hours=8&timeformat=unixtime&timezone=Asia%2FBangkok';
// Rain only when the last 15 minutes actually had some. Model weather codes
// alone often say drizzle or showers over a dry campus.
const RAIN_MM = 0.1;
// Open-Meteo's current conditions update every 15 minutes.
const REFRESH_MS = 15 * 60 * 1000;
const TIMEOUT_MS = 8000;
// Day and night follow the real sunrise and sunset, checked this often.
const SUN_CHECK_MS = 60 * 1000;
// A reading older than this no longer describes the sky.
const STALE_MS = 90 * 60 * 1000;

const rad = Math.PI / 180;
const DAY_MS = 86400000;
const J1970 = 2440588;
const J2000 = 2451545;

/** Sunrise and sunset (ms) around `ms` at a place; the usual solar formulas, within a minute or two. */
export function sunTimes(ms, latitude = CAMPUS.latitude, longitude = CAMPUS.longitude) {
  const lw = -longitude * rad;
  const phi = latitude * rad;
  const days = ms / DAY_MS - 0.5 + J1970 - J2000;
  const cycle = Math.round(days - 0.0009 - lw / (2 * Math.PI));
  const approx = 0.0009 + lw / (2 * Math.PI) + cycle;
  const anomaly = rad * (357.5291 + 0.98560028 * approx);
  const center = rad * (1.9148 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly) + 0.0003 * Math.sin(3 * anomaly));
  const ecliptic = anomaly + center + rad * 102.9372 + Math.PI;
  const declination = Math.asin(Math.sin(ecliptic) * Math.sin(rad * 23.4397));
  const correction = 0.0053 * Math.sin(anomaly) - 0.0069 * Math.sin(2 * ecliptic);
  const transit = J2000 + approx + correction;
  const hourAngle = Math.acos((Math.sin(-0.833 * rad) - Math.sin(phi) * Math.sin(declination)) / (Math.cos(phi) * Math.cos(declination)));
  const set = J2000 + 0.0009 + (hourAngle + lw) / (2 * Math.PI) + cycle + correction;
  const rise = transit - (set - transit);
  const toMs = (julian) => (julian + 0.5 - J1970) * DAY_MS;
  return { sunrise: toMs(rise), sunset: toMs(set) };
}

/** Whether the sun is up at `now`, from the forecast's times when it has them. */
export function isDaytime(now = Date.now(), days = [], place = CAMPUS) {
  const today = days.find((day) => now >= day.sunrise - DAY_MS / 2 && now < day.sunrise + DAY_MS / 2);
  const { sunrise, sunset } = today || sunTimes(now, place.latitude, place.longitude);
  return now >= sunrise && now < sunset;
}

/**
 * The scene (sunny | rainy | cloudy | night, which the backdrops draw) and a
 * precise label for it, from a WMO weather code plus cloud cover and rain.
 */
export function describeWeather({ code, isDay, wind = 0, cloud = null, precipitation = 0, nearSunset = false }) {
  const clouds = Number.isFinite(cloud) ? cloud : code >= 3 ? 90 : code === 2 ? 60 : code === 1 ? 30 : 10;
  if (precipitation >= RAIN_MM) {
    // 15-minute sums: 2 mm is about 8 mm an hour, heavy rain.
    const label = code >= 95 ? 'ฝนฟ้าคะนอง'
      : [65, 67, 82].includes(code) || precipitation >= 2 ? 'ฝนตกหนัก'
        : precipitation < 0.3 ? 'ฝนปรอย'
          : isDay ? 'ฝนพรำ' : 'ฝนตกยามค่ำ';
    return { condition: 'rainy', label };
  }
  const fog = code === 45 || code === 48;
  if (!isDay) {
    return { condition: 'night', label: fog ? 'หมอกยามค่ำ' : clouds >= 70 ? 'คืนนี้ฟ้าครึ้ม' : clouds >= 35 ? 'คืนนี้มีเมฆ' : 'คืนฟ้าโปร่ง' };
  }
  if (fog) return { condition: 'cloudy', label: 'หมอกลง' };
  if (code <= 1 && clouds < 60 && wind < 30) {
    return { condition: 'sunny', label: nearSunset ? 'แดดยามเย็น' : clouds < 25 ? 'แดดสดใส' : 'แดดปนเมฆ' };
  }
  const windy = wind >= 25 ? ' ลมแรง' : wind >= 12 ? ' ลมเย็น' : '';
  return { condition: 'cloudy', label: `${clouds >= 85 || code >= 3 ? 'ฟ้าครึ้ม' : 'เมฆเยอะ'}${windy}` };
}

/** Kept for callers that only need the scene. */
export function conditionFromWeather(reading) {
  return describeWeather(reading).condition;
}

export const WEATHER_THEMES = {
  sunny: {
    label: 'แดดสดใส', icon: 'sun.max.fill',
    gradient: ['#FFF1C2', '#FFD27A'], gradientDark: ['#4A3612', '#2A1E0B'],
    accent: '#E8A317', ink: '#4A3305', inkDark: '#FFF4D6',
  },
  rainy: {
    label: 'ฝนพรำ', icon: 'cloud.rain.fill',
    gradient: ['#D7E3F1', '#9DB6D3'], gradientDark: ['#1D2B3B', '#111A24'],
    accent: '#3D7BD9', ink: '#15263B', inkDark: '#E3EEFB',
  },
  cloudy: {
    label: 'ฟ้าครึ้ม ลมเย็น', icon: 'cloud.sun.fill',
    gradient: ['#E4F0FF', '#C3DBF6'], gradientDark: ['#1E2C3D', '#142030'],
    accent: '#5B8DEF', ink: '#16294A', inkDark: '#E4EEFF',
  },
  night: {
    label: 'ท้องฟ้ายามค่ำ', icon: 'moon.stars.fill',
    gradient: ['#252B52', '#11152C'], gradientDark: ['#1B2042', '#0B0E1F'],
    accent: '#F5C451', ink: '#F4F2FF', inkDark: '#F4F2FF',
  },
};

// Icons for the precise labels; the scene's icon otherwise.
const LABEL_ICONS = {
  'ฝนฟ้าคะนอง': 'cloud.bolt.rain.fill',
  'หมอกลง': 'cloud.fog.fill',
  'หมอกยามค่ำ': 'cloud.fog.fill',
  'คืนนี้ฟ้าครึ้ม': 'cloud.moon.fill',
  'คืนนี้มีเมฆ': 'cloud.moon.fill',
  'แดดยามเย็น': 'sun.haze.fill',
};

const WeatherContext = createContext(null);

async function fetchCampusWeather(place, signal) {
  const response = await fetch(endpoint(place), { signal });
  if (!response.ok) throw new Error(`weather ${response.status}`);
  const data = await response.json();
  const current = data?.current;
  if (!current || typeof current.weather_code !== 'number') throw new Error('weather payload');
  const rises = data?.daily?.sunrise || [];
  const sets = data?.daily?.sunset || [];
  const days = rises.map((sunrise, index) => ({ sunrise: sunrise * 1000, sunset: sets[index] * 1000 }))
    .filter((day) => Number.isFinite(day.sunrise) && Number.isFinite(day.sunset));

  const hourlyTimes = data?.hourly?.time || [];
  const hourlyTemps = data?.hourly?.temperature_2m || [];
  const hourlyRainProbs = data?.hourly?.precipitation_probability || [];
  const hourlyCodes = data?.hourly?.weather_code || [];
  const hourly = hourlyTimes.slice(0, 6).map((unixSec, idx) => ({
    timestamp: Number(unixSec) * 1000,
    temperature: Number.isFinite(hourlyTemps[idx]) ? Math.round(hourlyTemps[idx]) : null,
    rainProbability: Number.isFinite(hourlyRainProbs[idx]) ? Math.round(hourlyRainProbs[idx]) : 0,
    code: Number.isFinite(hourlyCodes[idx]) ? hourlyCodes[idx] : current.weather_code,
  }));

  const rainProbability = hourly.length > 0
    ? Math.max(hourly[0]?.rainProbability || 0, hourly[1]?.rainProbability || 0)
    : (Number(current.precipitation) > 0 ? 80 : 10);

  return {
    reading: {
      code: current.weather_code,
      wind: Number(current.wind_speed_10m) || 0,
      cloud: Number.isFinite(current.cloud_cover) ? current.cloud_cover : null,
      precipitation: Number(current.precipitation) || 0,
    },
    days,
    temperature: Number.isFinite(current.temperature_2m) ? Math.round(current.temperature_2m) : null,
    apparentTemperature: Number.isFinite(current.apparent_temperature) ? Math.round(current.apparent_temperature) : null,
    humidity: Number.isFinite(current.relative_humidity_2m) ? Math.round(current.relative_humidity_2m) : null,
    uvIndex: Number.isFinite(current.uv_index) ? Number(Number(current.uv_index).toFixed(1)) : null,
    windSpeed: Number.isFinite(current.wind_speed_10m) ? Math.round(current.wind_speed_10m) : null,
    rainProbability,
    hourly,
    source: 'live',
    updatedAt: Date.now(),
  };
}

function resolve(observation, now, place = CAMPUS) {
  const days = observation.days || [];
  const isDay = isDaytime(now, days, place);
  const today = days.find((day) => now >= day.sunrise - DAY_MS / 2 && now < day.sunrise + DAY_MS / 2)
    || sunTimes(now, place.latitude, place.longitude);
  const fresh = observation.reading && now - observation.updatedAt < STALE_MS;
  if (!fresh) {
    // No usable reading: the sun alone sets the scene.
    const condition = isDay ? 'sunny' : 'night';
    return { condition, label: WEATHER_THEMES[condition].label, source: 'estimate' };
  }
  const nearSunset = isDay && today.sunset - now < 45 * 60 * 1000;
  return { ...describeWeather({ ...observation.reading, isDay, nearSunset }), source: 'live' };
}

const EMPTY_OBSERVATION = {
  reading: null,
  days: [],
  temperature: null,
  apparentTemperature: null,
  humidity: null,
  uvIndex: null,
  windSpeed: null,
  rainProbability: null,
  hourly: [],
  updatedAt: 0,
};

/** The user's campus as a weather place; null when their university has none yet. */
function homePlace(campus) {
  if (campus === undefined) return DEFAULT_PLACE; // still loading, or the legacy backend
  if (!campus || !Number.isFinite(campus.latitude) || !Number.isFinite(campus.longitude)) return null;
  const known = THAI_UNIVERSITY_CAMPUSES.find((entry) => entry.campusId === campus.id);
  return { key: campus.id, label: known?.campusNameTh || campus.name, latitude: campus.latitude, longitude: campus.longitude };
}

function weatherValue(observation, now, place, homeKey) {
  const resolved = resolve(observation, now, place || CAMPUS);
  const base = WEATHER_THEMES[resolved.condition];
  const isLive = resolved.source === 'live';
  const rainProb = isLive ? observation.rainProbability : null;
  const uv = isLive ? observation.uvIndex : null;
  // KYL and LRC are PSU Hat Yai libraries; elsewhere stay generic.
  const hatYai = (place?.key || homeKey) === 'psu-hatyai';
  let recommendation = hatYai
    ? 'อากาศดี เหมาะกับทั้งโซนกลางแจ้งและคาเฟ่ใน ม.อ.'
    : 'อากาศดี เหมาะกับทั้งโซนกลางแจ้งและคาเฟ่ในมหาวิทยาลัย';
  if (resolved.condition === 'rainy' || (rainProb != null && rainProb >= 60)) {
    recommendation = hatYai
      ? 'มีโอกาสฝนตก แนะนำจุดนัดพบในร่ม เช่น หอสมุด KYL, LRC หรือคาเฟ่'
      : 'มีโอกาสฝนตก แนะนำจุดนัดพบในร่ม เช่น หอสมุดหรือคาเฟ่';
  } else if (uv != null && uv >= 8) {
    recommendation = 'แดดค่อนข้างแรง แนะนำโซนอ่านหนังสือหรือคาเฟ่ติดแอร์ช่วงกลางวัน';
  }
  return {
    condition: resolved.condition,
    temperature: isLive ? observation.temperature : null,
    apparentTemperature: isLive ? observation.apparentTemperature : null,
    humidity: isLive ? observation.humidity : null,
    uvIndex: uv,
    windSpeed: isLive ? observation.windSpeed : null,
    rainProbability: rainProb,
    hourly: isLive ? observation.hourly : [],
    recommendation,
    source: resolved.source,
    updatedAt: observation.updatedAt,
    place: place?.label || '',
    theme: { ...base, label: resolved.label, icon: LABEL_ICONS[resolved.label] || base.icon },
  };
}

export function WeatherReactiveProvider({ children }) {
  const { campus } = useAppFeed();
  const home = useMemo(() => homePlace(campus), [campus?.id, campus === null, campus === undefined]);
  const [observations, setObservations] = useState({});
  // Places someone is showing right now, by key, and when each was fetched.
  const places = useRef(new Map());
  const fetchedAt = useRef(new Map());
  const controllers = useRef(new Map());
  const [watchVersion, setWatchVersion] = useState(0);
  // Changes at sunrise, sunset and the last 45 minutes before sunset.
  const [phase, setPhase] = useState('');

  const refresh = useCallback(async (place, force = false) => {
    if (!place) return;
    const last = fetchedAt.current.get(place.key) || 0;
    if (!force && Date.now() - last < REFRESH_MS / 2) return;
    fetchedAt.current.set(place.key, Date.now());
    controllers.current.get(place.key)?.abort();
    const controller = new AbortController();
    controllers.current.set(place.key, controller);
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const next = await fetchCampusWeather(place, controller.signal);
      setObservations((current) => ({ ...current, [place.key]: next }));
    } catch {
      // Offline or blocked: keep the last reading until it goes stale.
      fetchedAt.current.set(place.key, last);
    } finally {
      clearTimeout(timer);
    }
  }, []);

  // Counted, so the map showing your own campus never stops its refresh.
  const watchers = useRef(new Map());
  const watch = useCallback((place) => {
    if (!place?.key) return () => {};
    const count = watchers.current.get(place.key) || 0;
    watchers.current.set(place.key, count + 1);
    if (!count) {
      places.current.set(place.key, place);
      setWatchVersion((version) => version + 1);
    }
    return () => {
      const left = (watchers.current.get(place.key) || 1) - 1;
      if (left > 0) { watchers.current.set(place.key, left); return; }
      watchers.current.delete(place.key);
      places.current.delete(place.key);
      controllers.current.get(place.key)?.abort();
      setWatchVersion((version) => version + 1);
    };
  }, []);

  useEffect(() => watch(home), [home, watch]);

  useEffect(() => {
    const refreshAll = (force) => places.current.forEach((place) => { void refresh(place, force); });
    refreshAll(false);
    const interval = setInterval(() => refreshAll(true), REFRESH_MS);
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') refreshAll(false); });
    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [refresh, watchVersion]);

  useEffect(() => () => controllers.current.forEach((controller) => controller.abort()), []);

  // Day/night flips at each shown campus's real sunset, not the next fetch.
  useEffect(() => {
    const check = () => setPhase([...places.current.values()]
      .map((place) => `${place.key}:${phaseAt(Date.now(), observations[place.key]?.days || [], place)}`)
      .join('|'));
    check();
    const timer = setInterval(() => { if (AppState.currentState === 'active') check(); }, SUN_CHECK_MS);
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') check(); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, [observations, watchVersion]);

  const value = useMemo(() => ({
    home,
    watch,
    observations,
    phase,
  }), [home, watch, observations, phase]);
  return <WeatherContext.Provider value={value}>{children}</WeatherContext.Provider>;
}

function phaseAt(now, days, place = CAMPUS) {
  const today = days.find((day) => now >= day.sunrise - DAY_MS / 2 && now < day.sunrise + DAY_MS / 2)
    || sunTimes(now, place.latitude, place.longitude);
  if (!isDaytime(now, days, place)) return 'night';
  return today.sunset - now < 45 * 60 * 1000 ? 'evening' : 'day';
}

/**
 * Current weather at `place` ({ key, label, latitude, longitude }), else at
 * the user's own campus. Safe outside the provider (falls back to the sun).
 */
export function useCampusWeather(place = null) {
  const context = useContext(WeatherContext);
  const target = place?.key && Number.isFinite(place.latitude) && Number.isFinite(place.longitude) ? place : null;
  const watch = context?.watch;
  useEffect(() => (target && watch ? watch(target) : undefined), [target?.key, watch]);
  const shown = target || context?.home || null;
  const observation = (shown && context?.observations[shown.key]) || EMPTY_OBSERVATION;
  const phase = context?.phase;
  const value = useMemo(
    () => (context ? weatherValue(observation, Date.now(), shown, context.home?.key) : null),
    // `phase` re-runs this exactly when the time of day changes the answer.
    [context, observation, shown?.key, shown?.label, phase],
  );
  if (value) return value;
  const condition = isDaytime(Date.now()) ? 'sunny' : 'night';
  return {
    condition,
    temperature: null,
    apparentTemperature: null,
    humidity: null,
    uvIndex: null,
    windSpeed: null,
    rainProbability: null,
    hourly: [],
    recommendation: '',
    source: 'estimate',
    updatedAt: 0,
    place: '',
    theme: WEATHER_THEMES[condition],
  };
}
