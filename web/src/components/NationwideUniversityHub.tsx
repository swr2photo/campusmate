import React, { useState, useEffect, useMemo } from 'react';
import {
  Globe,
  Search,
  Sparkles,
  Radar,
  Plus,
  ExternalLink,
  CheckCircle2,
  Building2,
  TrendingUp,
  Mail,
  Users,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { EChart } from './EChart';
import {
  THAI_REGIONS,
  ThaiRegion,
  UniversityCampusNode,
  LiveDiscoveredUniversity,
  CampusAreaIntelligenceReport,
  HipolabsUniversityRecord,
  getAllUniversityCampuses,
  resolveSpotCampus,
  fetchHipolabsThaiUniversities,
  searchThaiUniversitiesFromAPI,
  registerCustomUniversityCampus,
  analyzeCampusAreaFromSearchAndMap,
  UniversityStudentIdRule,
  getStudentIdRulesMap,
  saveStudentIdRule,
  deleteStudentIdRule,
  resetStudentIdRulesToDefault,
  decodeStudentIdForAdmin,
  getStudentIdPrimaryPositions,
} from '../lib/thai-universities-api';

interface NationwideUniversityHubProps {
  selectedCampus: UniversityCampusNode;
  campusFilterMode: 'selected' | 'all';
  spots: Record<string, any>[];
  discoveredPlaces: { category: string }[];
  onSelectCampus: (campus: UniversityCampusNode) => void;
  onChangeCampusFilterMode: (mode: 'selected' | 'all') => void;
  onTriggerKeywordMapSearch: (keyword: string) => void;
  onTriggerScanCampusPOIs: (category: 'all' | 'cafe' | 'study' | 'sports' | 'chill') => void;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export function NationwideUniversityHub({
  selectedCampus,
  campusFilterMode,
  spots,
  discoveredPlaces,
  onSelectCampus,
  onChangeCampusFilterMode,
  onTriggerKeywordMapSearch,
  onTriggerScanCampusPOIs,
  onNotice,
  onError,
}: NationwideUniversityHubProps) {
  const [campuses, setCampuses] = useState<UniversityCampusNode[]>(() => getAllUniversityCampuses());
  const [regionFilter, setRegionFilter] = useState<'all' | ThaiRegion>('all');
  const [campusSearchText, setCampusSearchText] = useState('');

  // Live API states
  const [hipoRegistry, setHipoRegistry] = useState<HipolabsUniversityRecord[]>([]);
  const [apiUniQuery, setApiUniQuery] = useState('');
  const [apiUniSearching, setApiUniSearching] = useState(false);
  const [apiUniResults, setApiUniResults] = useState<LiveDiscoveredUniversity[]>([]);
  const [showApiDirectoryModal, setShowApiDirectoryModal] = useState(false);

  // Intelligence report state
  const [report, setReport] = useState<CampusAreaIntelligenceReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [showAnalyticsPanel, setShowAnalyticsPanel] = useState(true);
  const [showStudentIdDecoder, setShowStudentIdDecoder] = useState(true);
  const [studentIdRulesMap, setStudentIdRulesMap] = useState<Record<string, UniversityStudentIdRule>>(
    () => getStudentIdRulesMap(),
  );
  const [decoderUniKey, setDecoderUniKey] = useState<string>(selectedCampus?.universityId || 'psu');
  const [decoderTestInput, setDecoderTestInput] = useState<string>('6710210317@psu.ac.th');
  const [ruleTabSearchText, setRuleTabSearchText] = useState<string>('');

  // Faculty code & rule editor states
  const [editFacultyCode, setEditFacultyCode] = useState<string>('');
  const [editFacultyName, setEditFacultyName] = useState<string>('');
  const [editFacultyCampus, setEditFacultyCampus] = useState<string>('');
  const [showBulkFacultyForm, setShowBulkFacultyForm] = useState<boolean>(false);
  const [bulkFacultyDraft, setBulkFacultyDraft] = useState<string>('');
  const [showRuleSettingsForm, setShowRuleSettingsForm] = useState<boolean>(false);
  const [ruleNameDraft, setRuleNameDraft] = useState<string>('');
  const [ruleDomainsDraft, setRuleDomainsDraft] = useState<string>('');
  const [ruleFormatDraft, setRuleFormatDraft] = useState<string>('');
  const [ruleStartDigitDraft, setRuleStartDigitDraft] = useState<number>(4);
  const [ruleEndDigitDraft, setRuleEndDigitDraft] = useState<number>(5);
  const [ruleDefaultCampusDraft, setRuleDefaultCampusDraft] = useState<string>('');
  const [ruleExampleEmailDraft, setRuleExampleEmailDraft] = useState<string>('');
  const [ruleCampusSliceStartDraft, setRuleCampusSliceStartDraft] = useState<string>('');
  const [ruleCampusSliceEndDraft, setRuleCampusSliceEndDraft] = useState<string>('');
  const [ruleCampusByCodeDraft, setRuleCampusByCodeDraft] = useState<string>('');

  // New University Rule modal state
  const [showNewUniRuleForm, setShowNewUniRuleForm] = useState<boolean>(false);
  const [newUniIdDraft, setNewUniIdDraft] = useState<string>('');
  const [newUniNameDraft, setNewUniNameDraft] = useState<string>('');
  const [newUniDomainsDraft, setNewUniDomainsDraft] = useState<string>('');
  const [newUniExampleDraft, setNewUniExampleDraft] = useState<string>('');
  const [newUniDefaultCampusDraft, setNewUniDefaultCampusDraft] = useState<string>('');
  const [newUniStartDigitDraft, setNewUniStartDigitDraft] = useState<number>(3);
  const [newUniEndDigitDraft, setNewUniEndDigitDraft] = useState<number>(4);

  // Sync selectedCampus with decoderUniKey automatically when user clicks a campus in the top hub
  useEffect(() => {
    const uniId = selectedCampus?.universityId;
    if (!uniId) return;
    const latestMap = getStudentIdRulesMap();
    setStudentIdRulesMap(latestMap);
    const matchedRule = latestMap[uniId];
    if (matchedRule) {
      setDecoderUniKey(uniId);
      setDecoderTestInput(matchedRule.exampleEmail);
      setEditFacultyCode('');
      setEditFacultyName('');
      setEditFacultyCampus('');
    }
  }, [selectedCampus?.universityId]);

  const activeRule = useMemo(
    () => studentIdRulesMap[decoderUniKey] || studentIdRulesMap.psu || Object.values(studentIdRulesMap)[0],
    [studentIdRulesMap, decoderUniKey],
  );

  const filteredUniversityRules = useMemo(() => {
    const q = ruleTabSearchText.trim().toLowerCase();
    const allRules = Object.values(studentIdRulesMap);
    if (!q) return allRules;
    return allRules.filter(
      (r) =>
        r.universityId.toLowerCase().includes(q) ||
        r.universityName.toLowerCase().includes(q) ||
        (r.defaultCampus || '').toLowerCase().includes(q) ||
        r.domains.some((d) => d.toLowerCase().includes(q)),
    );
  }, [studentIdRulesMap, ruleTabSearchText]);

  useEffect(() => {
    if (!activeRule) return;
    setRuleNameDraft(activeRule.universityName);
    setRuleDomainsDraft(activeRule.domains.join(', '));
    setRuleFormatDraft(activeRule.formatPattern);
    setRuleStartDigitDraft((activeRule.facultySlice?.[0] ?? 2) + 1);
    setRuleEndDigitDraft(activeRule.facultySlice?.[1] ?? 4);
    setRuleDefaultCampusDraft(activeRule.defaultCampus || '');
    setRuleExampleEmailDraft(activeRule.exampleEmail || '');
    setRuleCampusSliceStartDraft(
      activeRule.campusSlice ? String(activeRule.campusSlice[0] + 1) : '',
    );
    setRuleCampusSliceEndDraft(
      activeRule.campusSlice ? String(activeRule.campusSlice[1]) : '',
    );
    setRuleCampusByCodeDraft(
      activeRule.campusByCode
        ? Object.entries(activeRule.campusByCode)
            .map(([k, v]) => `${k}=${v}`)
            .join(', ')
        : '',
    );
  }, [activeRule]);

  const decodedStudentResult = useMemo(
    () => decodeStudentIdForAdmin(decoderTestInput, decoderUniKey, studentIdRulesMap),
    [decoderTestInput, decoderUniKey, studentIdRulesMap],
  );

  function handleSaveFacultyCodeItem() {
    const code = editFacultyCode.trim();
    const name = editFacultyName.trim();
    const campus = editFacultyCampus.trim();
    if (!code || !name) {
      onError('กรุณากรอกรหัสคณะ (เช่น 01 หรือ 21) และชื่อคณะ');
      return;
    }
    const nextCampusByFaculty = { ...(activeRule.campusByFacultyCode || {}) };
    if (campus) {
      nextCampusByFaculty[code] = campus;
    } else {
      delete nextCampusByFaculty[code];
    }
    const nextRule: UniversityStudentIdRule = {
      ...activeRule,
      facultyByCode: {
        ...activeRule.facultyByCode,
        [code]: name,
      },
      campusByFacultyCode:
        Object.keys(nextCampusByFaculty).length > 0 ? nextCampusByFaculty : undefined,
    };
    const nextMap = saveStudentIdRule(nextRule);
    setStudentIdRulesMap(nextMap);
    setEditFacultyCode('');
    setEditFacultyName('');
    setEditFacultyCampus('');
    onNotice(
      `บันทึกรหัสคณะ ${code} → "${name}"${campus ? ` (${campus})` : ''} ของ ${activeRule.universityName} เรียบร้อยแล้ว`,
    );
  }

  function handleSaveBulkFacultyCodes() {
    const lines = bulkFacultyDraft
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      onError('กรุณาวางรายการรหัสคณะ เช่น 01=คณะวิศวกรรมศาสตร์ หรือ 01,คณะวิศวกรรมศาสตร์,วิทยาเขตหาดใหญ่');
      return;
    }
    const nextFaculties = { ...activeRule.facultyByCode };
    const nextCampusByFaculty = { ...(activeRule.campusByFacultyCode || {}) };
    let count = 0;
    for (const line of lines) {
      const parts = line.includes('=')
        ? line.split('=').map((s) => s.trim())
        : line.split(',').map((s) => s.trim());
      const code = parts[0];
      const facName = parts[1];
      const campusName = parts[2];
      if (code && facName) {
        nextFaculties[code] = facName;
        if (campusName) {
          nextCampusByFaculty[code] = campusName;
        }
        count += 1;
      }
    }
    if (count === 0) {
      onError('ไม่พบรูปแบบรหัสคณะที่ถูกต้อง กรุณาใช้รูปแบบ รหัส=ชื่อคณะ เช่น 01=คณะวิศวกรรมศาสตร์');
      return;
    }
    const nextRule: UniversityStudentIdRule = {
      ...activeRule,
      facultyByCode: nextFaculties,
      campusByFacultyCode:
        Object.keys(nextCampusByFaculty).length > 0 ? nextCampusByFaculty : undefined,
    };
    const nextMap = saveStudentIdRule(nextRule);
    setStudentIdRulesMap(nextMap);
    setBulkFacultyDraft('');
    setShowBulkFacultyForm(false);
    onNotice(`นำเข้ารหัสคณะสำเร็จ ${count} รายการใน ${activeRule.universityName}`);
  }

  function handleDeleteFacultyCodeItem(code: string) {
    const facName = activeRule.facultyByCode[code];
    if (!window.confirm(`ยืนยันการลบรหัสคณะ ${code} (${facName}) ออกจาก ${activeRule.universityName}?`)) {
      return;
    }
    const nextFaculties = { ...activeRule.facultyByCode };
    delete nextFaculties[code];
    const nextCampusByFaculty = { ...(activeRule.campusByFacultyCode || {}) };
    delete nextCampusByFaculty[code];
    const nextRule: UniversityStudentIdRule = {
      ...activeRule,
      facultyByCode: nextFaculties,
      campusByFacultyCode:
        Object.keys(nextCampusByFaculty).length > 0 ? nextCampusByFaculty : undefined,
    };
    const nextMap = saveStudentIdRule(nextRule);
    setStudentIdRulesMap(nextMap);
    onNotice(`ลบรหัสคณะ ${code} ออกจาก ${activeRule.universityName} แล้ว`);
  }

  function handleSaveRuleStructure() {
    const startIdx = Math.max(0, Number(ruleStartDigitDraft) - 1);
    const endIdx = Math.max(startIdx + 1, Number(ruleEndDigitDraft));
    const domains = ruleDomainsDraft
      .split(',')
      .map((d) => d.trim().replace(/^@/, '').toLowerCase())
      .filter(Boolean);
    if (!ruleNameDraft.trim() || domains.length === 0) {
      onError('กรุณาระบุชื่อมหาวิทยาลัยและโดเมนอีเมลอย่างน้อย 1 โดเมน');
      return;
    }

    let campusSlice: [number, number] | null = null;
    if (ruleCampusSliceStartDraft.trim() && ruleCampusSliceEndDraft.trim()) {
      const cStart = Math.max(0, Number(ruleCampusSliceStartDraft) - 1);
      const cEnd = Math.max(cStart + 1, Number(ruleCampusSliceEndDraft));
      campusSlice = [cStart, cEnd];
    }

    let campusByCode: Record<string, string> | undefined = undefined;
    if (ruleCampusByCodeDraft.trim()) {
      const parsed: Record<string, string> = {};
      for (const pair of ruleCampusByCodeDraft.split(',')) {
        const [k, v] = pair.split('=').map((s) => s.trim());
        if (k && v) parsed[k] = v;
      }
      if (Object.keys(parsed).length > 0) campusByCode = parsed;
    }

    const nextRule: UniversityStudentIdRule = {
      ...activeRule,
      universityName: ruleNameDraft.trim(),
      domains,
      formatPattern: ruleFormatDraft.trim() || activeRule.formatPattern,
      exampleEmail: ruleExampleEmailDraft.trim() || activeRule.exampleEmail,
      facultySlice: [startIdx, endIdx],
      campusSlice,
      campusByCode,
      defaultCampus: ruleDefaultCampusDraft.trim() || activeRule.defaultCampus,
    };
    const nextMap = saveStudentIdRule(nextRule);
    setStudentIdRulesMap(nextMap);
    setShowRuleSettingsForm(false);
    onNotice(`บันทึกโครงสร้างรหัสนักศึกษาของ ${nextRule.universityName} เรียบร้อยแล้ว`);
  }

  function handleCreateNewUniRule() {
    const id = newUniIdDraft.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    const name = newUniNameDraft.trim();
    const domains = newUniDomainsDraft
      .split(',')
      .map((d) => d.trim().replace(/^@/, '').toLowerCase())
      .filter(Boolean);
    if (!id || !name || domains.length === 0) {
      onError('กรุณากรอกรหัสย่อ (เช่น buu, swu), ชื่อมหาวิทยาลัย และโดเมนอีเมล');
      return;
    }
    const startIdx = Math.max(0, Number(newUniStartDigitDraft || 3) - 1);
    const endIdx = Math.max(startIdx + 1, Number(newUniEndDigitDraft || 4));
    const existing = studentIdRulesMap[id];
    const newRule: UniversityStudentIdRule = {
      universityId: id,
      universityName: name,
      domains,
      formatPattern: `YY FF XXXXXX (หลักที่ ${startIdx + 1}–${endIdx} = รหัสคณะ)`,
      exampleEmail: newUniExampleDraft.trim() || `6701012345@${domains[0]}`,
      campusSlice: existing?.campusSlice ?? null,
      campusByCode: existing?.campusByCode,
      facultySlice: [startIdx, endIdx],
      defaultCampus: newUniDefaultCampusDraft.trim() || existing?.defaultCampus || name,
      facultyByCode: existing?.facultyByCode && Object.keys(existing.facultyByCode).length > 0
        ? existing.facultyByCode
        : {
            '01': 'คณะวิศวกรรมศาสตร์',
            '02': 'คณะวิทยาศาสตร์และเทคโนโลยี',
            '03': 'คณะบริหารธุรกิจและวิทยาการจัดการ',
            '04': 'คณะมนุษยศาสตร์และสังคมศาสตร์',
            '05': 'คณะครุศาสตร์ / ศึกษาศาสตร์',
          },
    };
    const nextMap = saveStudentIdRule(newRule);
    setStudentIdRulesMap(nextMap);
    setDecoderUniKey(id);
    setDecoderTestInput(newRule.exampleEmail);
    setShowNewUniRuleForm(false);
    setNewUniIdDraft('');
    setNewUniNameDraft('');
    setNewUniDomainsDraft('');
    setNewUniExampleDraft('');
    setNewUniDefaultCampusDraft('');
    onNotice(`เพิ่ม/อัปเดตการตั้งค่ารหัสนักศึกษาสำหรับ ${name} เรียบร้อยแล้ว`);
  }

  function handleResetSingleUniRule() {
    if (!activeRule) return;
    if (!window.confirm(`ยืนยันการรีเซ็ตหรือลบการตั้งค่าที่ปรับแต่งของ "${activeRule.universityName}"?`)) {
      return;
    }
    const nextMap = deleteStudentIdRule(activeRule.universityId);
    setStudentIdRulesMap(nextMap);
    const fallbackKey = nextMap[activeRule.universityId] ? activeRule.universityId : 'psu';
    setDecoderUniKey(fallbackKey);
    setDecoderTestInput(nextMap[fallbackKey]?.exampleEmail || '6710210317@psu.ac.th');
    onNotice(`รีเซ็ตการตั้งค่าของ ${activeRule.universityName} เรียบร้อยแล้ว`);
  }

  function handleResetRules() {
    if (!window.confirm('รีเซ็ตตารางรหัสนักศึกษาและคณะของทุกมหาวิทยาลัยกลับเป็นค่าเริ่มต้นหรือไม่?')) {
      return;
    }
    const nextMap = resetStudentIdRulesToDefault();
    setStudentIdRulesMap(nextMap);
    onNotice('รีเซ็ตตารางจับคู่รหัสนักศึกษากับคณะกลับเป็นค่าเริ่มต้นแล้ว');
  }

  useEffect(() => {
    void fetchHipolabsThaiUniversities().then((list) => {
      setHipoRegistry(list);
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    setReportLoading(true);
    void analyzeCampusAreaFromSearchAndMap(selectedCampus, spots, discoveredPlaces)
      .then((res) => {
        if (!cancelled) setReport(res);
      })
      .finally(() => {
        if (!cancelled) setReportLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedCampus, spots, discoveredPlaces]);

  // Count spots per campus
  const spotCountByCampus = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of spots) {
      const c = resolveSpotCampus(s);
      map[c.campusId] = (map[c.campusId] || 0) + 1;
    }
    return map;
  }, [spots]);

  const filteredCampuses = useMemo(() => {
    const q = campusSearchText.trim().toLowerCase();
    return campuses.filter((c) => {
      const matchesRegion = regionFilter === 'all' || c.region === regionFilter;
      const matchesQuery =
        !q ||
        c.campusNameTh.toLowerCase().includes(q) ||
        c.nameTh.toLowerCase().includes(q) ||
        c.nameEn.toLowerCase().includes(q) ||
        c.shortCode.toLowerCase().includes(q) ||
        c.province.toLowerCase().includes(q) ||
        c.emailDomains.some((d) => d.toLowerCase().includes(q));
      return matchesRegion && matchesQuery;
    });
  }, [campuses, regionFilter, campusSearchText]);

  async function handleSearchUniversityAPI(e?: React.FormEvent) {
    e?.preventDefault();
    const q = apiUniQuery.trim();
    if (!q) {
      onError('กรุณาพิมพ์ชื่อมหาวิทยาลัยที่ต้องการค้นหาจาก API เช่น ม.ศิลปากร, ม.ทักษิณ, ม.แม่โจ้, มทร...');
      return;
    }
    setApiUniSearching(true);
    try {
      const found = await searchThaiUniversitiesFromAPI(q);
      setApiUniResults(found);
      if (found.length === 0) {
        onError(`ไม่พบข้อมูลมหาวิทยาลัยสำหรับ "${q}" จาก API ลองระบุชื่อจังหวัดหรือชื่อเต็ม`);
      } else {
        onNotice(`ดึงข้อมูลมหาวิทยาลัยจาก API สำเร็จ ${found.length} แห่ง`);
      }
    } catch (err: any) {
      onError(err?.message || 'เชื่อมต่อ API มหาวิทยาลัยไม่สำเร็จ');
    } finally {
      setApiUniSearching(false);
    }
  }

  function handleActivateDiscoveredUniversity(uni: LiveDiscoveredUniversity) {
    const added = registerCustomUniversityCampus(uni);
    const updatedList = getAllUniversityCampuses();
    setCampuses(updatedList);
    const updatedRules = getStudentIdRulesMap();
    setStudentIdRulesMap(updatedRules);
    setDecoderUniKey(added.universityId);
    if (updatedRules[added.universityId]) {
      setDecoderTestInput(updatedRules[added.universityId].exampleEmail);
    }
    onSelectCampus(added);
    setApiUniResults([]);
    setApiUniQuery('');
    onNotice(`เปิดใช้งานพื้นที่ "${added.campusNameTh}" เรียบร้อยแล้ว! แผนที่และตารางรหัสนักศึกษาพร้อมใช้งานสำหรับแคมปัสนี้แล้ว`);
  }

  // ECharts Option 1: 6-Dimension Campus Lifestyle & Search Demand Radar (Bright Light Theme)
  const radarOption = useMemo(() => {
    const s = report?.scores || selectedCampus.baselineScores;
    return {
      backgroundColor: 'transparent',
      tooltip: { trigger: 'item' },
      legend: {
        bottom: 0,
        textStyle: { color: '#334155', fontSize: 11, fontWeight: 600 },
        data: [selectedCampus.campusNameTh, 'ค่าเฉลี่ยมหาวิทยาลัยทั่วไทย'],
      },
      radar: {
        radius: '62%',
        center: ['50%', '46%'],
        indicator: [
          { name: '📚 อ่านหนังสือ 24 ชม.', max: 100 },
          { name: '☕ คาเฟ่ & Co-working', max: 100 },
          { name: '🏟️ กีฬา & ฟิตเนส', max: 100 },
          { name: '🍜 ของกิน & ตลาดนัด', max: 100 },
          { name: '🌳 พื้นที่สีเขียว/ชิลล์', max: 100 },
          { name: '🚌 จุดนัดพบ/การเดินทาง', max: 100 },
        ],
        axisName: { color: '#0f172a', fontSize: 11, fontWeight: 700 },
        splitArea: {
          areaStyle: {
            color: ['rgba(240, 249, 255, 0.7)', 'rgba(224, 242, 254, 0.45)'],
          },
        },
        splitLine: { lineStyle: { color: '#bae6fd' } },
        axisLine: { lineStyle: { color: '#93c5fd' } },
      },
      series: [
        {
          type: 'radar',
          data: [
            {
              value: [
                s.studyDemand,
                s.cafeCulture,
                s.sportsActive,
                s.nightlifeDining,
                s.greenChill,
                s.transitAccess,
              ],
              name: selectedCampus.campusNameTh,
              areaStyle: { color: 'rgba(2, 132, 199, 0.22)' },
              lineStyle: { color: '#0284c7', width: 2.5 },
              itemStyle: { color: '#0284c7' },
            },
            {
              value: [88, 86, 85, 89, 88, 84],
              name: 'ค่าเฉลี่ยมหาวิทยาลัยทั่วไทย',
              areaStyle: { color: 'rgba(100, 116, 139, 0.1)' },
              lineStyle: { color: '#64748b', type: 'dashed', width: 1.5 },
              itemStyle: { color: '#64748b' },
            },
          ],
        },
      ],
    };
  }, [report, selectedCampus]);

  // ECharts Option 2: Search Keyword Demand Volume & Category Distribution (Bright Light Theme)
  const keywordBarOption = useMemo(() => {
    const kws = (report?.topSearchKeywords || []).slice(0, 6);
    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
      },
      grid: { left: 12, right: 24, top: 18, bottom: 12, containLabel: true },
      xAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: '#e2e8f0' } },
        axisLabel: { color: '#475569', fontSize: 10 },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: kws.map((k) => k.keyword),
        axisLabel: { color: '#0f172a', fontSize: 11, fontWeight: 600, width: 135, overflow: 'truncate' },
        axisLine: { lineStyle: { color: '#cbd5e1' } },
      },
      series: [
        {
          name: 'ดัชนีการค้นหา (Search Demand)',
          type: 'bar',
          barWidth: 14,
          data: kws.map((k) => ({
            value: k.count,
            itemStyle: {
              borderRadius: [0, 6, 6, 0],
              color:
                k.category === 'study'
                  ? '#0284c7'
                  : k.category === 'cafe'
                    ? '#d97706'
                    : k.category === 'sports'
                      ? '#059669'
                      : k.category === 'dining'
                        ? '#ea580c'
                        : '#7c3aed',
            },
          })),
        },
      ],
    };
  }, [report]);

  return (
    <section
      className="panel"
      style={{
        padding: 20,
        marginBottom: 18,
        background: 'linear-gradient(145deg, #ffffff 0%, #f8fafc 60%, #f0f9ff 100%)',
        border: '1px solid #bae6fd',
        boxShadow: '0 8px 24px rgba(15, 23, 42, 0.05)',
      }}
    >
      {/* Header Row */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: 14,
          marginBottom: 16,
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '3px 10px',
                borderRadius: 999,
                background: '#e0f2fe',
                border: '1px solid #7dd3fc',
                color: '#0369a1',
                fontSize: 11,
                fontWeight: 800,
              }}
            >
              <Globe size={12} /> NATIONWIDE THAI UNIVERSITIES & CAMPUS API
            </span>
            <span
              className="badge"
              style={{
                fontSize: 11,
                background: '#dcfce7',
                border: '1px solid #86efac',
                color: '#15803d',
                fontWeight: 700,
              }}
            >
              <CheckCircle2 size={11} style={{ marginRight: 4 }} />
              เชื่อมต่อ API มหาวิทยาลัยไทยแล้ว ({campuses.length} วิทยาเขตหลัก · {hipoRegistry.length || 78}+ โดเมน .ac.th)
            </span>
          </div>
          <h3 style={{ margin: 0, fontSize: 18, color: '#0f172a' }}>
            🎓 ระบบรองรับมหาวิทยาลัยและพื้นที่แคมปัสทั่วประเทศไทย (อิงข้อมูลการค้นหา & University Open Data API)
          </h3>
          <p className="muted small" style={{ margin: '4px 0 0', color: '#475569' }}>
            เลือกมหาวิทยาลัย/วิทยาเขตด้านล่างเพื่อย้ายแผนที่สด สภาพอากาศ และดึงสถานที่สำคัญรอบมอนั้นเข้าแอปอัตโนมัติ หรือเชื่อมต่อค้นหามหาวิทยาลัยใหม่จาก API ได้ทั่วประเทศ
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => setShowApiDirectoryModal((v) => !v)}
            style={{
              background: '#f3e8ff',
              borderColor: '#d8b4fe',
              color: '#6b21a8',
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            <Building2 size={14} /> ฐานข้อมูลโดเมน .ac.th ({hipoRegistry.length || 78} มหาวิทยาลัย)
          </button>
          <button
            type="button"
            onClick={() => setShowAnalyticsPanel((v) => !v)}
            style={{ fontSize: 12, background: '#ffffff' }}
          >
            <TrendingUp size={14} /> {showAnalyticsPanel ? 'ซ่อนกราฟวิเคราะห์พื้นที่มอ' : 'แสดงกราฟวิเคราะห์พื้นที่มอ'}
            {showAnalyticsPanel ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        </div>
      </div>

      {/* Live University API Search Bar (Add any university in Thailand) */}
      <form
        onSubmit={handleSearchUniversityAPI}
        style={{
          display: 'flex',
          gap: 8,
          flexWrap: 'wrap',
          padding: 12,
          borderRadius: 12,
          background: '#f0f9ff',
          border: '1px solid #bae6fd',
          marginBottom: 14,
          alignItems: 'center',
        }}
      >
        <div style={{ fontSize: 12, fontWeight: 700, color: '#0369a1', whiteSpace: 'nowrap' }}>
          🔌 ค้นหา & เชื่อมต่อมหาวิทยาลัยจาก API:
        </div>
        <div className="input-icon" style={{ flex: '1 1 280px' }}>
          <Search size={15} />
          <input
            style={{ background: '#ffffff' }}
            placeholder="พิมพ์ชื่อมหาวิทยาลัยทั่วไทยเพื่อดึงพิกัดและโดเมนจาก API เช่น ม.แม่โจ้, ม.ทักษิณ, มทร.ธัญบุรี, ม.รามคำแหง..."
            value={apiUniQuery}
            onChange={(e) => setApiUniQuery(e.target.value)}
          />
        </div>
        <button type="submit" className="primary" disabled={apiUniSearching} style={{ fontSize: 12 }}>
          <Search size={14} /> {apiUniSearching ? 'กำลังดึงจาก API...' : 'ค้นหาจาก University API'}
        </button>
      </form>

      {/* API Discovered Universities Results */}
      {apiUniResults.length > 0 && (
        <div
          style={{
            marginBottom: 16,
            padding: 12,
            borderRadius: 12,
            background: '#eff6ff',
            border: '1px solid #93c5fd',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <strong style={{ fontSize: 13, color: '#1d4ed8' }}>
              🌐 ผลลัพธ์จาก University API (OpenStreetMap Nominatim + Hipolabs .ac.th Registry)
            </strong>
            <button type="button" style={{ fontSize: 11, padding: '2px 8px' }} onClick={() => setApiUniResults([])}>
              ปิด
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 10 }}>
            {apiUniResults.map((u) => (
              <div
                key={u.id}
                style={{
                  padding: 12,
                  borderRadius: 10,
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                    <strong style={{ fontSize: 13, color: '#0f172a' }}>{u.nameTh}</strong>
                    <span className="badge" style={{ fontSize: 10 }}>
                      {u.province}
                    </span>
                  </div>
                  <div className="muted small" style={{ fontSize: 11, marginTop: 2 }}>
                    {u.nameEn}
                  </div>
                  <div style={{ fontSize: 11, color: '#0284c7', fontWeight: 600, marginTop: 4 }}>
                    📍 {u.latitude.toFixed(4)}, {u.longitude.toFixed(4)} · โดเมน: @{u.emailDomains.join(', @')}
                  </div>
                </div>
                <button
                  type="button"
                  className="primary"
                  style={{ fontSize: 11, padding: '6px 10px', width: '100%', justifyContent: 'center' }}
                  onClick={() => handleActivateDiscoveredUniversity(u)}
                >
                  <Plus size={13} /> เชื่อมต่อและเปิดพื้นที่มอนี้ในแอป
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Hipolabs Official .ac.th Domains Directory Drawer */}
      {showApiDirectoryModal && (
        <div
          style={{
            marginBottom: 16,
            padding: 14,
            borderRadius: 12,
            background: '#faf5ff',
            border: '1px solid #d8b4fe',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <div>
              <strong style={{ fontSize: 13, color: '#6b21a8' }}>
                🏛️ ทะเบียนโดเมนอีเมลมหาวิทยาลัยไทยจาก Hipolabs University Domains API ({hipoRegistry.length} สถาบัน)
              </strong>
              <p className="muted small" style={{ margin: '2px 0 0', fontSize: 11 }}>
                นักศึกษาที่มีอีเมล @*.ac.th หรือโดเมนในทะเบียนนี้สามารถสมัครและยืนยันตัวตนเข้าใช้งาน CampusMate ได้ทั่วประเทศ
              </p>
            </div>
            <button type="button" style={{ fontSize: 11, padding: '4px 10px' }} onClick={() => setShowApiDirectoryModal(false)}>
              ซ่อนรายการ
            </button>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
              gap: 8,
              maxHeight: 210,
              overflowY: 'auto',
              paddingRight: 4,
            }}
          >
            {hipoRegistry.map((item, idx) => (
              <div
                key={`${item.name}-${idx}`}
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  fontSize: 11,
                }}
              >
                <div style={{ fontWeight: 700, color: '#0f172a' }}>{item.name}</div>
                <div style={{ color: '#0284c7', fontWeight: 600, marginTop: 2 }}>
                  ✉️ {item.domains.map((d) => `@${d}`).join(', ')}
                </div>
                {item.web_pages?.[0] && (
                  <a
                    href={item.web_pages[0]}
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: '#64748b', fontSize: 10, display: 'inline-flex', alignItems: 'center', gap: 3, marginTop: 2 }}
                  >
                    {item.web_pages[0]} <ExternalLink size={9} />
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Region Filter Tabs + Filter Search */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {THAI_REGIONS.map((reg) => (
            <button
              key={reg.id}
              type="button"
              className={regionFilter === reg.id ? 'primary' : ''}
              style={{ padding: '5px 11px', fontSize: 12 }}
              onClick={() => setRegionFilter(reg.id)}
            >
              {reg.emoji} {reg.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input
            style={{ fontSize: 12, padding: '5px 10px', width: 210, background: '#ffffff' }}
            placeholder="กรองชื่อมอ / จังหวัด / โดเมน..."
            value={campusSearchText}
            onChange={(e) => setCampusSearchText(e.target.value)}
          />
          <select
            value={campusFilterMode}
            onChange={(e) => onChangeCampusFilterMode(e.target.value as 'selected' | 'all')}
            style={{ fontSize: 12, padding: '5px 10px', background: '#ffffff' }}
          >
            <option value="selected">แสดงเฉพาะสถานที่ใน {selectedCampus.campusNameTh}</option>
            <option value="all">แสดงสถานที่ทุกมหาวิทยาลัยรวมกัน ({spots.length} จุด)</option>
          </select>
        </div>
      </div>

      {/* Horizontal / Grid Selector of University Campuses (Bright Light Cards) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(225px, 1fr))',
          gap: 10,
          maxHeight: 235,
          overflowY: 'auto',
          paddingRight: 4,
          marginBottom: showAnalyticsPanel ? 18 : 4,
        }}
      >
        {filteredCampuses.map((c) => {
          const isSelected = c.campusId === selectedCampus.campusId;
          const spotCount = spotCountByCampus[c.campusId] || 0;
          return (
            <button
              key={c.campusId}
              type="button"
              onClick={() => onSelectCampus(c)}
              style={{
                textAlign: 'left',
                padding: '10px 12px',
                borderRadius: 12,
                background: isSelected
                  ? 'linear-gradient(135deg, #e0f2fe 0%, #dbeafe 100%)'
                  : '#ffffff',
                border: isSelected ? '2px solid #0284c7' : '1px solid #cbd5e1',
                boxShadow: isSelected
                  ? '0 4px 12px rgba(2, 132, 199, 0.14)'
                  : '0 1px 3px rgba(15, 23, 42, 0.04)',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 6,
                transition: 'all 0.15s ease',
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 800,
                      padding: '2px 7px',
                      borderRadius: 6,
                      background: c.color,
                      color: '#fff',
                    }}
                  >
                    {c.shortCode}
                  </span>
                  <span style={{ fontSize: 10, color: '#475569', fontWeight: 600 }}>
                    📍 จ.{c.province}
                  </span>
                </div>
                <div style={{ fontWeight: 800, fontSize: 13, color: '#0f172a', marginTop: 5 }}>
                  {c.campusNameTh}
                </div>
                <div style={{ fontSize: 10, color: '#64748b', marginTop: 1 }}>
                  {c.nameTh}
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: 10,
                  color: '#475569',
                  paddingTop: 5,
                  borderTop: '1px solid #e2e8f0',
                }}
              >
                <span>✉️ @{c.emailDomains[0]}</span>
                <span style={{ color: spotCount > 0 ? '#0284c7' : '#64748b', fontWeight: 700 }}>
                  {spotCount} สถานที่
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected University Search-Driven Intelligence & ECharts Panel (Bright Light Theme) */}
      {showAnalyticsPanel && (
        <div
          style={{
            padding: 16,
            borderRadius: 14,
            background: '#ffffff',
            border: '1px solid #bae6fd',
            boxShadow: '0 4px 14px rgba(15, 23, 42, 0.04)',
          }}
        >
          {/* Selected University Summary Banner */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12,
              marginBottom: 14,
              paddingBottom: 12,
              borderBottom: '1px solid #e2e8f0',
            }}
          >
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              {report?.wikipediaImage ? (
                <img
                  src={report.wikipediaImage}
                  alt={selectedCampus.campusNameTh}
                  style={{ width: 52, height: 52, borderRadius: 12, objectFit: 'cover', border: '1px solid #cbd5e1' }}
                />
              ) : (
                <div
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: 12,
                    background: selectedCampus.color,
                    color: '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 800,
                    fontSize: 15,
                  }}
                >
                  {selectedCampus.shortCode}
                </div>
              )}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <h4 style={{ margin: 0, fontSize: 16, color: '#0f172a' }}>
                    {selectedCampus.campusNameTh} ({selectedCampus.nameTh})
                  </h4>
                  <span className="badge" style={{ fontSize: 10 }}>
                    {selectedCampus.regionLabel} · จ.{selectedCampus.province}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 11, color: '#475569', marginTop: 4 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Mail size={12} color="#0284c7" /> อีเมลนักศึกษา: <strong style={{ color: '#0f172a' }}>@{selectedCampus.emailDomains.join(', @')}</strong>
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Users size={12} color="#059669" /> นักศึกษาประมาณ: <strong style={{ color: '#0f172a' }}>{selectedCampus.studentEstimate.toLocaleString()} คน</strong>
                  </span>
                  <span>
                    📍 พิกัดกลางมอ: {selectedCampus.latitude.toFixed(4)}, {selectedCampus.longitude.toFixed(4)} (รัศมี {(selectedCampus.radiusMeters / 1000).toFixed(1)} กม.)
                  </span>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="primary"
                onClick={() => onTriggerScanCampusPOIs('all')}
                style={{ fontSize: 12, fontWeight: 600 }}
              >
                <Radar size={14} /> สแกนดึงสถานที่รอบ {selectedCampus.campusNameTh} จากแผนที่
              </button>
              <a
                href={selectedCampus.website}
                target="_blank"
                rel="noreferrer"
                className="button"
                style={{
                  fontSize: 11,
                  padding: '6px 10px',
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  background: '#f8fafc',
                  color: '#334155',
                  fontWeight: 600,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                เว็บไซต์มหาวิทยาลัย <ExternalLink size={11} />
              </a>
            </div>
          </div>

          {report?.wikipediaSummary && (
            <p style={{ margin: '0 0 14px', fontSize: 12, lineHeight: 1.5, color: '#334155' }}>
              <strong style={{ color: '#0f172a' }}>📖 ข้อมูลจาก Wikipedia API:</strong> {report.wikipediaSummary}
            </p>
          )}

          {/* ECharts Row: 6-Dimension Campus Demand Radar + Search Keyword Demand Bar */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: 16,
              marginBottom: 14,
            }}
          >
            <div
              style={{
                padding: 12,
                borderRadius: 12,
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
                📊 วิเคราะห์ไลฟ์สไตล์และความต้องการรายพื้นที่ (6-Dimension Campus Radar)
              </div>
              <EChart option={radarOption} height={240} />
            </div>

            <div
              style={{
                padding: 12,
                borderRadius: 12,
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
                🔍 คำค้นหายอดฮิตของนักศึกษาในพื้นที่ {selectedCampus.campusNameTh} (คลิกปุ่มด้านล่างเพื่อค้นหาบน Map)
              </div>
              <EChart option={keywordBarOption} height={240} />
            </div>
          </div>

          {/* Clickable Search Keywords & AI Recommendations */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: 12, color: '#334155', fontWeight: 700 }}>
                🔥 คลิกคำค้นหายอดฮิตเพื่อดึงจุดนัดพบจากแผนที่ทันที:
              </span>
              {(report?.topSearchKeywords || []).map((kw) => (
                <button
                  key={kw.keyword}
                  type="button"
                  onClick={() => onTriggerKeywordMapSearch(kw.keyword)}
                  style={{
                    padding: '4px 10px',
                    fontSize: 11,
                    borderRadius: 999,
                    background: '#f0f9ff',
                    border: '1px solid #7dd3fc',
                    color: '#0369a1',
                    fontWeight: 600,
                  }}
                >
                  🔍 {kw.keyword} <span style={{ color: '#0284c7', fontWeight: 800 }}>({kw.count})</span>
                </button>
              ))}
            </div>

            {report?.recommendations && report.recommendations.length > 0 && (
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: 10,
                  background: '#fffbeb',
                  border: '1px solid #fde68a',
                  fontSize: 12,
                  color: '#92400e',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <div style={{ fontWeight: 700, color: '#b45309', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Sparkles size={14} /> ข้อเสนอแนะจากการวิเคราะห์ข้อมูลการค้นหาในพื้นที่ {selectedCampus.campusNameTh}:
                </div>
                {report.recommendations.map((rec, i) => (
                  <div key={i}>• {rec}</div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Multi-University Student ID -> Faculty & Campus Decoder & Editor (Bright Light Theme) */}
      <div
        style={{
          marginTop: 14,
          padding: 16,
          borderRadius: 14,
          background: '#f0fdf4',
          border: '1px solid #86efac',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: 14, color: '#166534', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span>🎓 จัดการรหัสนักศึกษาจับคู่คณะและวิทยาเขต (Student ID → Faculty & Campus Editor)</span>
              <span
                className="badge"
                style={{
                  fontSize: 11,
                  background: '#dcfce7',
                  border: '1px solid #4ade80',
                  color: '#166534',
                  fontWeight: 800,
                }}
              >
                รองรับครบ {Object.keys(studentIdRulesMap).length} มหาวิทยาลัยทั่วไทย
              </span>
            </div>
            <div style={{ fontSize: 12, color: '#15803d', marginTop: 2 }}>
              ทดสอบ เพิ่ม แก้ไข และลบรหัสคณะ/วิทยาเขต/ตำแหน่งหลักของรหัสนักศึกษาสำหรับทุกมหาวิทยาลัยในเว็บไซต์ได้ทันที (ซิงก์อัตโนมัติกับมหาวิทยาลัยที่เลือกด้านบน)
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              style={{ fontSize: 12, padding: '6px 12px', background: '#ffffff', borderColor: '#38bdf8', color: '#0284c7', fontWeight: 700 }}
              onClick={() => {
                setShowStudentIdDecoder(true);
                setShowNewUniRuleForm((v) => !v);
              }}
            >
              + เพิ่มมหาวิทยาลัยใหม่ในตารางรหัส
            </button>
            <button
              type="button"
              style={{ fontSize: 12, padding: '6px 12px', background: '#ffffff', borderColor: '#a7f3d0', color: '#047857', fontWeight: 700 }}
              onClick={() => {
                setShowStudentIdDecoder(true);
                setShowBulkFacultyForm((v) => !v);
              }}
            >
              📋 เพิ่มหลายรหัสคณะพร้อมกัน (Bulk)
            </button>
            <button
              type="button"
              style={{ fontSize: 12, padding: '6px 12px', background: '#ffffff' }}
              onClick={handleResetRules}
            >
              รีเซ็ตค่าเริ่มต้นทั้งหมด
            </button>
            <button
              type="button"
              style={{ fontSize: 12, padding: '6px 12px', background: '#ffffff' }}
              onClick={() => setShowStudentIdDecoder((v) => !v)}
            >
              {showStudentIdDecoder ? 'ย่อแผงจัดการรหัสคณะ' : '🔍 เปิดตารางรหัสคณะ & แก้ไข'}
            </button>
          </div>
        </div>

        {showStudentIdDecoder && (
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {/* Add New University Student ID Rule Modal/Form */}
            {showNewUniRuleForm && (
              <div
                style={{
                  padding: 12,
                  borderRadius: 10,
                  background: '#ffffff',
                  border: '1px solid #7dd3fc',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#0369a1' }}>
                    ➕ เพิ่มหรืออัปเดตมหาวิทยาลัยสำหรับถอดรหัสนักศึกษาจับคู่คณะและวิทยาเขต (เพิ่มได้ทุกมหาวิทยาลัยทั่วไทย)
                  </div>
                  <select
                    style={{ fontSize: 11, padding: '5px 10px', maxWidth: 340, background: '#f0f9ff', borderColor: '#7dd3fc' }}
                    defaultValue=""
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) return;
                      if (val.startsWith('campus:')) {
                        const cId = val.replace('campus:', '');
                        const c = campuses.find((item) => item.campusId === cId);
                        if (c) {
                          const domain = c.emailDomains[0] || 'ac.th';
                          setNewUniIdDraft(c.universityId);
                          setNewUniNameDraft(`${c.nameTh} (${c.shortCode})`);
                          setNewUniDomainsDraft(c.emailDomains.join(', '));
                          setNewUniDefaultCampusDraft(c.campusNameTh);
                          setNewUniExampleDraft(`670112345@${domain}`);
                        }
                      } else if (val.startsWith('hipo:')) {
                        const idx = Number(val.replace('hipo:', ''));
                        const h = hipoRegistry[idx];
                        if (h) {
                          const domain = h.domains[0] || 'ac.th';
                          const shortId = domain.replace(/\.ac\.th$/i, '').split('.').pop() || 'uni';
                          setNewUniIdDraft(shortId.toLowerCase());
                          setNewUniNameDraft(`${h.name} (${shortId.toUpperCase()})`);
                          setNewUniDomainsDraft(h.domains.join(', '));
                          setNewUniDefaultCampusDraft(h.name);
                          setNewUniExampleDraft(`670112345@${domain}`);
                        }
                      }
                    }}
                  >
                    <option value="">⚡ เลือกดึงข้อมูลด่วนจากรายชื่อมหาวิทยาลัย/โดเมน .ac.th หรือพิมพ์เองด้านล่าง...</option>
                    <optgroup label="วิทยาเขตในระบบ CampusMate">
                      {campuses.map((c) => (
                        <option key={c.campusId} value={`campus:${c.campusId}`}>
                          {c.nameTh} — {c.campusNameTh} (@{c.emailDomains[0]})
                        </option>
                      ))}
                    </optgroup>
                    {hipoRegistry.length > 0 && (
                      <optgroup label="ทะเบียนโดเมน .ac.th ทั่วประเทศ (Hipolabs API)">
                        {hipoRegistry.map((h, idx) => (
                          <option key={`${h.name}-${idx}`} value={`hipo:${idx}`}>
                            {h.name} (@{h.domains.join(', @')})
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 8 }}>
                  <input
                    placeholder="รหัสย่อภาษาอังกฤษ (เช่น buu, sut, nu, rmutl)"
                    value={newUniIdDraft}
                    onChange={(e) => setNewUniIdDraft(e.target.value)}
                    style={{ fontSize: 12, padding: '6px 10px' }}
                  />
                  <input
                    placeholder="ชื่อมหาวิทยาลัย (เช่น มหาวิทยาลัยบูรพา)"
                    value={newUniNameDraft}
                    onChange={(e) => setNewUniNameDraft(e.target.value)}
                    style={{ fontSize: 12, padding: '6px 10px' }}
                  />
                  <input
                    placeholder="โดเมนอีเมล (เช่น go.buu.ac.th, buu.ac.th)"
                    value={newUniDomainsDraft}
                    onChange={(e) => setNewUniDomainsDraft(e.target.value)}
                    style={{ fontSize: 12, padding: '6px 10px' }}
                  />
                  <input
                    placeholder="วิทยาเขตเริ่มต้น (เช่น วิทยาเขตบางแสน)"
                    value={newUniDefaultCampusDraft}
                    onChange={(e) => setNewUniDefaultCampusDraft(e.target.value)}
                    style={{ fontSize: 12, padding: '6px 10px' }}
                  />
                  <input
                    placeholder="ตัวอย่างอีเมล (เช่น 6701012345@go.buu.ac.th)"
                    value={newUniExampleDraft}
                    onChange={(e) => setNewUniExampleDraft(e.target.value)}
                    style={{ fontSize: 12, padding: '6px 10px' }}
                  />
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <span style={{ fontSize: 11, color: '#475569', whiteSpace: 'nowrap' }}>หลักรหัสคณะ:</span>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={newUniStartDigitDraft}
                      onChange={(e) => setNewUniStartDigitDraft(Number(e.target.value))}
                      style={{ width: 58, fontSize: 12, padding: '6px 8px' }}
                      title="รหัสคณะเริ่มที่หลักที่"
                    />
                    <span style={{ fontSize: 11 }}>ถึง</span>
                    <input
                      type="number"
                      min={2}
                      max={13}
                      value={newUniEndDigitDraft}
                      onChange={(e) => setNewUniEndDigitDraft(Number(e.target.value))}
                      style={{ width: 58, fontSize: 12, padding: '6px 8px' }}
                      title="รหัสคณะถึงหลักที่"
                    />
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="primary" style={{ fontSize: 12, padding: '6px 14px' }} onClick={handleCreateNewUniRule}>
                    💾 บันทึกมหาวิทยาลัยเข้าตารางรหัส
                  </button>
                  <button type="button" style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => setShowNewUniRuleForm(false)}>
                    ยกเลิก
                  </button>
                </div>
              </div>
            )}

            {/* Search & Filter University Tabs */}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
              <div className="input-icon" style={{ flex: '1 1 260px', maxWidth: 420 }}>
                <Search size={14} />
                <input
                  style={{ background: '#ffffff', fontSize: 12, padding: '6px 10px 6px 30px' }}
                  placeholder={`ค้นหามหาวิทยาลัยในตารางรหัส (${Object.keys(studentIdRulesMap).length} แห่ง เช่น ม.อ., จุฬา, มช., มข., มธ., มจธ., ม.บูรพา, ราชภัฏ, ราชมงคล)...`}
                  value={ruleTabSearchText}
                  onChange={(e) => setRuleTabSearchText(e.target.value)}
                />
              </div>
              <div style={{ fontSize: 11, color: '#15803d', fontWeight: 600 }}>
                แสดง {filteredUniversityRules.length} จาก {Object.keys(studentIdRulesMap).length} มหาวิทยาลัย · กำลังเลือก:{' '}
                <strong style={{ color: '#0369a1' }}>{activeRule?.universityName}</strong>
              </div>
            </div>

            {/* University Tabs (Scrollable / All 37+ Universities) */}
            <div
              style={{
                display: 'flex',
                gap: 6,
                flexWrap: 'wrap',
                alignItems: 'center',
                maxHeight: 135,
                overflowY: 'auto',
                padding: '6px 8px',
                borderRadius: 10,
                background: '#ffffff',
                border: '1px solid #bbf7d0',
              }}
            >
              {filteredUniversityRules.map((rule) => (
                <button
                  key={rule.universityId}
                  type="button"
                  className={decoderUniKey === rule.universityId ? 'primary' : ''}
                  style={{
                    fontSize: 11,
                    padding: '5px 10px',
                    background: decoderUniKey === rule.universityId ? undefined : '#f8fafc',
                  }}
                  onClick={() => {
                    setDecoderUniKey(rule.universityId);
                    setDecoderTestInput(rule.exampleEmail);
                    setEditFacultyCode('');
                    setEditFacultyName('');
                    setEditFacultyCampus('');
                  }}
                >
                  {rule.universityName} ({Object.keys(rule.facultyByCode).length} คณะ)
                </button>
              ))}
              {filteredUniversityRules.length === 0 && (
                <div style={{ fontSize: 12, color: '#64748b', padding: '4px 8px' }}>
                  ไม่พบมหาวิทยาลัยที่ค้นหา — กดปุ่ม <strong>"+ เพิ่มมหาวิทยาลัยใหม่ในตารางรหัส"</strong> ด้านบนเพื่อเพิ่มมอนั้นได้ทันที
                </div>
              )}
            </div>

            {/* Live Decoder + Rule Structure Editor */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
                gap: 12,
                padding: 12,
                borderRadius: 10,
                background: '#ffffff',
                border: '1px solid #bbf7d0',
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12, color: '#334155', fontWeight: 600 }}>ทดสอบกรอกรหัสนักศึกษา หรือ อีเมลนักศึกษา:</span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      style={{ fontSize: 11, padding: '3px 9px' }}
                      onClick={() => setShowRuleSettingsForm((v) => !v)}
                    >
                      ⚙️ {showRuleSettingsForm ? 'ซ่อนตั้งค่าตำแหน่งหลัก' : 'แก้ไขตำแหน่งหลัก/โดเมน/วิทยาเขต'}
                    </button>
                    <button
                      type="button"
                      style={{ fontSize: 11, padding: '3px 9px', color: '#dc2626' }}
                      onClick={handleResetSingleUniRule}
                      title="รีเซ็ตหรือลบการตั้งค่าเฉพาะมหาวิทยาลัยนี้"
                    >
                      🔄 รีเซ็ตมอนี้
                    </button>
                  </div>
                </div>
                <input
                  style={{ width: '100%', fontSize: 13, padding: '8px 12px' }}
                  value={decoderTestInput}
                  onChange={(e) => setDecoderTestInput(e.target.value)}
                  placeholder="เช่น 6710210317@psu.ac.th หรือ 6730012321@student.chula.ac.th"
                />
                <div style={{ marginTop: 6, fontSize: 11, color: '#475569' }}>
                  รูปแบบรหัส: <strong style={{ color: '#0284c7' }}>{decodedStudentResult.rule.formatPattern}</strong> · โดเมน:{' '}
                  <strong style={{ color: '#15803d' }}>
                    {decodedStudentResult.rule.domains.map((d) => `@${d}`).join(', ')}
                  </strong>
                </div>
              </div>

              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  fontSize: 12,
                  color: '#334155',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <div>
                  🏫 มหาวิทยาลัย: <strong style={{ color: '#0f172a' }}>{decodedStudentResult.universityName}</strong>
                </div>
                <div>
                  🆔 รหัสนักศึกษา: <strong style={{ color: '#0284c7' }}>{decodedStudentResult.studentId || '-'}</strong>{' '}
                  {decodedStudentResult.yearLabel && (
                    <span style={{ color: '#b45309', fontWeight: 600 }}>({decodedStudentResult.yearLabel})</span>
                  )}
                </div>
                                <div style={{ fontSize: 11, color: '#475569' }}>
                  ตำแหน่งหลัก: {getStudentIdPrimaryPositions(decodedStudentResult.rule).map((p) => `${p.label} (หลักที่ ${p.start}–${p.end})`).join(' · ') || 'ไม่ได้กำหนด'}
                </div>
                <div>
                  🎓 รหัสคณะ (หลักที่ {(decodedStudentResult.rule.facultySlice?.[0] ?? 2) + 1}–
                  {decodedStudentResult.rule.facultySlice?.[1] ?? 4}):{' '}
                  <strong style={{ color: '#059669' }}>{decodedStudentResult.facultyCode || '-'}</strong> →{' '}
                  <strong style={{ color: '#166534' }}>{decodedStudentResult.facultyName || '-'}</strong>
                </div>
                <div>
                  📍 วิทยาเขต: <strong style={{ color: '#0f172a' }}>{decodedStudentResult.campusName || '-'}</strong>
                </div>
              </div>
            </div>

            {/* Optional Rule Structure Settings Form */}
            {showRuleSettingsForm && (
              <div
                style={{
                  padding: 12,
                  borderRadius: 10,
                  background: '#ffffff',
                  border: '1px solid #93c5fd',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, color: '#0284c7' }}>
                  ⚙️ แก้ไขโครงสร้างรหัสนักศึกษา โดเมน และตำแหน่งหลักวิทยาเขต/คณะของ {activeRule.universityName}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: 8 }}>
                  <label style={{ fontSize: 11 }}>
                    ชื่อมหาวิทยาลัย
                    <input
                      value={ruleNameDraft}
                      onChange={(e) => setRuleNameDraft(e.target.value)}
                      style={{ width: '100%', fontSize: 12, padding: '6px 9px', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 11 }}>
                    โดเมนอีเมล (คั่นด้วยลูกน้ำ ,)
                    <input
                      value={ruleDomainsDraft}
                      onChange={(e) => setRuleDomainsDraft(e.target.value)}
                      style={{ width: '100%', fontSize: 12, padding: '6px 9px', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 11 }}>
                    คำอธิบายรูปแบบรหัส
                    <input
                      value={ruleFormatDraft}
                      onChange={(e) => setRuleFormatDraft(e.target.value)}
                      style={{ width: '100%', fontSize: 12, padding: '6px 9px', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 11 }}>
                    ตัวอย่างอีเมลนักศึกษา
                    <input
                      value={ruleExampleEmailDraft}
                      onChange={(e) => setRuleExampleEmailDraft(e.target.value)}
                      style={{ width: '100%', fontSize: 12, padding: '6px 9px', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 11 }}>
                    รหัสคณะเริ่มที่หลักที่ (1-12)
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={ruleStartDigitDraft}
                      onChange={(e) => setRuleStartDigitDraft(Number(e.target.value))}
                      style={{ width: '100%', fontSize: 12, padding: '6px 9px', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 11 }}>
                    รหัสคณะถึงหลักที่ (1-13)
                    <input
                      type="number"
                      min={1}
                      max={13}
                      value={ruleEndDigitDraft}
                      onChange={(e) => setRuleEndDigitDraft(Number(e.target.value))}
                      style={{ width: '100%', fontSize: 12, padding: '6px 9px', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 11 }}>
                    วิทยาเขตหลักเริ่มต้น
                    <input
                      value={ruleDefaultCampusDraft}
                      onChange={(e) => setRuleDefaultCampusDraft(e.target.value)}
                      style={{ width: '100%', fontSize: 12, padding: '6px 9px', marginTop: 3 }}
                    />
                  </label>
                  <label style={{ fontSize: 11 }}>
                    หลักรหัสวิทยาเขตเริ่ม–สิ้นสุด (ถ้ามี เช่น 3 ถึง 3)
                    <div style={{ display: 'flex', gap: 4, marginTop: 3 }}>
                      <input
                        type="number"
                        min={1}
                        max={12}
                        placeholder="เริ่ม"
                        value={ruleCampusSliceStartDraft}
                        onChange={(e) => setRuleCampusSliceStartDraft(e.target.value)}
                        style={{ width: '50%', fontSize: 12, padding: '6px 8px' }}
                      />
                      <input
                        type="number"
                        min={1}
                        max={13}
                        placeholder="ถึง"
                        value={ruleCampusSliceEndDraft}
                        onChange={(e) => setRuleCampusSliceEndDraft(e.target.value)}
                        style={{ width: '50%', fontSize: 12, padding: '6px 8px' }}
                      />
                    </div>
                  </label>
                  <label style={{ fontSize: 11, gridColumn: '1 / -1' }}>
                    รหัสวิทยาเขตตามตัวเลข (ถ้ามี เช่น 1=วิทยาเขตหาดใหญ่, 2=วิทยาเขตปัตตานี, 3=วิทยาเขตภูเก็ต)
                    <input
                      value={ruleCampusByCodeDraft}
                      onChange={(e) => setRuleCampusByCodeDraft(e.target.value)}
                      placeholder="เช่น 1=วิทยาเขตหาดใหญ่, 2=วิทยาเขตปัตตานี"
                      style={{ width: '100%', fontSize: 12, padding: '6px 9px', marginTop: 3 }}
                    />
                  </label>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="primary" style={{ fontSize: 12, padding: '6px 14px' }} onClick={handleSaveRuleStructure}>
                    💾 บันทึกโครงสร้างรหัสนักศึกษา
                  </button>
                  <button type="button" style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => setShowRuleSettingsForm(false)}>
                    ปิด
                  </button>
                </div>
              </div>
            )}

            {/* Optional Bulk Faculty Code Import Form */}
            {showBulkFacultyForm && (
              <div
                style={{
                  padding: 12,
                  borderRadius: 10,
                  background: '#ffffff',
                  border: '1px solid #6ee7b7',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, color: '#047857' }}>
                  📋 นำเข้าหลายรหัสคณะพร้อมกันสำหรับ {activeRule.universityName} (1 บรรทัดต่อ 1 คณะ)
                </div>
                <div style={{ fontSize: 11, color: '#475569' }}>
                  รูปแบบ: <code>รหัสคณะ=ชื่อคณะ</code> หรือ <code>รหัสคณะ,ชื่อคณะ,ชื่อวิทยาเขต</code> เช่น <code>01=คณะวิศวกรรมศาสตร์</code> หรือ <code>01,คณะวิศวกรรมศาสตร์,วิทยาเขตหาดใหญ่</code>
                </div>
                <textarea
                  rows={4}
                  value={bulkFacultyDraft}
                  onChange={(e) => setBulkFacultyDraft(e.target.value)}
                  placeholder={`01=คณะวิศวกรรมศาสตร์\n02=คณะวิทยาศาสตร์\n03,คณะแพทยศาสตร์,วิทยาเขตหาดใหญ่`}
                  style={{ width: '100%', fontSize: 12, padding: '8px 10px', fontFamily: 'monospace' }}
                />
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="primary" style={{ fontSize: 12, padding: '6px 14px' }} onClick={handleSaveBulkFacultyCodes}>
                    💾 บันทึกรหัสคณะทั้งหมดเข้า {activeRule.universityName}
                  </button>
                  <button type="button" style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => setShowBulkFacultyForm(false)}>
                    ปิด
                  </button>
                </div>
              </div>
            )}

            {/* Add / Edit Faculty Code + Campus Bar */}
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: '#ffffff',
                border: '1px solid #86efac',
                display: 'flex',
                flexWrap: 'wrap',
                gap: 8,
                alignItems: 'center',
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 700, color: '#166534' }}>
                ✏️ เพิ่ม / แก้ไขรหัสคณะของ {activeRule.universityName}:
              </span>
              <input
                style={{ width: 105, fontSize: 12, padding: '6px 10px' }}
                placeholder="รหัสคณะ (เช่น 01)"
                value={editFacultyCode}
                onChange={(e) => setEditFacultyCode(e.target.value)}
              />
              <input
                style={{ flex: '1 1 200px', fontSize: 12, padding: '6px 10px' }}
                placeholder="ชื่อคณะ (เช่น คณะวิศวกรรมศาสตร์)"
                value={editFacultyName}
                onChange={(e) => setEditFacultyName(e.target.value)}
              />
              <input
                style={{ flex: '1 1 180px', fontSize: 12, padding: '6px 10px' }}
                placeholder={`วิทยาเขตของคณะนี้ (เว้นว่างใช้ "${activeRule.defaultCampus || 'วิทยาเขตหลัก'}")`}
                value={editFacultyCampus}
                onChange={(e) => setEditFacultyCampus(e.target.value)}
              />
              <button
                type="button"
                className="primary"
                style={{ fontSize: 12, padding: '6px 14px' }}
                onClick={handleSaveFacultyCodeItem}
              >
                💾 บันทึกรหัสคณะ
              </button>
              {(editFacultyCode || editFacultyName || editFacultyCampus) && (
                <button
                  type="button"
                  style={{ fontSize: 12, padding: '6px 10px' }}
                  onClick={() => {
                    setEditFacultyCode('');
                    setEditFacultyName('');
                    setEditFacultyCampus('');
                  }}
                >
                  ล้างค่า
                </button>
              )}
            </div>

            {/* Faculty Code Grid with Edit & Delete Buttons */}
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#0f172a', marginBottom: 8 }}>
                📋 ตารางรหัสคณะของ {decodedStudentResult.rule.universityName} ({Object.keys(decodedStudentResult.rule.facultyByCode).length} คณะ — คลิก ✏️ เพื่อแก้ไขชื่อคณะ/วิทยาเขต หรือ 🗑️ เพื่อลบ)
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                  gap: 6,
                  maxHeight: 260,
                  overflowY: 'auto',
                }}
              >
                {Object.entries(decodedStudentResult.rule.facultyByCode)
                  .sort(([a], [b]) => a.localeCompare(b))
                  .map(([code, facName]) => {
                    const specificCampus = decodedStudentResult.rule.campusByFacultyCode?.[code];
                    return (
                      <div
                        key={code}
                        style={{
                          padding: '6px 10px',
                          borderRadius: 8,
                          background:
                            decodedStudentResult.facultyCode === code
                              ? '#dcfce7'
                              : '#ffffff',
                          border:
                            decodedStudentResult.facultyCode === code
                              ? '1.5px solid #16a34a'
                              : '1px solid #cbd5e1',
                          fontSize: 11,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 6,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                          <span
                            style={{
                              fontWeight: 800,
                              padding: '2px 6px',
                              borderRadius: 5,
                              background: '#e0f2fe',
                              color: '#0369a1',
                              flexShrink: 0,
                            }}
                          >
                            {code}
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ color: '#0f172a', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {facName}
                            </div>
                            {specificCampus && (
                              <div style={{ fontSize: 10, color: '#0284c7', fontWeight: 600 }}>
                                📍 {specificCampus}
                              </div>
                            )}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                          <button
                            type="button"
                            title="แก้ไขรหัสคณะและวิทยาเขตนี้"
                            style={{ padding: '2px 6px', fontSize: 10 }}
                            onClick={() => {
                              setEditFacultyCode(code);
                              setEditFacultyName(facName);
                              setEditFacultyCampus(specificCampus || '');
                            }}
                          >
                            ✏️
                          </button>
                          <button
                            type="button"
                            title="ลบรหัสคณะนี้"
                            style={{ padding: '2px 6px', fontSize: 10, color: '#dc2626' }}
                            onClick={() => handleDeleteFacultyCodeItem(code)}
                          >
                            🗑️
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
