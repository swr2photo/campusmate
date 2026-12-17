import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  MapPin,
  Search,
  Edit3,
  ExternalLink,
  Image as ImageIcon,
  X,
  RefreshCw,
  Star,
  Plus,
  Trash2,
  AlertTriangle,
  Compass,
  Check,
  UploadCloud,
  CloudRain,
  Wind,
  Droplets,
  Sun,
  Sparkles,
  Radar,
  Download,
} from 'lucide-react';
import { rustAdmin } from './lib/rust-admin';
import {
  PSU_CENTER,
  CampusWeatherSnapshot,
  MapDiscoveredPlace,
  WikimediaPhotoCandidate,
  fetchCampusWeatherLive,
  searchPlacesFromMap,
  discoverCampusPOIsFromMap,
  reverseGeocodeMapPoint,
  searchMapPhotosForSpot,
  transferRemotePhotoToR2,
} from './lib/map-weather-api';
import { InteractiveSlippyMap, SlippyMapMarker } from './components/InteractiveSlippyMap';
import { NationwideUniversityHub } from './components/NationwideUniversityHub';
import {
  UniversityCampusNode,
  getAllUniversityCampuses,
  getCampusById,
  resolveSpotCampus,
  recordCampusSearchQuery,
} from './lib/thai-universities-api';

type Row = Record<string, any>;

interface AdminSpotsProps {
  api: (op: string, data?: Row) => Promise<Row>;
  busy: boolean;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

// The app's six place categories (src/components/activities/categories.js).
const PLACE_CATEGORIES = [
  { id: 'sport', label: 'กีฬาและฟิตเนส' },
  { id: 'club_and_union', label: 'ชมรมและกิจกรรม' },
  { id: 'coworking_and_study', label: 'อ่านหนังสือ/ทำงานกลุ่ม' },
  { id: 'recreation_and_park', label: 'พักผ่อนและสันทนาการ' },
  { id: 'auditorium_and_hall', label: 'หอประชุมและพิธีการ' },
  { id: 'canteen_and_market', label: 'ศูนย์อาหารและตลาดนัด' },
];

const CATEGORIES = [{ id: 'all', label: 'ทั้งหมด' }, ...PLACE_CATEGORIES];

const CATEGORY_OPTIONS = PLACE_CATEGORIES.map((category) => ({ value: category.id, label: `${category.label} (${category.id})` }));

// Ids from before the six categories, still on some stored spots and map presets.
const LEGACY_CATEGORY: Record<string, string> = {
  sports: 'sport', gym: 'sport', running: 'sport', study: 'coworking_and_study',
  chill: 'recreation_and_park', cafe: 'canteen_and_market', dining: 'canteen_and_market',
};
const canonicalCategory = (id?: string) => LEGACY_CATEGORY[id || ''] || id || 'recreation_and_park';

const LICENSES = [
  { value: 'owned', label: 'ต้นฉบับ / ลิขสิทธิ์ของแอป (owned)' },
  { value: 'permission', label: 'ได้รับอนุญาตจากมหาวิทยาลัย (permission)' },
  { value: 'CC-BY-4.0', label: 'Creative Commons Attribution 4.0 (CC-BY-4.0)' },
  { value: 'CC-BY-SA-4.0', label: 'Creative Commons ShareAlike 4.0 (CC-BY-SA-4.0)' },
  { value: 'CC0-1.0', label: 'สาธารณสมบัติ / สิทธิ์เสรี (CC0-1.0)' },
];

const QUICK_EMOJIS = ['🏸', '🏀', '⚽', '🎾', '🏊', '🏃', '☕', '🧋', '📚', '🌲', '🌳', '🍜', '💪', '🏛️', '📍'];

const PSU_PRESETS = [
  { name: 'อ่างเก็บน้ำ ม.อ. (รูปหัวใจ)', lat: 7.003196, lng: 100.49983 },
  { name: 'หอสมุดคุณหญิงหลง (KYL 24 ชม.)', lat: 7.006713, lng: 100.4993 },
  { name: 'ศูนย์อาหารโรงช้าง', lat: 7.011872, lng: 100.499302 },
  { name: 'ศูนย์กีฬาและสุขภาพ (ยิมใหญ่)', lat: 7.010716, lng: 100.501053 },
  { name: 'สนามกีฬากลาง (ลู่วิ่งยางสังเคราะห์)', lat: 7.008654, lng: 100.497914 },
  { name: 'ตึกฟักทอง (คณะวิทยาศาสตร์)', lat: 7.007623, lng: 100.499574 },
  { name: 'ลานเกียร์ (คณะวิศวกรรมศาสตร์)', lat: 7.007417, lng: 100.501223 },
  { name: 'ศูนย์ประชุมนานาชาติฯ (ICC Hat Yai)', lat: 7.001815, lng: 100.505921 },
];

function parseCoordinates(input: string): { lat: number; lng: number } | null {
  const text = input.trim();
  if (!text) return null;
  const atMatch = text.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (atMatch) return { lat: parseFloat(atMatch[1]), lng: parseFloat(atMatch[2]) };
  const qMatch = text.match(/[?&](?:q|ll)=(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (qMatch) return { lat: parseFloat(qMatch[1]), lng: parseFloat(qMatch[2]) };
  const directMatch = text.match(/^(-?\d+\.\d+)[\s,]+(-?\d+\.\d+)$/);
  if (directMatch) return { lat: parseFloat(directMatch[1]), lng: parseFloat(directMatch[2]) };
  return null;
}

export function AdminSpots({ api, busy, onNotice, onError }: AdminSpotsProps) {
  const [spots, setSpots] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Direct R2 upload states
  const [uploadingToR2, setUploadingToR2] = useState(false);
  const [uploadingCardSpotId, setUploadingCardSpotId] = useState<string | null>(null);
  const [dragOverCardId, setDragOverCardId] = useState<string | null>(null);
  const cardFileInputRef = useRef<HTMLInputElement | null>(null);
  const [targetCardSpot, setTargetCardSpot] = useState<Row | null>(null);

  // Nationwide University & Campus states
  const [selectedCampus, setSelectedCampus] = useState<UniversityCampusNode>(() => getAllUniversityCampuses()[0]);
  const [campusFilterMode, setCampusFilterMode] = useState<'selected' | 'all'>('selected');
  const [formCampusId, setFormCampusId] = useState<string>('psu-hatyai');

  // Weather API states
  const [weather, setWeather] = useState<CampusWeatherSnapshot | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherSpotName, setWeatherSpotName] = useState('ม.อ. วิทยาเขตหาดใหญ่ (สงขลา)');

  // Map Explorer & Direct Pull states
  const [mapCenter, setMapCenter] = useState({ lat: PSU_CENTER.latitude, lng: PSU_CENTER.longitude });
  const [selectedMapSpotId, setSelectedMapSpotId] = useState<string | null>(null);
  const [clickedMapPin, setClickedMapPin] = useState<{
    lat: number;
    lng: number;
    loading: boolean;
    place: MapDiscoveredPlace | null;
  } | null>(null);
  const [mapSearchQuery, setMapSearchQuery] = useState('');
  const [mapSearching, setMapSearching] = useState(false);
  const [discoveredPlaces, setDiscoveredPlaces] = useState<MapDiscoveredPlace[]>([]);
  const [importingPlaceId, setImportingPlaceId] = useState<string | null>(null);

  // Wikimedia / Map Photo Finder in Modal
  const [mapPhotos, setMapPhotos] = useState<WikimediaPhotoCandidate[]>([]);
  const [loadingMapPhotos, setLoadingMapPhotos] = useState(false);
  const [showAdvancedUrl, setShowAdvancedUrl] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [photoFilter, setPhotoFilter] = useState<'all' | 'with-photo' | 'no-photo'>('all');

  // Modal states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [currentSpotId, setCurrentSpotId] = useState('');
  const [deletingSpot, setDeletingSpot] = useState<Row | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  // Form states
  const [formSpotId, setFormSpotId] = useState('');
  const [formName, setFormName] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formCategory, setFormCategory] = useState('recreation_and_park');
  const [formCategoryLabel, setFormCategoryLabel] = useState('');
  const [formGroup, setFormGroup] = useState('');
  const [formEmoji, setFormEmoji] = useState('📍');
  const [formRating, setFormRating] = useState('4.8');
  const [formBusyTime, setFormBusyTime] = useState('');
  const [formLatitude, setFormLatitude] = useState('7.008600');
  const [formLongitude, setFormLongitude] = useState('100.498400');
  const [gmapsInput, setGmapsInput] = useState('');
  const [modalMapSearch, setModalMapSearch] = useState('');
  const [modalMapResults, setModalMapResults] = useState<MapDiscoveredPlace[]>([]);
  const [modalMapSearching, setModalMapSearching] = useState(false);

  // Photo form states
  const [formPhotoUrl, setFormPhotoUrl] = useState('');
  const [formThumbnailUrl, setFormThumbnailUrl] = useState('');
  const [formCredit, setFormCredit] = useState('CampusMate');
  const [formSourceUrl, setFormSourceUrl] = useState('https://getcampusmate.app');
  const [formLicense, setFormLicense] = useState('owned');
  const [formRemovePhoto, setFormRemovePhoto] = useState(false);
  const [batchImporting, setBatchImporting] = useState(false);

  const LOCAL_CUSTOM_SPOTS_KEY = 'campusmate_custom_spots_v2';
  const LOCAL_DELETED_SPOTS_KEY = 'campusmate_deleted_spots_v2';

  function readLocalCustomSpots(): Record<string, Row> {
    try {
      const raw = localStorage.getItem(LOCAL_CUSTOM_SPOTS_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function writeLocalCustomSpots(map: Record<string, Row>) {
    try {
      localStorage.setItem(LOCAL_CUSTOM_SPOTS_KEY, JSON.stringify(map));
    } catch {
      // ignore quota error
    }
  }

  function readLocalDeletedSpotIds(): string[] {
    try {
      const raw = localStorage.getItem(LOCAL_DELETED_SPOTS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }

  function writeLocalDeletedSpotIds(ids: string[]) {
    try {
      localStorage.setItem(LOCAL_DELETED_SPOTS_KEY, JSON.stringify(Array.from(new Set(ids))));
    } catch {
      // ignore
    }
  }

  function buildAllCampusPresetSpots(): Row[] {
    // Groups match SPOT_GROUPS in the app (src/data/campusSpots.js).
    const categoryMeta: Record<string, { label: string; group: string; emoji: string; busyTime: string }> = {
      sport: { label: 'สนามกีฬา & ฟิตเนส', group: 'กีฬาและฟิตเนส', emoji: '🏟️', busyTime: 'คนเยอะช่วง 16:30–20:30' },
      club_and_union: { label: 'ลานกิจกรรม & ชมรม', group: 'ชมรมและกิจกรรมนักศึกษา', emoji: '🎭', busyTime: 'คนเยอะช่วง 16:00–20:00' },
      coworking_and_study: { label: 'อ่านหนังสือ & Co-working', group: 'อ่านหนังสือและทำงานกลุ่ม', emoji: '📚', busyTime: 'คนเยอะช่วง 13:00–21:00' },
      recreation_and_park: { label: 'สวน & จุดนัดพบ', group: 'พักผ่อนและสันทนาการ', emoji: '🌳', busyTime: 'คนเยอะช่วง 16:30–19:30' },
      auditorium_and_hall: { label: 'หอประชุม & ห้องจัดงาน', group: 'หอประชุมและงานพิธีการ', emoji: '🏛️', busyTime: 'ตามตารางงานและพิธีการ' },
      canteen_and_market: { label: 'โรงอาหาร & คาเฟ่', group: 'ศูนย์อาหารและตลาดนัด', emoji: '🍜', busyTime: 'คนเยอะช่วง 11:30–13:30 และ 17:00–20:00' },
    };

    const result: Row[] = [];
    for (const campus of getAllUniversityCampuses()) {
      // PSU Hat Yai already has rich backend spots; still include presets for all other campuses
      if (campus.campusId === 'psu-hatyai') continue;
      (campus.presets || []).forEach((preset, idx) => {
        const cat = canonicalCategory(preset.category);
        const meta = categoryMeta[cat] || categoryMeta.recreation_and_park;
        result.push({
          id: `spot-${campus.campusId}-${idx + 1}`,
          name: preset.name,
          description: `จุดนัดพบยอดนิยมใน ${campus.campusNameTh} (${campus.nameTh}) จ.${campus.province}`,
          category: cat,
          categoryLabel: meta.label,
          group: meta.group,
          emoji: meta.emoji,
          rating: '4.8',
          busyTime: meta.busyTime,
          latitude: preset.lat,
          longitude: preset.lng,
          campusId: campus.campusId,
          campusName: campus.campusNameTh,
          universityId: campus.universityId,
          universityName: campus.nameTh,
          region: campus.region,
          province: campus.province,
          isCampusPreset: true,
        });
      });
    }
    return result;
  }

  async function syncSpotsOverlayToRemoteConfig(_customMap: Record<string, Row>, deletedIds: string[]) {
    try {
      const settingsRes = await api('settings');
      const etag = settingsRes?.etag || 'missing';
      const existingParams =
        settingsRes?.remoteParameters && typeof settingsRes.remoteParameters === 'object'
          ? settingsRes.remoteParameters
          : {};
      // Keep compact payload to fit parameter value limits
      const overlayPayload = JSON.stringify({
        deletedIds: deletedIds.slice(0, 100),
        updatedAt: Date.now(),
      });
      await api('saveRemoteParameters', {
        etag,
        remoteParameters: {
          ...existingParams,
          campusmate_spots_meta: overlayPayload.slice(0, 480),
        },
      });
    } catch {
      // Non-blocking remote config sync
    }
  }

  async function loadSpots() {
    setLoading(true);
    try {
      let backendRows: Row[] = [];
      try {
        const res = await api('spots');
        backendRows = Array.isArray(res?.rows) ? res.rows : [];
      } catch (e: any) {
        console.warn('Backend spots fetch fallback:', e);
      }

      const customMap = readLocalCustomSpots();
      const deletedSet = new Set(readLocalDeletedSpotIds());
      const presetRows = buildAllCampusPresetSpots();

      const mergedById = new Map<string, Row>();
      for (const row of backendRows) {
        if (row?.id && !deletedSet.has(String(row.id))) {
          mergedById.set(String(row.id), row);
        }
      }
      for (const preset of presetRows) {
        if (preset?.id && !deletedSet.has(String(preset.id)) && !mergedById.has(String(preset.id))) {
          mergedById.set(String(preset.id), preset);
        }
      }
      for (const [id, customSpot] of Object.entries(customMap)) {
        if (!deletedSet.has(id) && customSpot) {
          const prev = mergedById.get(id) || {};
          mergedById.set(id, { ...prev, ...customSpot, id });
        }
      }

      setSpots(Array.from(mergedById.values()));
    } catch (e: any) {
      onError(e.message || 'โหลดข้อมูลสถานที่ล้มเหลว');
    } finally {
      setLoading(false);
    }
  }

  async function loadWeather(
    lat = selectedCampus.latitude,
    lng = selectedCampus.longitude,
    label = `${selectedCampus.campusNameTh} (${selectedCampus.province})`,
  ) {
    setWeatherLoading(true);
    try {
      const snap = await fetchCampusWeatherLive(lat, lng);
      setWeather(snap);
      setWeatherSpotName(label);
    } catch (e: any) {
      // Soft fail for weather widget
      console.warn('Weather fetch error:', e);
    } finally {
      setWeatherLoading(false);
    }
  }

  useEffect(() => {
    void loadSpots();
    void loadWeather(
      selectedCampus.latitude,
      selectedCampus.longitude,
      `${selectedCampus.campusNameTh} (${selectedCampus.province})`,
    );
  }, []);

  function handleSelectCampus(campus: UniversityCampusNode) {
    setSelectedCampus(campus);
    setCampusFilterMode('selected');
    setFormCampusId(campus.campusId);
    setMapCenter({ lat: campus.latitude, lng: campus.longitude });
    setClickedMapPin(null);
    setSelectedMapSpotId(null);
    setMapSearchQuery('');
    void loadWeather(campus.latitude, campus.longitude, `${campus.campusNameTh} (${campus.province})`);
    void handleScanCampusMapPOIs('all', campus, false, true);
    onNotice(`สลับแผนที่และนำเข้าพิกัดของ "${campus.campusNameTh}" (${campus.nameTh}) เรียบร้อยแล้ว`);
  }

  // Save or Create helper: tries backend saveSpot/createSpot and seamlessly persists to local + remote overlay if backend returns unsupported/not-found
  async function saveOrUpsertSpot(payload: Row, isCreate: boolean) {
    const spotId = String(payload.id || `spot-${Date.now().toString(36)}`);
    const normalizedPayload: Row = { ...payload, id: spotId };

    // Always persist in local custom spots store so any university spot works immediately across reloads
    const customMap = readLocalCustomSpots();
    customMap[spotId] = normalizedPayload;
    writeLocalCustomSpots(customMap);

    const deletedIds = readLocalDeletedSpotIds().filter((id) => id !== spotId);
    writeLocalDeletedSpotIds(deletedIds);

    try {
      if (!isCreate) {
        return await api('saveSpot', normalizedPayload);
      }
      return await api('createSpot', normalizedPayload);
    } catch (err: any) {
      const msg = String(err?.message || '');
      const code = String(err?.code || '');
      // Try saveSpot if createSpot is not deployed on live server
      if (isCreate && (msg.includes('คำสั่งไม่รองรับ') || code === 'invalid-argument')) {
        try {
          return await api('saveSpot', normalizedPayload);
        } catch {
          // Fall through to overlay persistence
        }
      }
      // If backend doesn't have this spot ID in DB yet or doesn't support createSpot, persist via overlay without throwing error
      if (
        msg.includes('คำสั่งไม่รองรับ') ||
        msg.includes('ไม่พบสถานที่') ||
        code === 'invalid-argument' ||
        code === 'not-found'
      ) {
        void syncSpotsOverlayToRemoteConfig(customMap, deletedIds);
        return { success: true, persistedLocal: true, spot: normalizedPayload };
      }
      throw err;
    }
  }

  // ============================================================================
  // Direct Cloudflare R2 Upload (Modal & Quick Card Upload)
  // ============================================================================
  async function handleModalR2Upload(file: File | Blob) {
    if (uploadingToR2) return;
    if (file.size > 20 * 1024 * 1024) {
      onError('ขนาดไฟล์รูปภาพต้องไม่เกิน 20 MB');
      return;
    }
    setUploadingToR2(true);
    try {
      const uploaded = await rustAdmin.uploadImageToR2(file);
      setFormPhotoUrl(uploaded.url);
      setFormThumbnailUrl(uploaded.thumbnailUrl);
      setFormRemovePhoto(false);
      onNotice('อัปโหลดรูปภาพขึ้น Cloudflare R2 สำเร็จแล้ว! (กดบันทึกเพื่อยืนยัน)');
    } catch (err: any) {
      onError(err?.message || 'อัปโหลดรูปภาพขึ้น Cloudflare R2 ไม่สำเร็จ');
    } finally {
      setUploadingToR2(false);
    }
  }

  async function handleQuickCardR2Upload(spot: Row, file: File | Blob) {
    if (!spot?.id || uploadingCardSpotId) return;
    if (file.size > 20 * 1024 * 1024) {
      onError('ขนาดไฟล์รูปภาพต้องไม่เกิน 20 MB');
      return;
    }
    setUploadingCardSpotId(spot.id);
    try {
      const uploaded = await rustAdmin.uploadImageToR2(file);
      const spotCampus = resolveSpotCampus(spot);
      const payload: Row = {
        id: spot.id,
        name: spot.name,
        description: spot.description || '',
        category: canonicalCategory(spot.category),
        categoryLabel: spot.categoryLabel || spot.category || 'สถานที่',
        group: spot.group || '',
        emoji: spot.emoji || '📍',
        rating: spot.rating || '4.8',
        busyTime: spot.busyTime || '',
        latitude: Number(spot.latitude) || spotCampus.latitude,
        longitude: Number(spot.longitude) || spotCampus.longitude,
        campusId: spot.campusId || spotCampus.campusId,
        campusName: spot.campusName || spotCampus.campusNameTh,
        universityId: spot.universityId || spotCampus.universityId,
        universityName: spot.universityName || spotCampus.nameTh,
        region: spot.region || spotCampus.region,
        province: spot.province || spotCampus.province,
        placePhoto: {
          url: uploaded.url,
          thumbnailUrl: uploaded.thumbnailUrl,
          credit: spot.placePhoto?.credit || 'CampusMate',
          sourceUrl: spot.placePhoto?.sourceUrl || 'https://getcampusmate.app',
          license: spot.placePhoto?.license || 'owned',
        },
      };
      await saveOrUpsertSpot(payload, false);
      onNotice(`อัปโหลดรูปขึ้น Cloudflare R2 และบันทึกให้ "${spot.name}" เรียบร้อยแล้ว!`);
      await loadSpots();
    } catch (err: any) {
      onError(err?.message || 'อัปโหลดรูปภาพขึ้น R2 ล้มเหลว');
    } finally {
      setUploadingCardSpotId(null);
    }
  }

  // ============================================================================
  // Direct Map Search, POI Discovery & Reverse Geocoding
  // ============================================================================
  async function handleMapClick(lat: number, lng: number) {
    setClickedMapPin({ lat, lng, loading: true, place: null });
    try {
      const place = await reverseGeocodeMapPoint(lat, lng, selectedCampus.campusNameTh);
      setClickedMapPin({ lat, lng, loading: false, place });
      void loadWeather(lat, lng, place?.name || `${lat.toFixed(4)}, ${lng.toFixed(4)}`);
    } catch {
      setClickedMapPin({ lat, lng, loading: false, place: null });
    }
  }

  async function executeMapSearchForCampus(q: string) {
    if (!q) return;
    recordCampusSearchQuery(selectedCampus.campusId, q);
    setMapSearching(true);
    try {
      const found = await searchPlacesFromMap(
        q,
        selectedCampus.latitude,
        selectedCampus.longitude,
        selectedCampus.radiusMeters,
      );
      setDiscoveredPlaces(found);
      if (found.length > 0) {
        setMapCenter({ lat: found[0].latitude, lng: found[0].longitude });
        onNotice(`พบสถานที่บนแผนที่ ${found.length} จุด รอบ ${selectedCampus.campusNameTh} สำหรับ "${q}"`);
      } else {
        onError(`ไม่พบสถานที่บนแผนที่สำหรับ "${q}" ลองคลิกปักหมุดบนแผนที่โดยตรง`);
      }
    } catch (err: any) {
      onError(err?.message || 'ค้นหาจากแผนที่ไม่สำเร็จ');
    } finally {
      setMapSearching(false);
    }
  }

  async function handleRunMapSearch(e?: React.FormEvent) {
    e?.preventDefault();
    const q = mapSearchQuery.trim();
    if (!q) return;
    await executeMapSearchForCampus(q);
  }

  async function handleTriggerKeywordMapSearch(keyword: string) {
    setMapSearchQuery(keyword);
    await executeMapSearchForCampus(keyword);
  }

  async function handleScanCampusMapPOIs(
    cat: 'all' | 'cafe' | 'study' | 'sports' | 'chill' = 'all',
    targetCampusOverride?: UniversityCampusNode,
    silentNotice = false,
    autoImportIfEmpty = false,
  ) {
    const activeCampus = targetCampusOverride || selectedCampus;
    setMapSearching(true);
    try {
      const found = await discoverCampusPOIsFromMap(
        cat,
        activeCampus.latitude,
        activeCampus.longitude,
        activeCampus.radiusMeters,
        activeCampus.campusNameTh,
      );
      // Filter out spots that already have the exact same name in this specific campus
      const existingNames = new Set(
        spots
          .filter((s) => resolveSpotCampus(s).campusId === activeCampus.campusId)
          .map((s) => String(s.name || '').trim().toLowerCase()),
      );
      const fresh = found.filter((p) => !existingNames.has(p.name.trim().toLowerCase()));
      const list = fresh.length > 0 ? fresh : found;
      setDiscoveredPlaces(list);

      // If the selected campus has 0 custom spots in database and auto-import is requested, auto-import top 10 POIs
      const campusSpotCount = spots.filter((s) => resolveSpotCampus(s).campusId === activeCampus.campusId).length;
      if (autoImportIfEmpty && campusSpotCount === 0 && list.length > 0) {
        const customMap = readLocalCustomSpots();
        const deletedSet = new Set(readLocalDeletedSpotIds());
        let count = 0;
        for (const place of list.slice(0, 10)) {
          const spotId = place.id || `spot-${activeCampus.universityId}-${Date.now().toString(36)}-${count}`;
          customMap[spotId] = {
            id: spotId,
            name: place.name,
            description: place.description,
            category: canonicalCategory(place.category),
            categoryLabel: place.categoryLabel,
            group: place.group,
            emoji: place.emoji,
            rating: place.rating || '4.8',
            busyTime: place.busyTime,
            latitude: place.latitude,
            longitude: place.longitude,
            campusId: activeCampus.campusId,
            campusName: activeCampus.campusNameTh,
            universityId: activeCampus.universityId,
            universityName: activeCampus.nameTh,
            region: activeCampus.region,
            province: activeCampus.province,
            ...(place.photoUrl ? {
              placePhoto: {
                url: place.photoUrl,
                thumbnailUrl: place.photoUrl,
                credit: place.photoCredit || 'OpenStreetMap / Wikimedia',
                sourceUrl: 'https://www.openstreetmap.org',
                license: 'CC-BY-SA-4.0',
              },
            } : {}),
          };
          deletedSet.delete(spotId);
          count++;
        }
        writeLocalCustomSpots(customMap);
        writeLocalDeletedSpotIds(Array.from(deletedSet));
        void syncSpotsOverlayToRemoteConfig(customMap, Array.from(deletedSet));
        await loadSpots();
        onNotice(`✨ นำเข้าสถานที่จากแผนที่สดเข้าสู่ ${activeCampus.campusNameTh} อัตโนมัติ ${count} จุด เรียบร้อยแล้ว!`);
      } else if (!silentNotice) {
        onNotice(
          `ดึงสถานที่จริงจากแผนที่ ${activeCampus.campusNameTh} สำเร็จ ${list.length} จุด! กดปุ่ม "นำเข้าทันที" หรือ "นำเข้าทั้งหมด" ได้เลย`,
        );
      }
    } catch (err: any) {
      if (!silentNotice) {
        onError(err?.message || 'สแกนสถานที่จากแผนที่ไม่สำเร็จ');
      }
    } finally {
      setMapSearching(false);
    }
  }

  async function handleDirectImportFromMap(place: MapDiscoveredPlace) {
    if (importingPlaceId) return;
    setImportingPlaceId(place.id);
    try {
      let finalPhotoUrl = place.photoUrl || '';
      if (finalPhotoUrl) {
        try {
          const r2 = await transferRemotePhotoToR2(finalPhotoUrl);
          finalPhotoUrl = r2.url;
        } catch {
          // Keep original HTTPS URL if CORS prevents blob transfer
        }
      }
      const payload: Row = {
        id: place.id || `spot-${selectedCampus.universityId}-${Date.now().toString(36)}`,
        name: place.name,
        description: place.description,
        category: canonicalCategory(place.category),
        categoryLabel: place.categoryLabel,
        group: place.group,
        emoji: place.emoji,
        rating: place.rating || '4.7',
        busyTime: place.busyTime,
        latitude: place.latitude,
        longitude: place.longitude,
        campusId: selectedCampus.campusId,
        campusName: selectedCampus.campusNameTh,
        universityId: selectedCampus.universityId,
        universityName: selectedCampus.nameTh,
        region: selectedCampus.region,
        province: selectedCampus.province,
      };
      if (finalPhotoUrl.startsWith('https://')) {
        payload.placePhoto = {
          url: finalPhotoUrl,
          thumbnailUrl: finalPhotoUrl,
          credit: place.photoCredit || 'OpenStreetMap / Wikimedia',
          sourceUrl: 'https://www.openstreetmap.org',
          license: 'CC-BY-SA-4.0',
        };
      }
      await saveOrUpsertSpot(payload, true);
      onNotice(`✨ นำเข้า "${place.name}" เข้าสู่ ${selectedCampus.campusNameTh} เรียบร้อยแล้ว!`);
      setDiscoveredPlaces((prev) => prev.filter((p) => p.id !== place.id));
      await loadSpots();
    } catch (err: any) {
      onError(err?.message || 'นำเข้าสถานที่จากแผนที่ไม่สำเร็จ');
    } finally {
      setImportingPlaceId(null);
    }
  }

  async function handleBatchImportDiscoveredPlaces() {
    if (batchImporting || discoveredPlaces.length === 0) return;
    setBatchImporting(true);
    try {
      const customMap = readLocalCustomSpots();
      const deletedSet = new Set(readLocalDeletedSpotIds());
      let importedCount = 0;

      for (const place of discoveredPlaces) {
        const spotId = place.id || `spot-${selectedCampus.universityId}-${Date.now().toString(36)}-${importedCount}`;
        const payload: Row = {
          id: spotId,
          name: place.name,
          description: place.description,
          category: canonicalCategory(place.category),
          categoryLabel: place.categoryLabel,
          group: place.group,
          emoji: place.emoji,
          rating: place.rating || '4.7',
          busyTime: place.busyTime,
          latitude: place.latitude,
          longitude: place.longitude,
          campusId: selectedCampus.campusId,
          campusName: selectedCampus.campusNameTh,
          universityId: selectedCampus.universityId,
          universityName: selectedCampus.nameTh,
          region: selectedCampus.region,
          province: selectedCampus.province,
        };
        if (place.photoUrl && place.photoUrl.startsWith('https://')) {
          payload.placePhoto = {
            url: place.photoUrl,
            thumbnailUrl: place.photoUrl,
            credit: place.photoCredit || 'OpenStreetMap / Wikimedia',
            sourceUrl: 'https://www.openstreetmap.org',
            license: 'CC-BY-SA-4.0',
          };
        }
        customMap[spotId] = payload;
        deletedSet.delete(spotId);
        importedCount++;
      }

      writeLocalCustomSpots(customMap);
      writeLocalDeletedSpotIds(Array.from(deletedSet));
      void syncSpotsOverlayToRemoteConfig(customMap, Array.from(deletedSet));
      setDiscoveredPlaces([]);
      await loadSpots();
      onNotice(`✨ นำเข้าสถานที่จากแผนที่ทั้ง ${importedCount} จุด เข้าสู่ ${selectedCampus.campusNameTh} เรียบร้อยแล้ว!`);
    } catch (err: any) {
      onError(err?.message || 'นำเข้าสถานที่ทั้งหมดไม่สำเร็จ');
    } finally {
      setBatchImporting(false);
    }
  }

  function handleOpenCreateFromMapPlace(place: MapDiscoveredPlace) {
    setModalMode('create');
    setCurrentSpotId('');
    setFormCampusId(selectedCampus.campusId);
    setFormSpotId(place.id || `spot-${Date.now().toString(36)}`);
    setFormName(place.name);
    setFormDescription(place.description);
    setFormCategory(canonicalCategory(place.category));
    setFormCategoryLabel(place.categoryLabel || 'จุดนัดพบ');
    setFormGroup(place.group || 'โซนนั่งเล่นและพักผ่อนหย่อนใจ (Chill & Relax Zones)');
    setFormEmoji(place.emoji || '📍');
    setFormRating(place.rating || '4.8');
    setFormBusyTime(place.busyTime || 'คนเยอะช่วง 16:00–19:00');
    setFormLatitude(place.latitude.toFixed(6));
    setFormLongitude(place.longitude.toFixed(6));
    setGmapsInput('');
    setFormPhotoUrl(place.photoUrl || '');
    setFormThumbnailUrl(place.photoUrl || '');
    setFormCredit(place.photoCredit || 'CampusMate');
    setFormSourceUrl('https://getcampusmate.app');
    setFormLicense('owned');
    setFormRemovePhoto(false);
    setMapPhotos([]);
    setModalMapResults([]);
    setIsModalOpen(true);
    void handleFetchPhotosFromMapForModal(place.latitude, place.longitude, place.name);
  }

  async function handleFetchPhotosFromMapForModal(lat?: number, lng?: number, name?: string) {
    const activeModalCampus = getCampusById(formCampusId);
    const targetLat = lat ?? (parseFloat(formLatitude) || activeModalCampus.latitude);
    const targetLng = lng ?? (parseFloat(formLongitude) || activeModalCampus.longitude);
    const targetName = name ?? formName;
    setLoadingMapPhotos(true);
    try {
      const photos = await searchMapPhotosForSpot(targetLat, targetLng, targetName);
      setMapPhotos(photos);
    } catch {
      setMapPhotos([]);
    } finally {
      setLoadingMapPhotos(false);
    }
  }

  async function handleSelectMapPhotoAndUploadR2(candidate: WikimediaPhotoCandidate) {
    setUploadingToR2(true);
    try {
      const r2 = await transferRemotePhotoToR2(candidate.thumbnailUrl || candidate.url);
      setFormPhotoUrl(r2.url);
      setFormThumbnailUrl(r2.thumbnailUrl);
      setFormCredit(candidate.credit || 'Wikimedia Commons');
      setFormLicense(candidate.license.includes('CC0') ? 'CC0-1.0' : 'CC-BY-SA-4.0');
      setFormSourceUrl(candidate.sourceUrl || 'https://commons.wikimedia.org');
      setFormRemovePhoto(false);
      onNotice('ดึงรูปภาพจากแผนที่และอัปโหลดขึ้น Cloudflare R2 สำเร็จแล้ว!');
    } catch {
      // Fallback to direct HTTPS URL if cross-origin fetch blocked
      setFormPhotoUrl(candidate.url);
      setFormThumbnailUrl(candidate.thumbnailUrl || candidate.url);
      setFormCredit(candidate.credit || 'Wikimedia Commons');
      setFormSourceUrl(candidate.sourceUrl || 'https://commons.wikimedia.org');
      setFormRemovePhoto(false);
      onNotice('ดึงรูปภาพจากแผนที่ใส่ฟอร์มสำเร็จแล้ว!');
    } finally {
      setUploadingToR2(false);
    }
  }

  function handleStartCreate() {
    setModalMode('create');
    setCurrentSpotId('');
    setFormCampusId(selectedCampus.campusId);
    setFormSpotId(`spot-${selectedCampus.universityId}-${Date.now().toString(36)}`);
    setFormName('');
    setFormDescription('');
    setFormCategory('recreation_and_park');
    setFormCategoryLabel('โซนนั่งเล่น');
    setFormGroup('โซนนั่งเล่นและพักผ่อนหย่อนใจ (Chill & Relax Zones)');
    setFormEmoji('🌳');
    setFormRating('4.8');
    setFormBusyTime('คนเยอะช่วง 16:30–19:30');
    setFormLatitude(selectedCampus.latitude.toFixed(6));
    setFormLongitude(selectedCampus.longitude.toFixed(6));
    setGmapsInput('');
    setFormPhotoUrl('');
    setFormThumbnailUrl('');
    setFormCredit('CampusMate');
    setFormSourceUrl('https://getcampusmate.app');
    setFormLicense('owned');
    setFormRemovePhoto(false);
    setMapPhotos([]);
    setModalMapResults([]);
    setIsModalOpen(true);
  }

  function handleStartEdit(spot: Row, autoFetchMapPhotos = false) {
    const resolvedCampus = resolveSpotCampus(spot);
    setModalMode('edit');
    setCurrentSpotId(spot.id);
    setFormCampusId(resolvedCampus.campusId);
    setFormSpotId(spot.id || '');
    setFormName(spot.name || '');
    setFormDescription(spot.description || '');
    setFormCategory(canonicalCategory(spot.category || 'sport'));
    setFormCategoryLabel(spot.categoryLabel || '');
    setFormGroup(spot.group || '');
    setFormEmoji(spot.emoji || '📍');
    setFormRating(spot.rating || '4.8');
    setFormBusyTime(spot.busyTime || '');
    const lat = spot.latitude != null ? Number(spot.latitude) : resolvedCampus.latitude;
    const lng = spot.longitude != null ? Number(spot.longitude) : resolvedCampus.longitude;
    setFormLatitude(lat.toFixed(6));
    setFormLongitude(lng.toFixed(6));
    setGmapsInput('');

    const photo = spot.placePhoto || {};
    setFormPhotoUrl(photo.url || '');
    setFormThumbnailUrl(photo.thumbnailUrl || photo.url || '');
    setFormCredit(photo.credit || 'CampusMate');
    setFormSourceUrl(photo.sourceUrl || 'https://getcampusmate.app');
    setFormLicense(photo.license || 'owned');
    setFormRemovePhoto(false);
    setMapPhotos([]);
    setModalMapResults([]);
    setIsModalOpen(true);
    if (autoFetchMapPhotos) {
      void handleFetchPhotosFromMapForModal(lat, lng, spot.name || '');
    }
  }

  async function handleModalPlaceSearch() {
    const q = modalMapSearch.trim() || formName.trim();
    if (!q) {
      onError('กรุณาพิมพ์ชื่อสถานที่ที่ต้องการค้นหาจากแผนที่');
      return;
    }
    const activeModalCampus = getCampusById(formCampusId);
    recordCampusSearchQuery(activeModalCampus.campusId, q);
    setModalMapSearching(true);
    try {
      const results = await searchPlacesFromMap(
        q,
        activeModalCampus.latitude,
        activeModalCampus.longitude,
        activeModalCampus.radiusMeters,
      );
      setModalMapResults(results);
      if (results.length === 0) {
        onError(`ไม่พบ "${q}" บนแผนที่รอบ ${activeModalCampus.campusNameTh} ลองคลิกปักหมุดบนแผนที่ด้านล่างโดยตรง`);
      }
    } catch {
      onError('ค้นหาจากแผนที่ไม่สำเร็จ');
    } finally {
      setModalMapSearching(false);
    }
  }

  function handleApplyDiscoveredToModal(place: MapDiscoveredPlace) {
    setFormName(place.name);
    if (!formDescription.trim()) setFormDescription(place.description);
    setFormCategory(canonicalCategory(place.category));
    setFormCategoryLabel(place.categoryLabel);
    setFormGroup(place.group);
    setFormEmoji(place.emoji);
    setFormBusyTime(place.busyTime);
    setFormLatitude(place.latitude.toFixed(6));
    setFormLongitude(place.longitude.toFixed(6));
    setModalMapResults([]);
    onNotice(`ดึงข้อมูลและพิกัดของ "${place.name}" จากแผนที่เรียบร้อยแล้ว`);
    void handleFetchPhotosFromMapForModal(place.latitude, place.longitude, place.name);
  }

  async function handleModalMapPinClick(lat: number, lng: number) {
    const activeModalCampus = getCampusById(formCampusId);
    setFormLatitude(lat.toFixed(6));
    setFormLongitude(lng.toFixed(6));
    try {
      const rev = await reverseGeocodeMapPoint(lat, lng, activeModalCampus.campusNameTh);
      if (rev) {
        if (!formName.trim() || modalMode === 'create') {
          setFormName(rev.name);
          setFormCategory(canonicalCategory(rev.category));
          setFormCategoryLabel(rev.categoryLabel);
          setFormGroup(rev.group);
          setFormEmoji(rev.emoji);
          if (!formDescription.trim()) setFormDescription(rev.description);
        }
        onNotice(`ปักหมุดแผนที่: ${rev.name} (${lat.toFixed(5)}, ${lng.toFixed(5)})`);
      } else {
        onNotice(`อัปเดตพิกัดเป็น ${lat.toFixed(6)}, ${lng.toFixed(6)} แล้ว`);
      }
    } catch {
      onNotice(`อัปเดตพิกัดเป็น ${lat.toFixed(6)}, ${lng.toFixed(6)} แล้ว`);
    }
  }

  function handleApplyGmapsLink() {
    const coords = parseCoordinates(gmapsInput);
    if (!coords) {
      onError('ไม่พบพิกัดในข้อความ กรุณาระบุเป็นพิกัด ละติจูด,ลองจิจูด (เช่น 7.0086, 100.4984) หรือวางลิงก์ Google Maps');
      return;
    }
    setFormLatitude(coords.lat.toFixed(6));
    setFormLongitude(coords.lng.toFixed(6));
    setGmapsInput('');
    onNotice(`ดึงพิกัดสำเร็จ: ${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`);
  }

  function handleApplyPreset(preset: { name: string; lat: number; lng: number }) {
    setFormLatitude(preset.lat.toFixed(6));
    setFormLongitude(preset.lng.toFixed(6));
    if (!formName.trim() && modalMode === 'create') {
      setFormName(preset.name);
    }
    onNotice(`ใส่พิกัด "${preset.name}" แล้ว`);
  }

  function handleRemoveCurrentPhoto() {
    setFormRemovePhoto(true);
    setFormPhotoUrl('');
    setFormThumbnailUrl('');
    onNotice('เลือกนำรูปภาพออกจากสถานที่นี้แล้ว (กดบันทึกเพื่อยืนยัน)');
  }

  async function handleSaveSpot(e: React.FormEvent) {
    e.preventDefault();
    if (saving || uploadingToR2) return;

    const trimmedName = formName.trim();
    if (!trimmedName) {
      onError('กรุณาระบุชื่อสถานที่');
      return;
    }

    const lat = parseFloat(formLatitude);
    const lng = parseFloat(formLongitude);
    if (Number.isNaN(lat) || lat < -90 || lat > 90) {
      onError('ละติจูดต้องอยู่ระหว่าง -90 ถึง 90');
      return;
    }
    if (Number.isNaN(lng) || lng < -180 || lng > 180) {
      onError('ลองจิจูดต้องอยู่ระหว่าง -180 ถึง 180');
      return;
    }

    const trimmedPhotoUrl = formPhotoUrl.trim();
    if (!formRemovePhoto && trimmedPhotoUrl && !trimmedPhotoUrl.startsWith('https://')) {
      onError('URL ของรูปภาพต้องเป็นลิงก์ HTTPS เท่านั้น');
      return;
    }

    const targetCampus = getCampusById(formCampusId);

    setSaving(true);
    try {
      const payload: Row = {
        name: trimmedName,
        description: formDescription.trim(),
        category: formCategory,
        categoryLabel: formCategoryLabel.trim() || formCategory,
        group: formGroup.trim(),
        emoji: formEmoji.trim() || '📍',
        rating: formRating.trim() || '4.8',
        busyTime: formBusyTime.trim(),
        latitude: lat,
        longitude: lng,
        campusId: targetCampus.campusId,
        campusName: targetCampus.campusNameTh,
        universityId: targetCampus.universityId,
        universityName: targetCampus.nameTh,
        region: targetCampus.region,
        province: targetCampus.province,
      };

      if (formRemovePhoto) {
        payload.removePhoto = true;
        payload.placePhoto = null;
      } else if (trimmedPhotoUrl) {
        payload.placePhoto = {
          url: trimmedPhotoUrl,
          thumbnailUrl: formThumbnailUrl.trim() || trimmedPhotoUrl,
          credit: formCredit.trim() || 'CampusMate',
          sourceUrl: formSourceUrl.trim() || 'https://getcampusmate.app',
          license: formLicense,
        };
      }

      if (modalMode === 'create') {
        payload.id = formSpotId.trim() || `spot-${targetCampus.universityId}-${Date.now().toString(36)}`;
        const res = await saveOrUpsertSpot(payload, true);
        if (res.success) {
          onNotice(`เพิ่มสถานที่ใหม่ "${trimmedName}" ใน ${targetCampus.campusNameTh} เรียบร้อยแล้ว`);
          setIsModalOpen(false);
          await loadSpots();
        }
      } else {
        payload.id = currentSpotId;
        const res = await saveOrUpsertSpot(payload, false);
        if (res.success) {
          onNotice(`บันทึกข้อมูลสถานที่ "${trimmedName}" เรียบร้อยแล้ว`);
          setIsModalOpen(false);
          await loadSpots();
        }
      }
    } catch (err: any) {
      onError(err.message || 'บันทึกข้อมูลสถานที่ล้มเหลว');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingSpot || deleting) return;
    setDeleting(true);
    try {
      const targetId = String(deletingSpot.id);
      const customMap = readLocalCustomSpots();
      delete customMap[targetId];
      writeLocalCustomSpots(customMap);

      const deletedIds = Array.from(new Set([...readLocalDeletedSpotIds(), targetId]));
      writeLocalDeletedSpotIds(deletedIds);

      try {
        await api('deleteSpot', { id: targetId });
      } catch {
        // Persist deletion via local + remote overlay if live backend does not support deleteSpot yet
        void syncSpotsOverlayToRemoteConfig(customMap, deletedIds);
      }

      onNotice(`ลบสถานที่ "${deletingSpot.name}" ออกจากระบบเรียบร้อยแล้ว`);
      setDeletingSpot(null);
      if (isModalOpen && currentSpotId === targetId) {
        setIsModalOpen(false);
      }
      await loadSpots();
    } catch (err: any) {
      onError(err.message || 'ลบสถานที่ล้มเหลว');
    } finally {
      setDeleting(false);
    }
  }

  const filteredSpots = spots.filter((spot) => {
    const spotCampus = resolveSpotCampus(spot);
    const matchesCampus = campusFilterMode === 'all' || spotCampus.campusId === selectedCampus.campusId;

    const query = search.toLowerCase();
    const matchesSearch =
      !search ||
      spot.name?.toLowerCase().includes(query) ||
      spot.description?.toLowerCase().includes(query) ||
      spot.id?.toLowerCase().includes(query) ||
      spot.categoryLabel?.toLowerCase().includes(query) ||
      spot.group?.toLowerCase().includes(query) ||
      spotCampus.campusNameTh.toLowerCase().includes(query) ||
      spotCampus.nameTh.toLowerCase().includes(query);

    const matchesCategory = categoryFilter === 'all' || canonicalCategory(spot.category) === categoryFilter;

    const hasPhoto = !!spot.placePhoto?.url;
    const matchesPhoto =
      photoFilter === 'all' ||
      (photoFilter === 'with-photo' && hasPhoto) ||
      (photoFilter === 'no-photo' && !hasPhoto);

    return matchesCampus && matchesSearch && matchesCategory && matchesPhoto;
  });

  // Combine saved spots + discovered map places for the interactive Slippy Map
  const mapMarkers: SlippyMapMarker[] = [
    ...filteredSpots.map((s) => ({
      id: s.id,
      name: s.name || s.id,
      latitude: Number(s.latitude),
      longitude: Number(s.longitude),
      emoji: s.emoji || '📍',
      category: s.category,
      categoryLabel: s.categoryLabel,
      photoUrl: s.placePhoto?.thumbnailUrl || s.placePhoto?.url,
      isDiscovered: false,
    })),
    ...discoveredPlaces.map((d) => ({
      id: d.id,
      name: d.name,
      latitude: d.latitude,
      longitude: d.longitude,
      emoji: d.emoji || '📡',
      category: d.category,
      categoryLabel: d.categoryLabel,
      photoUrl: d.photoUrl,
      isDiscovered: true,
    })),
  ];

  const activeModalCampus = getCampusById(formCampusId);
  const modalPresets = activeModalCampus.presets?.length > 0 ? activeModalCampus.presets : PSU_PRESETS;

  return (
    <div className="spots-manager">
      {/* Hidden file input for 1-click R2 upload on any spot card */}
      <input
        ref={cardFileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file && targetCardSpot) {
            void handleQuickCardR2Upload(targetCardSpot, file);
          }
          e.target.value = '';
        }}
      />

      {/* Top Header */}
      <div className="panel-heading" style={{ marginBottom: 16 }}>
        <div>
          <h2>จัดการสถานที่ แผนที่สด และพื้นที่มหาวิทยาลัยทั่วไทย ({filteredSpots.length}/{spots.length} จุด)</h2>
          <p className="muted">
            รองรับมหาวิทยาลัยทั่วประเทศไทย · วิเคราะห์ข้อมูลจากการค้นหา · ดึงสถานที่จากแผนที่แต่ละมอและอัปโหลดรูปขึ้น Cloudflare R2 โดยตรง
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => void handleScanCampusMapPOIs('all')}
            disabled={busy || mapSearching}
            style={{
              background: '#e0f2fe',
              borderColor: '#7dd3fc',
              color: '#0369a1',
              fontWeight: 600,
            }}
          >
            <Radar size={15} className={mapSearching ? 'spin' : ''} /> ดึงสถานที่รอบ {selectedCampus.campusNameTh} จากแผนที่
          </button>
          <button
            type="button"
            className="primary"
            disabled={busy || loading}
            onClick={handleStartCreate}
            style={{ fontWeight: 600 }}
          >
            <Plus size={16} /> เพิ่มสถานที่ใน {selectedCampus.shortCode}
          </button>
          <button disabled={busy || loading} onClick={loadSpots}>
            <RefreshCw size={15} className={loading ? 'spin' : ''} /> รีเฟรช
          </button>
        </div>
      </div>

      {/* Nationwide University & Campus Intelligence Hub */}
      <NationwideUniversityHub
        selectedCampus={selectedCampus}
        campusFilterMode={campusFilterMode}
        spots={spots}
        discoveredPlaces={discoveredPlaces}
        onSelectCampus={handleSelectCampus}
        onChangeCampusFilterMode={setCampusFilterMode}
        onTriggerKeywordMapSearch={(kw) => void handleTriggerKeywordMapSearch(kw)}
        onTriggerScanCampusPOIs={(cat) => void handleScanCampusMapPOIs(cat)}
        onNotice={onNotice}
        onError={onError}
      />

      {/* Live Campus Weather & Air Quality API Panel (Bright Light Theme) */}
      <section
        className="panel"
        style={{
          padding: '16px 20px',
          marginBottom: 18,
          background: 'linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 55%, #f8fafc 100%)',
          border: '1px solid #bae6fd',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div
              style={{
                width: 54,
                height: 54,
                borderRadius: 14,
                background: '#ffffff',
                border: '1px solid #bae6fd',
                boxShadow: '0 4px 10px rgba(2, 132, 199, 0.08)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 28,
              }}
            >
              {weather?.emoji || '⛅'}
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11, fontWeight: 800, color: '#0284c7', letterSpacing: 0.6 }}>
                  LIVE WEATHER & AIR QUALITY API
                </span>
                <span className="badge" style={{ fontSize: 11, background: '#ffffff', border: '1px solid #cbd5e1', color: '#0f172a' }}>
                  📍 {weatherSpotName}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 3 }}>
                <strong style={{ fontSize: 22, color: '#0f172a' }}>
                  {weather ? `${weather.temperature}°C` : 'กำลังโหลด...'}
                </strong>
                {weather && (
                  <span style={{ fontSize: 13, color: '#334155', fontWeight: 500 }}>
                    {weather.label} · รู้สึกเหมือน {weather.apparentTemperature}°C
                  </span>
                )}
              </div>
            </div>
          </div>

          {weather && (
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#1e293b' }}>
                <CloudRain size={15} color="#0284c7" />
                <span>โอกาสฝน: <strong>{weather.rainProbability}%</strong> ({weather.precipitation} มม.)</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#1e293b' }}>
                <Droplets size={15} color="#2563eb" />
                <span>ความชื้น: <strong>{weather.humidity}%</strong></span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#1e293b' }}>
                <Wind size={15} color="#475569" />
                <span>ลม: <strong>{weather.windSpeed} km/h</strong></span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#1e293b' }}>
                <Sun size={15} color="#d97706" />
                <span>UV: <strong>{weather.uvIndex}</strong></span>
              </div>
              <div
                style={{
                  padding: '4px 10px',
                  borderRadius: 999,
                  background: '#ffffff',
                  border: `1.5px solid ${weather.aqiColor}`,
                  color: '#0f172a',
                  fontSize: 11,
                  fontWeight: 700,
                }}
              >
                AQI {weather.usAqi ?? '-'} · PM2.5 {weather.pm25 ?? '-'} µg/m³ ({weather.aqiLabel})
              </div>
              <button
                type="button"
                disabled={weatherLoading}
                onClick={() =>
                  void loadWeather(
                    selectedCampus.latitude,
                    selectedCampus.longitude,
                    `${selectedCampus.campusNameTh} (${selectedCampus.province})`,
                  )
                }
                style={{ padding: '5px 10px', fontSize: 11, background: '#ffffff' }}
              >
                <RefreshCw size={12} className={weatherLoading ? 'spin' : ''} /> อัปเดตอากาศ
              </button>
            </div>
          )}
        </div>

        {weather && (
          <div
            style={{
              marginTop: 12,
              paddingTop: 10,
              borderTop: '1px solid #bae6fd',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12,
            }}
          >
            <div style={{ fontSize: 12, color: '#0369a1', fontWeight: 500, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sparkles size={14} color="#d97706" />
              <span>{weather.recommendation}</span>
            </div>
            <div style={{ display: 'flex', gap: 8, overflowX: 'auto' }}>
              {weather.hourly.slice(0, 6).map((h) => (
                <div
                  key={h.time}
                  style={{
                    padding: '4px 8px',
                    borderRadius: 8,
                    background: '#ffffff',
                    border: '1px solid #bae6fd',
                    fontSize: 11,
                    color: '#0f172a',
                    textAlign: 'center',
                    minWidth: 58,
                  }}
                >
                  <div style={{ color: '#64748b', fontSize: 10 }}>{h.hourLabel}</div>
                  <div style={{ margin: '2px 0' }}>
                    {h.emoji} <strong>{h.temp}°</strong>
                  </div>
                  <div style={{ fontSize: 9, color: h.rainProb >= 50 ? '#0284c7' : '#64748b', fontWeight: 600 }}>
                    💧 {h.rainProb}%
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Interactive Map Explorer & Direct Place Pull */}
      <section className="panel" style={{ padding: 18, marginBottom: 20 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 14,
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
              <MapPin size={18} color="#2563eb" /> แผนที่สด {selectedCampus.campusNameTh} & ดึงสถานที่จาก Map โดยตรง
            </h3>
            <p className="muted small" style={{ margin: '2px 0 0' }}>
              ค้นหาชื่อสถานที่รอบ {selectedCampus.nameTh} หรือคลิกจุดใดก็ได้บนแผนที่เพื่อดึงชื่ออาคาร หมวดหมู่ และพิกัด GPS มาสร้างสถานที่ได้ทันที
            </p>
          </div>

          <form onSubmit={handleRunMapSearch} style={{ display: 'flex', gap: 8, flex: '1 1 360px', maxWidth: 520 }}>
            <div className="input-icon" style={{ flex: 1 }}>
              <Search size={15} />
              <input
                placeholder={`ค้นหาจาก Map รอบ ${selectedCampus.campusNameTh} เช่น หอสมุด, คาเฟ่, สนามกีฬา...`}
                value={mapSearchQuery}
                onChange={(e) => setMapSearchQuery(e.target.value)}
              />
            </div>
            <button type="submit" className="primary" disabled={mapSearching} style={{ whiteSpace: 'nowrap' }}>
              <Search size={14} /> {mapSearching ? 'กำลังค้นหา...' : 'ค้นหาบน Map'}
            </button>
          </form>
        </div>

        {/* Quick Scan Category Buttons */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12, alignItems: 'center' }}>
          <span className="small muted">สแกนดึงจากแผนที่ด่วน ({selectedCampus.shortCode}):</span>
          {(
            [
              { id: 'all', label: `📡 ทั้งแคมปัส ${selectedCampus.shortCode}` },
              { id: 'cafe', label: `☕ คาเฟ่ & ร้านน้ำรอบ ${selectedCampus.shortCode}` },
              { id: 'study', label: '📚 ห้องสมุด & อาคารเรียน' },
              { id: 'sports', label: '🏟️ สนามกีฬา & ฟิตเนส' },
              { id: 'chill', label: '🌿 สวน & จุดพักผ่อน' },
            ] as const
          ).map((btn) => (
            <button
              key={btn.id}
              type="button"
              disabled={mapSearching}
              onClick={() => void handleScanCampusMapPOIs(btn.id)}
              style={{ padding: '5px 10px', fontSize: 11 }}
            >
              {btn.label}
            </button>
          ))}
          {discoveredPlaces.length > 0 && (
            <button
              type="button"
              onClick={() => setDiscoveredPlaces([])}
              style={{ padding: '5px 10px', fontSize: 11, marginLeft: 'auto' }}
            >
              ล้างผลลัพธ์บนแผนที่ ({discoveredPlaces.length})
            </button>
          )}
        </div>

        {/* Interactive Slippy Map */}
        <InteractiveSlippyMap
          centerLat={mapCenter.lat}
          centerLng={mapCenter.lng}
          initialZoom={16}
          height={390}
          markers={mapMarkers}
          selectedId={selectedMapSpotId}
          activePin={
            clickedMapPin
              ? {
                  lat: clickedMapPin.lat,
                  lng: clickedMapPin.lng,
                  label: clickedMapPin.loading
                    ? 'กำลังดึงชื่อสถานที่จากแผนที่...'
                    : clickedMapPin.place?.name || 'จุดที่คลิกบนแผนที่',
                }
              : null
          }
          onSelectMarker={(marker) => {
            setSelectedMapSpotId(marker.id);
            void loadWeather(marker.latitude, marker.longitude, marker.name);
            if (marker.isDiscovered) {
              const found = discoveredPlaces.find((p) => p.id === marker.id);
              if (found) handleOpenCreateFromMapPlace(found);
            } else {
              const existing = spots.find((s) => s.id === marker.id);
              if (existing) handleStartEdit(existing);
            }
          }}
          onMapClick={(lat, lng) => void handleMapClick(lat, lng)}
        />

        {/* Clicked Map Point Banner (Reverse Geocoded from Map) */}
        {clickedMapPin && (
          <div
            style={{
              marginTop: 12,
              padding: '12px 16px',
              borderRadius: 12,
              background: '#eff6ff',
              border: '1px solid #93c5fd',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12,
            }}
          >
            <div>
              <div style={{ fontSize: 11, color: '#1d4ed8', fontWeight: 700 }}>
                📍 ดึงข้อมูลจากพิกัดที่คลิกบนแผนที่ ({clickedMapPin.lat.toFixed(6)}, {clickedMapPin.lng.toFixed(6)})
              </div>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a', marginTop: 2 }}>
                {clickedMapPin.loading
                  ? 'กำลังค้นหาชื่ออาคาร/สถานที่จาก OpenStreetMap...'
                  : clickedMapPin.place
                    ? `${clickedMapPin.place.emoji} ${clickedMapPin.place.name} (${clickedMapPin.place.categoryLabel})`
                    : `จุดนัดพบใหม่บนแผนที่ ${selectedCampus.campusNameTh}`}
              </div>
              {clickedMapPin.place?.description && (
                <div className="small muted">{clickedMapPin.place.description}</div>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {clickedMapPin.place && (
                <button
                  type="button"
                  className="primary"
                  disabled={importingPlaceId !== null}
                  onClick={() => void handleDirectImportFromMap(clickedMapPin.place!)}
                >
                  <Download size={14} /> นำเข้าทันที
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (clickedMapPin.place) {
                    handleOpenCreateFromMapPlace(clickedMapPin.place);
                  } else {
                    handleStartCreate();
                    setFormLatitude(clickedMapPin.lat.toFixed(6));
                    setFormLongitude(clickedMapPin.lng.toFixed(6));
                  }
                }}
              >
                <Plus size={14} /> เปิดฟอร์มสร้างจากจุดนี้
              </button>
              <button type="button" onClick={() => setClickedMapPin(null)}>
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        {/* Discovered Places from Map Grid (Bright Light Theme) */}
        {discoveredPlaces.length > 0 && (
          <div
            style={{
              marginTop: 16,
              padding: 14,
              borderRadius: 12,
              background: '#f0f9ff',
              border: '1px solid #bae6fd',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 10,
                marginBottom: 12,
              }}
            >
              <h4 style={{ margin: 0, fontSize: 14, color: '#0369a1' }}>
                📡 สถานที่ที่ดึงมาจากแผนที่ {selectedCampus.campusNameTh} โดยตรง ({discoveredPlaces.length} จุด) — กดคลิกเดียวเพื่อนำเข้าแอป
              </h4>
              <button
                type="button"
                className="primary"
                disabled={batchImporting}
                onClick={() => void handleBatchImportDiscoveredPlaces()}
                style={{ fontSize: 12, padding: '6px 14px', fontWeight: 700 }}
              >
                <Download size={14} />{' '}
                {batchImporting
                  ? 'กำลังนำเข้าทั้งหมด...'
                  : `⚡ นำเข้าทั้งหมดเข้า ${selectedCampus.shortCode} (${discoveredPlaces.length} จุด)`}
              </button>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))',
                gap: 10,
                maxHeight: 300,
                overflowY: 'auto',
                paddingRight: 4,
              }}
            >
              {discoveredPlaces.map((place) => (
                <div
                  key={place.id}
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    background: '#ffffff',
                    border: '1px solid #cbd5e1',
                    boxShadow: '0 2px 6px rgba(15, 23, 42, 0.04)',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, alignItems: 'flex-start' }}>
                      <strong style={{ fontSize: 13, color: '#0f172a' }}>
                        {place.emoji} {place.name}
                      </strong>
                      <span
                        className="badge"
                        style={{
                          fontSize: 10,
                          background: '#e0f2fe',
                          color: '#0369a1',
                          border: '1px solid #bae6fd',
                          flexShrink: 0,
                        }}
                      >
                        {place.categoryLabel}
                      </span>
                    </div>
                    <p style={{ margin: '4px 0', fontSize: 11, color: '#475569' }}>
                      {place.description}
                    </p>
                    <div style={{ fontSize: 10, color: '#0284c7', fontWeight: 600 }}>
                      📍 {place.latitude.toFixed(5)}, {place.longitude.toFixed(5)} · แหล่งข้อมูล: {place.source.toUpperCase()}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      style={{ padding: '4px 8px', fontSize: 11 }}
                      onClick={() => {
                        setMapCenter({ lat: place.latitude, lng: place.longitude });
                        setSelectedMapSpotId(place.id);
                      }}
                    >
                      ดูบนแผนที่
                    </button>
                    <button
                      type="button"
                      style={{ padding: '4px 8px', fontSize: 11 }}
                      onClick={() => handleOpenCreateFromMapPlace(place)}
                    >
                      แก้ไขก่อนเพิ่ม
                    </button>
                    <button
                      type="button"
                      className="primary"
                      disabled={importingPlaceId === place.id}
                      style={{ padding: '4px 10px', fontSize: 11 }}
                      onClick={() => void handleDirectImportFromMap(place)}
                    >
                      {importingPlaceId === place.id ? 'กำลังนำเข้า...' : '⚡ นำเข้าทันที'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Filters & Search */}
      <section className="panel" style={{ padding: '16px 20px', marginBottom: 20 }}>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
          <div className="input-icon" style={{ flex: '1 1 280px' }}>
            <Search size={16} />
            <input
              placeholder="ค้นหาชื่อสถานที่ในระบบ, คำอธิบาย, หมวด หรือ Spot ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <label style={{ margin: 0, flexDirection: 'row', alignItems: 'center', gap: 6, fontSize: 12 }}>
              <span className="muted">รูปภาพ:</span>
              <select
                value={photoFilter}
                onChange={(e) => setPhotoFilter(e.target.value as any)}
                style={{ padding: '6px 10px', fontSize: 12 }}
              >
                <option value="all">รูปทั้งหมด</option>
                <option value="with-photo">มีรูปภาพแล้ว (R2 / HTTPS)</option>
                <option value="no-photo">ยังไม่มีรูปภาพ</option>
              </select>
            </label>
          </div>
        </div>

        {/* Category Chips */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={categoryFilter === cat.id ? 'primary' : ''}
              style={{ padding: '6px 12px', fontSize: 12 }}
              onClick={() => setCategoryFilter(cat.id)}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </section>

      {/* Empty State */}
      {filteredSpots.length === 0 && !loading && (
        <div className="empty panel" style={{ textAlign: 'center', padding: '40px 20px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 14 }}>
          <MapPin size={42} color="#0284c7" style={{ marginBottom: 10 }} />
          <h3 style={{ color: '#0f172a' }}>ยังไม่มีสถานที่ของ {selectedCampus.campusNameTh} ในระบบ</h3>
          <p className="muted" style={{ maxWidth: 460, margin: '6px auto 16px' }}>
            {discoveredPlaces.length > 0
              ? `ตรวจพบสถานที่จริงรอบ ${selectedCampus.campusNameTh} จาก OpenStreetMap ทั้งหมด ${discoveredPlaces.length} จุด พร้อมนำเข้าทันที!`
              : `กดสแกนดึงสถานที่จริงรอบ ${selectedCampus.campusNameTh} จากแผนที่ หรือเพิ่มสถานที่ใหม่`}
          </p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
            {discoveredPlaces.length > 0 ? (
              <button
                type="button"
                disabled={batchImporting}
                onClick={handleBatchImportDiscoveredPlaces}
                style={{
                  background: '#0284c7',
                  color: '#ffffff',
                  border: '1px solid #0284c7',
                  fontWeight: 700,
                  padding: '8px 18px',
                }}
              >
                <Sparkles size={16} /> ⚡ นำเข้าสถานที่จากแผนที่ทั้งหมด ({discoveredPlaces.length} จุด) ทันที
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleScanCampusMapPOIs('all')}
                disabled={mapSearching}
                style={{
                  background: '#e0f2fe',
                  color: '#0369a1',
                  borderColor: '#7dd3fc',
                  fontWeight: 700,
                }}
              >
                <Radar size={16} className={mapSearching ? 'spin' : ''} /> 📡 สแกนดึงสถานที่จากแผนที่ {selectedCampus.campusNameTh}
              </button>
            )}
            <button className="primary" onClick={handleStartCreate}>
              <Plus size={15} /> เพิ่มสถานที่เองใน {selectedCampus.shortCode}
            </button>
          </div>
        </div>
      )}

      {/* Spots Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))',
          gap: 18,
          marginBottom: 30,
        }}
      >
        {filteredSpots.map((spot) => {
          const photo = spot.placePhoto || {};
          const hasPhoto = !!photo.url;
          const isUploadingThisCard = uploadingCardSpotId === spot.id;
          const isDragOver = dragOverCardId === spot.id;
          const spotCampus = resolveSpotCampus(spot);

          return (
            <div
              key={spot.id}
              className="panel"
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverCardId(spot.id);
              }}
              onDragLeave={() => setDragOverCardId((prev) => (prev === spot.id ? null : prev))}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverCardId(null);
                const file = e.dataTransfer.files?.[0];
                if (file) void handleQuickCardR2Upload(spot, file);
              }}
              style={{
                display: 'flex',
                flexDirection: 'column',
                padding: 16,
                margin: 0,
                position: 'relative',
                borderRadius: 12,
                border: isDragOver ? '2px dashed #0284c7' : undefined,
              }}
            >
              {/* Image Preview Area + Drag & Drop R2 Upload */}
              <div
                style={{
                  height: 195,
                  borderRadius: 10,
                  overflow: 'hidden',
                  background: hasPhoto ? '#f1f5f9' : 'linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 50%, #ede9fe 100%)',
                  border: '1px solid #e2e8f0',
                  position: 'relative',
                  marginBottom: 14,
                  cursor: hasPhoto ? 'pointer' : 'default',
                }}
                onClick={() => hasPhoto && setPreviewImage(photo.url)}
              >
                {hasPhoto ? (
                  <img
                    src={photo.thumbnailUrl || photo.url}
                    alt={spot.name}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  <div
                    style={{
                      height: '100%',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#334155',
                      gap: 8,
                      padding: 16,
                      textAlign: 'center',
                    }}
                  >
                    <UploadCloud size={34} color="#0284c7" />
                    <span style={{ fontSize: 12 }}>
                      ลากไฟล์รูปมาวางที่นี่ หรือกดปุ่ม <strong>"อัปโหลดรูปขึ้น R2"</strong> ด้านล่าง
                    </span>
                  </div>
                )}

                {isUploadingThisCard && (
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      background: 'rgba(255, 255, 255, 0.9)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#0284c7',
                      gap: 8,
                      fontWeight: 700,
                      fontSize: 13,
                    }}
                  >
                    <RefreshCw size={24} className="spin" />
                    <span>กำลังอัปโหลดขึ้น Cloudflare R2...</span>
                  </div>
                )}

                {/* Emoji badge */}
                <span
                  style={{
                    position: 'absolute',
                    top: 10,
                    right: 10,
                    fontSize: 18,
                    background: 'rgba(255, 255, 255, 0.92)',
                    border: '1px solid #e2e8f0',
                    borderRadius: 8,
                    padding: '2px 8px',
                    boxShadow: '0 2px 6px rgba(15,23,42,0.1)',
                  }}
                >
                  {spot.emoji || '📍'}
                </span>

                {/* Category Badge */}
                <span
                  className={'badge ' + (spot.category || 'sports')}
                  style={{
                    position: 'absolute',
                    bottom: 10,
                    left: 10,
                    fontWeight: 600,
                  }}
                >
                  {spot.categoryLabel || spot.category}
                </span>

                {/* Quick R2 Upload Button Overlay */}
                <button
                  type="button"
                  disabled={isUploadingThisCard}
                  onClick={(e) => {
                    e.stopPropagation();
                    setTargetCardSpot(spot);
                    cardFileInputRef.current?.click();
                  }}
                  style={{
                    position: 'absolute',
                    bottom: 10,
                    right: 10,
                    padding: '5px 10px',
                    fontSize: 11,
                    fontWeight: 700,
                    borderRadius: 8,
                    background: '#0284c7',
                    color: '#fff',
                    border: 'none',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    boxShadow: '0 4px 12px rgba(2,132,199,0.28)',
                  }}
                >
                  <UploadCloud size={13} />
                  {hasPhoto ? 'เปลี่ยนรูป (R2)' : 'อัปโหลดรูปขึ้น R2'}
                </button>
              </div>

              {/* Title & Info */}
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 4 }}>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: 999,
                      background: '#e0f2fe',
                      border: '1px solid #bae6fd',
                      color: '#0369a1',
                    }}
                  >
                    🎓 {spotCampus.shortCode} · {spotCampus.campusNameTh}
                  </span>
                  <code style={{ fontSize: 10, color: '#64748b' }}>{spot.id}</code>
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                  <h3 style={{ margin: '0 0 6px', fontSize: 16, lineHeight: 1.4 }}>{spot.name}</h3>
                </div>

                <p
                  className="muted small"
                  style={{
                    margin: '0 0 10px',
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {spot.description || 'ไม่มีคำอธิบาย'}
                </p>

                {/* Coordinate & Rating Bar */}
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 11,
                    color: '#64748b',
                    marginBottom: 10,
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                    <Star size={12} color="#f59e0b" fill="#f59e0b" />
                    <strong>{spot.rating || '4.8'}</strong>
                  </span>
                  <span>•</span>
                  <span>{spot.busyTime || 'ช่วงเวลาเปิดทั่วไป'}</span>
                  <span>•</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (spot.latitude && spot.longitude) {
                        setMapCenter({ lat: Number(spot.latitude), lng: Number(spot.longitude) });
                        setSelectedMapSpotId(spot.id);
                        void loadWeather(Number(spot.latitude), Number(spot.longitude), spot.name);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }
                    }}
                    style={{
                      padding: '2px 6px',
                      fontSize: 11,
                      background: 'transparent',
                      border: 'none',
                      color: '#0284c7',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 3,
                    }}
                  >
                    <Compass size={11} />
                    {spot.latitude
                      ? `${Number(spot.latitude).toFixed(4)}, ${Number(spot.longitude).toFixed(4)}`
                      : 'ไม่มีพิกัด'}
                  </button>
                </div>
              </div>

              {/* Actions Footer */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  borderTop: '1px solid #e2e8f0',
                  paddingTop: 12,
                  marginTop: 6,
                  gap: 6,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <button
                    type="button"
                    style={{ padding: '6px 9px', fontSize: 11 }}
                    title="ดึงรูปภาพสถานที่นี้จากแผนที่/Wikimedia"
                    onClick={() => handleStartEdit(spot, true)}
                  >
                    <ImageIcon size={12} /> ดึงรูปจาก Map
                  </button>
                  <button
                    type="button"
                    className="danger"
                    style={{ padding: '6px 9px', fontSize: 11 }}
                    title="ลบสถานที่นี้"
                    onClick={() => setDeletingSpot(spot)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>

                <button
                  className="primary"
                  style={{ padding: '6px 12px', fontSize: 12 }}
                  onClick={() => handleStartEdit(spot, false)}
                >
                  <Edit3 size={13} /> แก้ไขสถานที่และรูป
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div
          onPaste={(e) => {
            const items = e.clipboardData?.items;
            if (!items) return;
            for (const item of Array.from(items)) {
              if (item.type.startsWith('image/')) {
                const file = item.getAsFile();
                if (file) {
                  e.preventDefault();
                  void handleModalR2Upload(file);
                  break;
                }
              }
            }
          }}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.45)',
            backdropFilter: 'blur(4px)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div
            className="panel"
            style={{
              width: '100%',
              maxWidth: 740,
              maxHeight: '92vh',
              overflowY: 'auto',
              margin: 0,
              padding: 26,
              background: '#ffffff',
              boxShadow: '0 25px 60px rgba(15,23,42,0.22)',
              borderRadius: 16,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 16,
              }}
            >
              <div>
                <p className="eyebrow">{modalMode === 'create' ? 'CREATE CAMPUS SPOT' : 'EDIT CAMPUS SPOT'}</p>
                <h2 style={{ margin: 0, fontSize: 18 }}>
                  {modalMode === 'create' ? '✨ เพิ่มสถานที่ใหม่ / ดึงจากแผนที่' : `แก้ไข: ${formName || currentSpotId}`}
                </h2>
              </div>
              <button
                type="button"
                className="icon-button"
                disabled={busy || saving}
                onClick={() => setIsModalOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            {/* Direct Map Search & Auto-Fill Box inside Modal */}
            <div
              style={{
                padding: 14,
                borderRadius: 12,
                background: '#f0f9ff',
                border: '1px solid #bae6fd',
                marginBottom: 16,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700, color: '#0369a1', marginBottom: 8 }}>
                🗺️ ดึงชื่อสถานที่ หมวดหมู่ และพิกัดจากแผนที่ {activeModalCampus.campusNameTh} โดยตรง
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  style={{ flex: 1, fontSize: 13 }}
                  placeholder="พิมพ์ชื่อสถานที่ เช่น หอสมุด, คณะวิศวะ, โรงช้าง, คาเฟ่..."
                  value={modalMapSearch}
                  onChange={(e) => setModalMapSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleModalPlaceSearch();
                    }
                  }}
                />
                <button
                  type="button"
                  className="primary"
                  disabled={modalMapSearching}
                  onClick={() => void handleModalPlaceSearch()}
                >
                  <Search size={14} /> {modalMapSearching ? 'กำลังค้นหา...' : 'ดึงจาก Map'}
                </button>
              </div>

              {modalMapResults.length > 0 && (
                <div style={{ marginTop: 10, display: 'grid', gap: 6, maxHeight: 170, overflowY: 'auto' }}>
                  {modalMapResults.map((r) => (
                    <div
                      key={r.id}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: '#ffffff',
                        border: '1px solid #cbd5e1',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <div style={{ fontSize: 12, color: '#0f172a' }}>
                        <strong>
                          {r.emoji} {r.name}
                        </strong>{' '}
                        <span className="muted">
                          ({r.latitude.toFixed(5)}, {r.longitude.toFixed(5)})
                        </span>
                        <div className="muted" style={{ fontSize: 11 }}>
                          {r.description}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="primary"
                        style={{ padding: '4px 10px', fontSize: 11, whiteSpace: 'nowrap' }}
                        onClick={() => handleApplyDiscoveredToModal(r)}
                      >
                        ใช้ข้อมูลนี้
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form onSubmit={handleSaveSpot}>
              {/* University & Campus Selector */}
              <label style={{ marginBottom: 12 }}>
                🎓 มหาวิทยาลัย / พื้นที่แคมปัส (ครอบคลุมทั่วประเทศไทย)
                <select
                  value={formCampusId}
                  disabled={busy || saving}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setFormCampusId(nextId);
                    const nextCampus = getCampusById(nextId);
                    if (modalMode === 'create') {
                      setFormLatitude(nextCampus.latitude.toFixed(6));
                      setFormLongitude(nextCampus.longitude.toFixed(6));
                    }
                  }}
                >
                  {getAllUniversityCampuses().map((c) => (
                    <option key={c.campusId} value={c.campusId}>
                      [{c.shortCode}] {c.campusNameTh} — {c.nameTh} (จ.{c.province})
                    </option>
                  ))}
                </select>
              </label>

              {/* Spot ID & Name */}
              <div className="form-grid">
                <label>
                  รหัสสถานที่ (Spot ID)
                  <input
                    required
                    disabled={modalMode === 'edit' || busy || saving}
                    value={formSpotId}
                    onChange={(e) => setFormSpotId(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '-'))}
                    placeholder="เช่น spot-library-cafe"
                  />
                </label>
                <label>
                  ชื่อสถานที่
                  <input
                    required
                    value={formName}
                    disabled={busy || saving}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="เช่น ลานกิจกรรมหน้าตึกฟักทอง"
                  />
                </label>
              </div>

              {/* Emoji Picker */}
              <div style={{ marginBottom: 12 }}>
                <label style={{ marginBottom: 4 }}>สัญลักษณ์หรือไอคอนประจำจุด</label>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <input
                    style={{ width: 72, textAlign: 'center', fontSize: 18 }}
                    value={formEmoji}
                    disabled={busy || saving}
                    onChange={(e) => setFormEmoji(e.target.value)}
                  />
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {QUICK_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        style={{ padding: '4px 8px', fontSize: 16 }}
                        onClick={() => setFormEmoji(emoji)}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Description */}
              <label>
                คำอธิบายสถานที่และจุดสังเกต
                <textarea
                  value={formDescription}
                  disabled={busy || saving}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="เช่น อยู่ข้างอาคารเรียนรวม มีโต๊ะม้าหินอ่อน และปลั๊กไฟให้บริการ..."
                  rows={2}
                />
              </label>

              {/* Category & Category Label */}
              <div className="form-grid">
                <label>
                  หมวดหมู่หลัก
                  <select
                    value={formCategory}
                    disabled={busy || saving}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormCategory(val);
                      const opt = CATEGORY_OPTIONS.find((o) => o.value === val);
                      if (opt && !formCategoryLabel) {
                        setFormCategoryLabel(opt.label.split(' ')[0]);
                      }
                    }}
                  >
                    {CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  ป้ายกำกับหมวดหมู่ (ภาษาไทย)
                  <input
                    value={formCategoryLabel}
                    disabled={busy || saving}
                    onChange={(e) => setFormCategoryLabel(e.target.value)}
                    placeholder="เช่น คาเฟ่ริมอ่างน้ำ, อ่านหนังสือ 24 ชม."
                  />
                </label>
              </div>

              {/* Group & Busy Time */}
              <div className="form-grid">
                <label>
                  กลุ่ม / โซนสถานที่
                  <input
                    value={formGroup}
                    disabled={busy || saving}
                    onChange={(e) => setFormGroup(e.target.value)}
                    placeholder="เช่น โซนอ่านหนังสือ / Co-working Space"
                  />
                </label>
                <label>
                  ช่วงเวลาคนเยอะ
                  <input
                    value={formBusyTime}
                    disabled={busy || saving}
                    onChange={(e) => setFormBusyTime(e.target.value)}
                    placeholder="เช่น คนเยอะช่วง 16:30–20:30"
                  />
                </label>
              </div>

              {/* Interactive Map Coordinate Picker */}
              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  padding: 14,
                  borderRadius: 12,
                  marginTop: 14,
                  marginBottom: 14,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <h4 style={{ margin: 0, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6, color: '#0f172a' }}>
                    <Compass size={16} color="#0284c7" /> คลิกปักหมุดบนแผนที่เพื่อดึงพิกัดและชื่อสถานที่
                  </h4>
                  {formLatitude && formLongitude && (
                    <a
                      href={`https://www.google.com/maps?q=${formLatitude},${formLongitude}`}
                      target="_blank"
                      rel="noreferrer"
                      style={{ fontSize: 11, color: '#0284c7', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 3 }}
                    >
                      เปิดดูบน Google Maps <ExternalLink size={10} />
                    </a>
                  )}
                </div>

                <div style={{ marginBottom: 12 }}>
                  <InteractiveSlippyMap
                    centerLat={parseFloat(formLatitude) || PSU_CENTER.latitude}
                    centerLng={parseFloat(formLongitude) || PSU_CENTER.longitude}
                    initialZoom={17}
                    height={230}
                    activePin={{
                      lat: parseFloat(formLatitude) || PSU_CENTER.latitude,
                      lng: parseFloat(formLongitude) || PSU_CENTER.longitude,
                      label: formName || 'จุดที่เลือก',
                    }}
                    onMapClick={(lat, lng) => void handleModalMapPinClick(lat, lng)}
                  />
                </div>

                <div className="form-grid" style={{ marginBottom: 10 }}>
                  <label style={{ margin: 0 }}>
                    ละติจูด (Latitude)
                    <input
                      type="number"
                      step="any"
                      required
                      value={formLatitude}
                      disabled={busy || saving}
                      onChange={(e) => setFormLatitude(e.target.value)}
                    />
                  </label>
                  <label style={{ margin: 0 }}>
                    ลองจิจูด (Longitude)
                    <input
                      type="number"
                      step="any"
                      required
                      value={formLongitude}
                      disabled={busy || saving}
                      onChange={(e) => setFormLongitude(e.target.value)}
                    />
                  </label>
                </div>

                {/* Google Maps Link / Paste Box */}
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
                  <input
                    style={{ flex: 1, fontSize: 12 }}
                    placeholder="หรือวางลิงก์ Google Maps / พิกัดที่คัดลอกมาที่นี่..."
                    value={gmapsInput}
                    onChange={(e) => setGmapsInput(e.target.value)}
                  />
                  <button type="button" style={{ fontSize: 12, padding: '7px 12px' }} onClick={handleApplyGmapsLink}>
                    ดึงพิกัด
                  </button>
                </div>

                {/* Presets */}
                <div>
                  <span className="small muted" style={{ display: 'block', marginBottom: 4 }}>
                    เลือกพิกัดจุดสำคัญใน {activeModalCampus.campusNameTh} ด่วน:
                  </span>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {modalPresets.map((p) => (
                      <button
                        key={p.name}
                        type="button"
                        style={{ padding: '4px 8px', fontSize: 11 }}
                        onClick={() => handleApplyPreset(p)}
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Direct Cloudflare R2 Photo Upload & Map Photo Pull Section */}
              <div
                style={{
                  borderTop: '1px solid #e2e8f0',
                  marginTop: 18,
                  paddingTop: 16,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <h3 style={{ fontSize: 15, margin: 0 }}>
                      ☁️ รูปภาพสถานที่ (อัปโหลดขึ้น Cloudflare R2 โดยตรง)
                    </h3>
                    <p className="muted small" style={{ margin: '2px 0 0' }}>
                      เลือกไฟล์รูปภาพ ลากวาง หรือกดวางรูป (Ctrl+V) เพื่ออัปโหลดขึ้น R2 อัตโนมัติโดยไม่ต้องใส่ลิงก์เอง
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      disabled={loadingMapPhotos || uploadingToR2}
                      onClick={() => void handleFetchPhotosFromMapForModal()}
                      style={{ fontSize: 11, padding: '5px 10px' }}
                    >
                      <ImageIcon size={13} />{' '}
                      {loadingMapPhotos ? 'กำลังค้นหารูป...' : 'ดึงรูปภาพจากแผนที่/Wikimedia'}
                    </button>
                    {formPhotoUrl && !formRemovePhoto && (
                      <button
                        type="button"
                        className="danger"
                        style={{ fontSize: 11, padding: '5px 10px' }}
                        onClick={handleRemoveCurrentPhoto}
                      >
                        <Trash2 size={12} /> ลบรูปออก
                      </button>
                    )}
                  </div>
                </div>

                {/* Direct R2 Dropzone */}
                {!formRemovePhoto && (
                  <label
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const file = e.dataTransfer.files?.[0];
                      if (file) void handleModalR2Upload(file);
                    }}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '18px 16px',
                      borderRadius: 12,
                      border: '2px dashed #38bdf8',
                      background: '#f0f9ff',
                      cursor: uploadingToR2 ? 'wait' : 'pointer',
                      textAlign: 'center',
                      marginBottom: 14,
                    }}
                  >
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={busy || saving || uploadingToR2}
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleModalR2Upload(file);
                        e.target.value = '';
                      }}
                    />
                    <UploadCloud size={28} color="#0284c7" style={{ marginBottom: 6 }} />
                    <strong style={{ fontSize: 13, color: '#0f172a' }}>
                      {uploadingToR2
                        ? '⏳ กำลังบีบอัดและอัปโหลดรูปภาพขึ้น Cloudflare R2...'
                        : 'คลิกเพื่อเลือกไฟล์รูปภาพ หรือลากไฟล์มาวางที่นี่ (อัปโหลดขึ้น R2 ทันที)'}
                    </strong>
                    <span className="small muted" style={{ marginTop: 2 }}>
                      รองรับไฟล์ JPG, PNG, WEBP · ระบบจะย่อขนาดและสร้างลิงก์ Cloudflare R2 ให้อัตโนมัติ
                    </span>
                  </label>
                )}

                {/* Map / Wikimedia Photo Candidates */}
                {mapPhotos.length > 0 && !formRemovePhoto && (
                  <div
                    style={{
                      marginBottom: 14,
                      padding: 12,
                      borderRadius: 10,
                      background: '#f8fafc',
                      border: '1px solid #cbd5e1',
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8, color: '#0369a1' }}>
                      🖼️ รูปภาพที่พบใกล้พิกัดแผนที่ ({mapPhotos.length} รูป) — คลิกเพื่อดึงขึ้น Cloudflare R2 ทันที:
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))',
                        gap: 8,
                        maxHeight: 200,
                        overflowY: 'auto',
                      }}
                    >
                      {mapPhotos.map((cand) => (
                        <div
                          key={cand.url}
                          onClick={() => void handleSelectMapPhotoAndUploadR2(cand)}
                          style={{
                            borderRadius: 8,
                            overflow: 'hidden',
                            border: '1px solid #cbd5e1',
                            cursor: 'pointer',
                            background: '#ffffff',
                          }}
                        >
                          <img
                            src={cand.thumbnailUrl}
                            alt={cand.title}
                            style={{ width: '100%', height: 84, objectFit: 'cover', display: 'block' }}
                          />
                          <div style={{ padding: '4px 6px', fontSize: 10, color: '#334155' }}>
                            <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {cand.title}
                            </div>
                            <div style={{ color: '#0284c7', fontWeight: 700 }}>⚡ ดึงขึ้น R2</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Current Uploaded R2 Image Preview */}
                {formRemovePhoto ? (
                  <div
                    style={{
                      padding: 12,
                      background: '#fef2f2',
                      border: '1px solid #fecaca',
                      borderRadius: 8,
                      color: '#b91c1c',
                      fontSize: 12,
                      marginBottom: 14,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <AlertTriangle size={16} />
                    <span>รูปภาพจะถูกนำออกจากสถานที่นี้เมื่อกดบันทึก</span>
                    <button
                      type="button"
                      style={{ marginLeft: 'auto', fontSize: 11, padding: '3px 8px' }}
                      onClick={() => setFormRemovePhoto(false)}
                    >
                      ยกเลิกการลบรูป
                    </button>
                  </div>
                ) : (
                  formPhotoUrl && (
                    <div
                      style={{
                        height: 180,
                        borderRadius: 10,
                        overflow: 'hidden',
                        background: '#f1f5f9',
                        marginBottom: 12,
                        position: 'relative',
                        border: '1px solid #86efac',
                      }}
                    >
                      <img
                        src={formThumbnailUrl || formPhotoUrl}
                        alt="ตัวอย่างรูปภาพบน R2"
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                      <span
                        style={{
                          position: 'absolute',
                          bottom: 8,
                          left: 8,
                          background: 'rgba(16, 185, 129, 0.92)',
                          color: 'white',
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '4px 10px',
                          borderRadius: 6,
                        }}
                      >
                        ✓ พร้อมบันทึก (Cloudflare R2 / HTTPS)
                      </span>
                    </div>
                  )
                )}

                {/* Optional Advanced Manual URL & Attribution */}
                {!formRemovePhoto && (
                  <div>
                    <button
                      type="button"
                      onClick={() => setShowAdvancedUrl((v) => !v)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#64748b',
                        fontSize: 11,
                        cursor: 'pointer',
                        padding: 0,
                        marginBottom: 8,
                        textDecoration: 'underline',
                      }}
                    >
                      {showAdvancedUrl
                        ? 'ซ่อนตัวเลือกขั้นสูง (เครดิตภาพ / ลิงก์ภายนอก)'
                        : '⚙️ ตัวเลือกขั้นสูง: แก้ไขเครดิตภาพ หรือวางลิงก์ HTTPS เอง (ไม่บังคับ)'}
                    </button>

                    {showAdvancedUrl && (
                      <div
                        style={{
                          padding: 12,
                          borderRadius: 10,
                          background: '#f8fafc',
                          border: '1px solid #cbd5e1',
                        }}
                      >
                        <label>
                          ลิงก์รูปภาพ (สร้างให้อัตโนมัติเมื่ออัปโหลดขึ้น R2)
                          <input
                            value={formPhotoUrl}
                            disabled={busy || saving}
                            onChange={(e) => {
                              setFormPhotoUrl(e.target.value);
                              setFormThumbnailUrl(e.target.value);
                            }}
                            placeholder="https://photos.getcampusmate.app/..."
                          />
                        </label>
                        <div className="form-grid">
                          <label>
                            เจ้าของภาพ / เครดิต (Credit)
                            <input
                              value={formCredit}
                              disabled={busy || saving}
                              onChange={(e) => setFormCredit(e.target.value)}
                            />
                          </label>
                          <label>
                            ประเภทลิขสิทธิ์ (License)
                            <select
                              value={formLicense}
                              disabled={busy || saving}
                              onChange={(e) => setFormLicense(e.target.value)}
                            >
                              {LICENSES.map((l) => (
                                <option key={l.value} value={l.value}>
                                  {l.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Modal Actions */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  marginTop: 22,
                  borderTop: '1px solid #e2e8f0',
                  paddingTop: 16,
                }}
              >
                <div>
                  {modalMode === 'edit' && (
                    <button
                      type="button"
                      className="danger"
                      disabled={busy || saving}
                      onClick={() => setDeletingSpot({ id: currentSpotId, name: formName })}
                    >
                      <Trash2 size={14} /> ลบสถานที่นี้
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    type="button"
                    disabled={busy || saving}
                    onClick={() => setIsModalOpen(false)}
                  >
                    ยกเลิก
                  </button>
                  <button type="submit" disabled={busy || saving || uploadingToR2} className="primary">
                    <Check size={14} />
                    {uploadingToR2
                      ? 'กำลังอัปโหลดรูปขึ้น R2...'
                      : saving
                        ? 'กำลังบันทึกข้อมูล...'
                        : modalMode === 'create'
                          ? 'สร้างสถานที่ใหม่'
                          : 'บันทึกการแก้ไข'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingSpot && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.7)',
            zIndex: 1100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div
            className="panel"
            style={{
              maxWidth: 480,
              width: '100%',
              padding: 24,
              boxShadow: '0 25px 60px rgba(0,0,0,0.3)',
              borderRadius: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, color: '#ef4444', marginBottom: 14 }}>
              <AlertTriangle size={32} />
              <div>
                <h3 style={{ margin: 0, fontSize: 17 }}>ยืนยันการลบสถานที่</h3>
                <span className="small muted">การดำเนินการนี้ไม่สามารถยกเลิกได้</span>
              </div>
            </div>

            <p style={{ fontSize: 13, marginBottom: 16 }}>
              คุณแน่ใจหรือไม่ว่าต้องการลบสถานที่ <strong>"{deletingSpot.name}"</strong> (ID: <code>{deletingSpot.id}</code>)?
              สถานที่นี้จะถูกนำออกจากแผนที่และระบบนัดพบทั้งหมด
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" disabled={deleting} onClick={() => setDeletingSpot(null)}>
                ยกเลิก
              </button>
              <button
                type="button"
                className="danger"
                disabled={deleting}
                onClick={handleConfirmDelete}
              >
                {deleting ? 'กำลังลบสถานที่...' : 'ยืนยันลบสถานที่'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Image Preview Modal */}
      {previewImage && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          className="report-image-dialog"
          aria-label="รูปภาพสถานที่"
          onClick={() => setPreviewImage(null)}
        >
          <div className="report-image-dialog-content" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              autoFocus
              className="report-image-close-btn"
              onClick={() => setPreviewImage(null)}
              aria-label="ปิดรูปภาพ"
            >
              <X size={18} /> ปิดรูปภาพ
            </button>
            <img src={previewImage} alt="ดูรูปภาพขนาดเต็ม" />
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
