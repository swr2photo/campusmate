import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { KeyboardAwareScrollView, KeyboardStickyView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable } from '../components/NativePressable';
import NativeCard from '../components/NativeCard';
import Text, { AppTextInput as TextInput } from '../components/AppText';
import FeatureIcon from '../components/FeatureIcon';
import ProfileActivityChip from '../components/ProfileActivityChip';
import ProfileFavoriteTrackRow from '../components/ProfileFavoriteTrackRow';
import SpotifyConnectCard from '../components/SpotifyConnectCard';
import SpotifyTrackSearchSheet, { MAX_FAVORITE_TRACKS } from '../components/SpotifyTrackSearchSheet';
import { PrimaryButton, TonalButton } from '../components/ui';
import { useAppActions, useAppProfile } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import {
  getActivityCategory,
  getActivityDetailFields,
  getRunningPace,
  sanitizeActivityDetails,
  SELECTABLE_ACTIVITY_CATEGORIES,
} from '../data/activityCategories';
import { canonicalEducationFaculty, educationFaculties } from '../data/education';
import {
  getInterestCard,
  INTEREST_CARD_MAX_ITEMS,
  INTEREST_CARD_MAX_LENGTH,
  interestCardEntries,
  interestCardItems,
  interestCardsShown,
  sanitizeInterestCards,
} from '../data/profileInterestCards';
import { useEducationCatalog } from '../hooks/useEducationCatalog';
import InterestSearchPicker from '../components/InterestSearchPicker';
import { prefetchBrowseMusicTracks } from '../services/spotifyService';
import { isSpotifyFeatureAllowed } from '../utils/featureFlags';
import {
  ACADEMIC_YEARS,
  formatStudyYearLabel,
  getAcademicYearFromStudentId,
  getFacultyFromStudentId,
  getStudentAcademicProfile,
} from '../utils/studentId';
import { AGES, GENDERS } from './ProfileScreen';
import { canonicalGender } from '../data/genders';
import { radius, spacing, type, useTheme } from '../theme';
import { SkeletonRows } from '../components/SkeletonRows';

const BIO_MAX = 500;
const NAME_MAX = 50;
const BIO_IDEAS = [
  'หาเพื่อนติวก่อนสอบ',
  'ชวนไปตะลุยคาเฟ่หลังเลิกเรียน',
  'อยากได้เพื่อนวิ่งตอนเย็น',
  'คุยเรื่องซีรีส์ได้ทั้งวัน',
  'กำลังหาเพื่อนเข้าชมรม',
];
const Scroll = Platform.OS === 'web' ? ScrollView : KeyboardAwareScrollView;
const Sticky = Platform.OS === 'web' ? View : KeyboardStickyView;
// Room for the sticky save bar, so a focused field never hides behind it.
const scrollKeyboardProps = Platform.OS === 'web' ? {} : { bottomOffset: 112 };
const FIELD_ICONS = {
  faculty: 'building.columns.fill',
  year: 'graduationcap.fill',
  basic: 'person.text.rectangle.fill',
  activities: 'figure.run',
  music: 'music.note',
  bio: 'quote.bubble.fill',
};
const FieldAppearance = createContext({ icon: 'pencil', color: null });

export function profileFieldTitle(field, card) {
  switch (field) {
    case 'faculty': return 'คณะ';
    case 'year': return 'ชั้นปี';
    case 'basic': return 'ข้อมูลพื้นฐาน';
    case 'activities': return 'กิจกรรมที่สนใจ';
    case 'music': return 'เพลงโปรด';
    case 'bio': return 'ประโยคชวนรู้จัก';
    case 'interest': return getInterestCard(card)?.title || 'Interests ของฉัน';
    default: return 'แก้ไขโปรไฟล์';
  }
}

const EDITORS = {
  faculty: FacultyEditor,
  year: YearEditor,
  basic: BasicEditor,
  activities: ActivitiesEditor,
  music: MusicEditor,
  bio: BioEditor,
  interest: InterestCardEditor,
};

/** One profile field per page, opened from the profile tab. */
export default function ProfileFieldScreen({ card, field, onDone, onToast }) {
  const { colors } = useTheme();
  const { profile, profileLoading } = useAppProfile();
  const { saveProfile } = useAppActions();
  const [saving, setSaving] = useState(false);
  const Editor = EDITORS[field];

  if (!profile) {
    return (
      <View style={[styles.center, { backgroundColor: colors.canvas }]}>
        {profileLoading ? <SkeletonRows count={3} label="กำลังโหลดโปรไฟล์" /> : null}
        <Text style={{ color: colors.inkMuted }}>{profileLoading ? 'กำลังโหลดโปรไฟล์…' : 'ยังไม่มีข้อมูลโปรไฟล์'}</Text>
      </View>
    );
  }
  if (!Editor || (field === 'interest' && !getInterestCard(card))) {
    return (
      <View style={[styles.center, { backgroundColor: colors.canvas }]}>
        <Text style={{ color: colors.inkMuted }}>ไม่พบหน้าการตั้งค่านี้</Text>
      </View>
    );
  }

  const save = async (changes, message = 'บันทึกแล้ว') => {
    if (saving) return;
    setSaving(true);
    try {
      await saveProfile(changes);
      onToast?.(message, 'success');
      onDone?.();
    } catch (error) {
      onToast?.(error?.message || 'บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง', 'info');
    } finally {
      setSaving(false);
    }
  };

  const interestCard = field === 'interest' ? getInterestCard(card) : null;
  const appearance = { icon: interestCard?.icon || FIELD_ICONS[field] || 'pencil', color: interestCard?.color || null };
  return (
    <FieldAppearance.Provider value={appearance}>
      <Editor card={card} onToast={onToast} profile={profile} save={save} saving={saving} />
    </FieldAppearance.Provider>
  );
}

function FieldPage({ children, footer, intro }) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { icon, color } = useContext(FieldAppearance);
  const tint = color || colors.accentText;
  return (
    <View style={[styles.page, { backgroundColor: colors.canvas }]}>
      <Scroll
        {...scrollKeyboardProps}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        style={styles.page}
      >
        {intro ? (
          <View style={[styles.introCard, { backgroundColor: colors.card, borderColor: colors.line, borderWidth: isDark ? 0 : StyleSheet.hairlineWidth }]}>
            <View style={[styles.introIcon, { backgroundColor: color ? `${color}26` : colors.primarySoft }]}>
              <FeatureIcon color={tint} name={icon} size={20} />
            </View>
            <Text style={[styles.intro, { color: colors.inkMuted }]}>{intro}</Text>
          </View>
        ) : null}
        {children}
      </Scroll>
      {footer ? (
        <Sticky offset={Platform.OS === 'web' ? undefined : { closed: 0, opened: insets.bottom }}>
          <View style={[styles.footer, { backgroundColor: colors.canvas, borderTopColor: colors.line, paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
            {footer}
          </View>
        </Sticky>
      ) : null}
    </View>
  );
}

function Group({ children, footer, title }) {
  const { colors } = useTheme();
  return (
    <View style={styles.group}>
      {title ? <Text style={[styles.groupTitle, { color: colors.inkMuted }]}>{title}</Text> : null}
      <NativeCard style={[styles.groupCard, { backgroundColor: colors.card, borderColor: colors.line }]}>{children}</NativeCard>
      {footer ? <Text style={[styles.groupFooter, { color: colors.inkMuted }]}>{footer}</Text> : null}
    </View>
  );
}

function Labeled({ children, title }) {
  const { colors } = useTheme();
  return (
    <View style={styles.group}>
      <Text style={[styles.groupTitle, { color: colors.inkMuted }]}>{title}</Text>
      {children}
    </View>
  );
}

function ToggleRow({ disabled = false, icon, label, last = false, onChange, value }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, !last && { borderBottomColor: colors.line, borderBottomWidth: StyleSheet.hairlineWidth }]}>
      <FeatureIcon color={colors.primary} name={icon} size={18} />
      <Text style={[styles.rowLabel, { color: colors.ink }]}>{label}</Text>
      <Switch
        accessibilityLabel={label}
        disabled={disabled}
        ios_backgroundColor={colors.line}
        onValueChange={onChange}
        thumbColor={colors.onPrimary}
        trackColor={{ false: colors.line, true: colors.primary }}
        value={value}
      />
    </View>
  );
}

function ChoiceList({ onSelect, options, value }) {
  const { colors } = useTheme();
  return options.map((option, index) => {
    const selected = option.value === value;
    return (
      <Pressable
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        key={option.value}
        onPress={() => onSelect(option.value)}
        style={({ pressed }) => [
          styles.row,
          index < options.length - 1 && { borderBottomColor: colors.line, borderBottomWidth: StyleSheet.hairlineWidth },
          pressed && styles.pressed,
        ]}
      >
        <Text style={[styles.rowLabel, styles.choiceLabel, { color: selected ? colors.accentText : colors.ink, fontWeight: selected ? '700' : '400' }]}>{option.label}</Text>
        <View style={[styles.radio, { borderColor: selected ? colors.primary : colors.outlineVariant || colors.line, backgroundColor: selected ? colors.primary : 'transparent' }]}>
          {selected ? <FeatureIcon color={colors.onPrimary} name="checkmark" size={13} /> : null}
        </View>
      </Pressable>
    );
  });
}

function Pills({ onToggle, options, selected }) {
  const { colors } = useTheme();
  return (
    <View style={styles.pills}>
      {options.map((option) => {
        const active = selected.includes(option);
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            key={option}
            onPress={() => onToggle(option)}
            style={({ pressed }) => [
              styles.pill,
              { backgroundColor: active ? colors.primary : colors.surfaceRaised },
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.pillText, { color: active ? colors.onPrimary : colors.ink }]}>{option}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function LockedValue({ label, reason, value }) {
  const { colors } = useTheme();
  return (
    <Group footer={reason}>
      <View style={styles.row}>
        <View style={styles.lockedCopy}>
          <Text style={[styles.lockedLabel, { color: colors.inkMuted }]}>{label}</Text>
          <Text style={[styles.lockedValue, { color: colors.ink }]}>{value || 'ไม่พบข้อมูล'}</Text>
        </View>
        <FeatureIcon color={colors.inkSoft} name="lock.fill" size={16} />
      </View>
    </Group>
  );
}

function SaveButton({ disabled = false, onPress, saving, label = 'บันทึก' }) {
  return (
    <PrimaryButton
      disabled={disabled || saving}
      label={saving ? 'กำลังบันทึก…' : disabled ? 'ยังไม่มีการเปลี่ยนแปลง' : label}
      loading={saving}
      onPress={onPress}
      style={styles.save}
    />
  );
}

function useAcademicContext(profile) {
  const { user } = useAuth();
  const safeProfile = useMemo(() => ({
    ...profile,
    email: profile.email || user?.email || '',
    campusEmail: profile.campusEmail || user?.campusEmail || user?.email || '',
  }), [profile, user]);
  const academic = useMemo(() => getStudentAcademicProfile(safeProfile), [safeProfile]);
  return { academic, accountId: user?.id || profile.id, safeProfile };
}

// Faculty and year come from the student ID or the first profile setup, so
// these pages usually explain the lock and only manage visibility.
function FacultyEditor({ onToast, profile, save, saving }) {
  const { academic, accountId, safeProfile } = useAcademicContext(profile);
  const { catalog } = useEducationCatalog(accountId);
  const derived = academic.studentId
    ? canonicalEducationFaculty(safeProfile, getFacultyFromStudentId(academic.studentId, safeProfile.campusEmail || safeProfile.email))
    : '';
  const locked = Boolean(derived) || Boolean(canonicalEducationFaculty(safeProfile, safeProfile.faculty));
  const options = educationFaculties(safeProfile, undefined, catalog).map((value) => ({ label: value, value }));
  const savedShow = profile.privacy?.showFaculty ?? true;
  const [faculty, setFaculty] = useState(derived || profile.faculty || academic.faculty || '');
  const [show, setShow] = useState(savedShow);
  const changedFaculty = !locked && faculty.trim() !== (profile.faculty || '');
  const dirty = changedFaculty || show !== savedShow;

  const submit = () => {
    if (changedFaculty && !faculty.trim()) {
      onToast?.('กรุณาเลือกคณะของคุณ', 'info');
      return;
    }
    save({ ...(changedFaculty ? { faculty: faculty.trim() } : {}), privacy: { showFaculty: show } });
  };

  return (
    <FieldPage intro="คณะช่วยให้เพื่อนร่วมคณะและคนที่เรียนใกล้กันเจอคุณง่ายขึ้น" footer={<SaveButton disabled={!dirty} onPress={submit} saving={saving} />}>
      {locked ? (
        <LockedValue
          label="คณะ"
          reason={derived ? 'ระบบอ่านจากรหัสนักศึกษาของคุณ จึงแก้ไขเองไม่ได้' : 'ล็อกตามที่ตั้งไว้ตอนสร้างโปรไฟล์ครั้งแรก'}
          value={derived || profile.faculty}
        />
      ) : options.length ? (
        <Group title="เลือกคณะ">
          <ChoiceList onSelect={setFaculty} options={options} value={faculty} />
        </Group>
      ) : (
        <Labeled title="คณะ / สำนักวิชา">
          <FieldInput maxLength={120} onChangeText={setFaculty} placeholder="ระบุคณะตามมหาวิทยาลัยของคุณ" value={faculty} />
        </Labeled>
      )}
      <Group footer="ปิดไว้ เพื่อนจะไม่เห็นคณะและชั้นปีบนการ์ดของคุณ">
        <ToggleRow icon="eye.fill" label="แสดงคณะและชั้นปีบนโปรไฟล์" last onChange={setShow} value={show} />
      </Group>
    </FieldPage>
  );
}

function YearEditor({ onToast, profile, save, saving }) {
  const { academic } = useAcademicContext(profile);
  const derived = academic.studentId ? getAcademicYearFromStudentId(academic.studentId) : '';
  const locked = Boolean(derived) || Boolean(profile.year);
  const savedShow = profile.privacy?.showFaculty ?? true;
  const [year, setYear] = useState(derived || profile.year || academic.year || '');
  const [show, setShow] = useState(savedShow);
  const changedYear = !locked && year !== (profile.year || '');
  const dirty = changedYear || show !== savedShow;

  const submit = () => {
    if (changedYear && !year) {
      onToast?.('กรุณาเลือกชั้นปีของคุณ', 'info');
      return;
    }
    save({ ...(changedYear ? { year } : {}), privacy: { showFaculty: show } });
  };

  return (
    <FieldPage intro="ชั้นปีช่วยให้เจอเพื่อนรุ่นเดียวกันหรือรุ่นพี่ที่ช่วยแนะนำได้" footer={<SaveButton disabled={!dirty} onPress={submit} saving={saving} />}>
      {locked ? (
        <LockedValue
          label="ชั้นปี"
          reason={derived ? 'ระบบคำนวณจากรหัสนักศึกษาของคุณ และจะเลื่อนชั้นปีให้อัตโนมัติ' : 'ล็อกตามที่ตั้งไว้ตอนสร้างโปรไฟล์ครั้งแรก'}
          value={formatStudyYearLabel(derived || profile.year)}
        />
      ) : (
        <Group title="เลือกชั้นปี">
          <ChoiceList onSelect={setYear} options={ACADEMIC_YEARS.map((value) => ({ label: value, value }))} value={year} />
        </Group>
      )}
      <Group footer="ใช้ค่าเดียวกับหน้าคณะ ปิดไว้ เพื่อนจะไม่เห็นทั้งคณะและชั้นปี">
        <ToggleRow icon="eye.fill" label="แสดงคณะและชั้นปีบนโปรไฟล์" last onChange={setShow} value={show} />
      </Group>
    </FieldPage>
  );
}

function BasicEditor({ onToast, profile, save, saving }) {
  const savedAge = profile.age ? String(profile.age) : '';
  const savedShowAge = profile.privacy?.showAge ?? true;
  const savedShowGender = profile.privacy?.showGender ?? true;
  const [name, setName] = useState(profile.name || '');
  const [age, setAge] = useState(savedAge);
  const savedGender = canonicalGender(profile.gender) || 'unspecified';
  const [gender, setGender] = useState(savedGender);
  const [showAge, setShowAge] = useState(savedShowAge);
  const [showGender, setShowGender] = useState(savedShowGender);
  const ageOptions = AGES.map((option) => option.value);
  if (savedAge && !ageOptions.includes(savedAge)) ageOptions.push(savedAge);
  const dirty = name.trim() !== (profile.name || '').trim()
    || age !== savedAge
    || gender !== savedGender
    || showAge !== savedShowAge
    || showGender !== savedShowGender;

  const submit = () => {
    const parsedAge = Number(age);
    if (name.trim().length < 2) {
      onToast?.('กรุณากรอกชื่ออย่างน้อย 2 ตัวอักษร', 'info');
      return;
    }
    if (!Number.isInteger(parsedAge) || parsedAge < 18 || parsedAge > 100) {
      onToast?.('กรุณาเลือกอายุของคุณ', 'info');
      return;
    }
    save({ name: name.trim(), age: parsedAge, gender, privacy: { showAge, showGender } });
  };

  return (
    <FieldPage intro="ข้อมูลที่แสดงบนการ์ดจับคู่ เลือกได้ว่าจะให้เพื่อนเห็นอะไรบ้าง" footer={<SaveButton disabled={!dirty} onPress={submit} saving={saving} />}>
      <Labeled title="ชื่อที่แสดง">
        <FieldInput maxLength={NAME_MAX} onChangeText={setName} placeholder="ชื่อที่อยากให้เพื่อนเรียก" value={name} />
      </Labeled>
      <Group title="อายุ">
        <View style={styles.groupBody}>
          <Pills onToggle={setAge} options={ageOptions} selected={[age]} />
        </View>
      </Group>
      <Group title="เพศ">
        <ChoiceList onSelect={setGender} options={GENDERS} value={gender} />
      </Group>
      <Group title="การมองเห็น">
        <ToggleRow icon="calendar" label="แสดงอายุบนโปรไฟล์" onChange={setShowAge} value={showAge} />
        <ToggleRow icon="person.2.fill" label="แสดงเพศบนโปรไฟล์" last onChange={setShowGender} value={showGender} />
      </Group>
    </FieldPage>
  );
}

function savedInterestList(profile) {
  const saved = [profile.interests, profile.activities].find((value) => Array.isArray(value) && value.length);
  return saved || (profile.activity ? [profile.activity] : []);
}

const isSelectableActivity = (id) => SELECTABLE_ACTIVITY_CATEGORIES.some((category) => category.id === id);

function initialActivities(profile) {
  return savedInterestList(profile).filter(isSelectableActivity);
}

function initialActivityDetails(profile) {
  const details = sanitizeActivityDetails(profile.activityDetails);
  if (!details.running?.pace && typeof profile.pace === 'string' && profile.pace.trim()) {
    const seeded = sanitizeActivityDetails({ running: { pace: profile.pace.trim() } });
    if (seeded.running) details.running = { ...(details.running || {}), ...seeded.running };
  }
  return details;
}

function sameList(a, b) {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

function ActivitiesEditor({ onToast, profile, save, saving }) {
  const { colors } = useTheme();
  const savedActivities = useMemo(() => initialActivities(profile), [profile]);
  const savedDetails = useMemo(() => initialActivityDetails(profile), [profile]);
  const savedShow = profile.privacy?.showActivity ?? true;
  const [activities, setActivities] = useState(savedActivities);
  const [details, setDetails] = useState(savedDetails);
  const [skill, setSkill] = useState(profile.skill || '');
  const [show, setShow] = useState(savedShow);
  const cleanDetails = sanitizeActivityDetails(details, activities);
  const dirty = !sameList(activities, savedActivities)
    || JSON.stringify(cleanDetails) !== JSON.stringify(sanitizeActivityDetails(savedDetails, savedActivities))
    || skill.trim() !== (profile.skill || '').trim()
    || show !== savedShow;

  const toggle = (id) => setActivities((current) => (
    current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
  ));
  const setDetail = (activityId, key, value) => setDetails((current) => {
    const next = { ...current, [activityId]: { ...(current[activityId] || {}) } };
    if (value == null || value === '' || (Array.isArray(value) && !value.length)) delete next[activityId][key];
    else next[activityId][key] = value;
    if (!Object.keys(next[activityId]).length) delete next[activityId];
    return next;
  });

  const submit = () => {
    if (!activities.length) {
      onToast?.('เลือกกิจกรรมอย่างน้อย 1 อย่าง', 'info');
      return;
    }
    const labels = activities.map((id) => getActivityCategory(id)?.label || id);
    save({
      activity: activities[0],
      activities,
      // Older entries this page does not list are kept, as the full editor does.
      interests: [...activities, ...savedInterestList(profile).filter((id) => !isSelectableActivity(id))],
      activityLabel: labels.join(', '),
      activityDetails: cleanDetails,
      pace: getRunningPace(cleanDetails),
      skill: skill.trim(),
      privacy: { showActivity: show },
    });
  };

  return (
    <FieldPage intro="เลือกได้มากกว่าหนึ่งอย่าง ระบบใช้ข้อมูลนี้หาเพื่อนสายเดียวกันให้คุณ" footer={<SaveButton disabled={!dirty} onPress={submit} saving={saving} />}>
      <View style={styles.activityGrid}>
        {SELECTABLE_ACTIVITY_CATEGORIES.map((category) => (
          <ProfileActivityChip
            category={category}
            key={category.id}
            onPress={() => toggle(category.id)}
            selected={activities.includes(category.id)}
          />
        ))}
      </View>
      {SELECTABLE_ACTIVITY_CATEGORIES.filter((category) => activities.includes(category.id)).map((category) => {
        const fields = getActivityDetailFields(category.id);
        if (!fields.length) return null;
        const values = details[category.id] || {};
        return (
          <Group key={category.id} title={category.label}>
            <View style={styles.groupBody}>
              {fields.map((detail) => (
                <View key={detail.key} style={styles.detailField}>
                  <Text style={[styles.detailLabel, { color: colors.ink }]}>{detail.label}</Text>
                  {detail.type === 'text' ? (
                    <FieldInput
                      inset
                      maxLength={120}
                      onChangeText={(text) => setDetail(category.id, detail.key, text)}
                      placeholder={detail.placeholder || detail.label}
                      value={typeof values[detail.key] === 'string' ? values[detail.key] : ''}
                    />
                  ) : detail.type === 'multi' ? (
                    <Pills
                      onToggle={(option) => {
                        const selected = Array.isArray(values[detail.key]) ? values[detail.key] : [];
                        setDetail(category.id, detail.key, selected.includes(option) ? selected.filter((item) => item !== option) : [...selected, option]);
                      }}
                      options={detail.options}
                      selected={Array.isArray(values[detail.key]) ? values[detail.key] : []}
                    />
                  ) : (
                    <Pills
                      onToggle={(option) => setDetail(category.id, detail.key, values[detail.key] === option ? '' : option)}
                      options={detail.options}
                      selected={[values[detail.key]]}
                    />
                  )}
                </View>
              ))}
            </View>
          </Group>
        );
      })}
      <Labeled title="ทักษะเพิ่มเติม (ไม่บังคับ)">
        <FieldInput maxLength={120} onChangeText={setSkill} placeholder="เช่น โค้ชวิ่ง ถ่ายรูป เล่นดนตรี" value={skill} />
      </Labeled>
      <Group footer="ปิดไว้ เพื่อนจะไม่เห็นกิจกรรมและการ์ด Interests ของคุณ">
        <ToggleRow icon="figure.run" label="แสดงกิจกรรมบนโปรไฟล์" last onChange={setShow} value={show} />
      </Group>
    </FieldPage>
  );
}

function MusicEditor({ profile, save, saving }) {
  const { colors } = useTheme();
  const { user } = useAuth();
  const canUseSpotify = isSpotifyFeatureAllowed(user, profile);
  const savedTracks = useMemo(() => (
    Array.isArray(profile.favoriteTracks) ? profile.favoriteTracks.slice(0, MAX_FAVORITE_TRACKS) : []
  ), [profile.favoriteTracks]);
  const [tracks, setTracks] = useState(savedTracks);
  const [searching, setSearching] = useState(false);
  const dirty = !sameList(tracks.map((track) => track.id), savedTracks.map((track) => track.id));

  useEffect(() => {
    if (canUseSpotify) void prefetchBrowseMusicTracks().catch(() => {});
  }, [canUseSpotify]);

  if (!canUseSpotify) {
    return (
      <FieldPage intro="เพลงโปรดยังไม่เปิดให้บัญชีของคุณใช้งาน" />
    );
  }

  return (
    <FieldPage intro="เลือกเพลงที่บอกความเป็นคุณ เพื่อนที่ฟังเพลงคล้ายกันจะเห็นว่าคุณเข้ากันแค่ไหน" footer={<SaveButton disabled={!dirty} onPress={() => save({ favoriteTracks: tracks })} saving={saving} />}>
      <SpotifyConnectCard />
      <Group title={`เพลงโปรด (${tracks.length}/${MAX_FAVORITE_TRACKS})`}>
        <View style={styles.groupBody}>
          {tracks.length ? tracks.map((track) => (
            <ProfileFavoriteTrackRow
              key={track.id}
              onRemove={(id) => setTracks((current) => current.filter((item) => item.id !== id))}
              track={track}
            />
          )) : (
            <Text style={[styles.empty, { color: colors.inkMuted }]}>ยังไม่ได้เลือกเพลง</Text>
          )}
          {tracks.length < MAX_FAVORITE_TRACKS ? (
            <TonalButton iconName="magnifyingglass" label="ค้นหาและเพิ่มเพลง" onPress={() => setSearching(true)} />
          ) : (
            <Text style={[styles.empty, { color: colors.inkMuted }]}>เพิ่มได้สูงสุด {MAX_FAVORITE_TRACKS} เพลง</Text>
          )}
        </View>
      </Group>
      {searching ? (
        <SpotifyTrackSearchSheet
          excludeIds={tracks.map((track) => track.id)}
          onClose={() => setSearching(false)}
          onSelect={(track) => {
            setTracks((current) => (
              current.some((item) => item.id === track.id) || current.length >= MAX_FAVORITE_TRACKS ? current : [...current, track]
            ));
            setSearching(false);
          }}
          visible
        />
      ) : null}
    </FieldPage>
  );
}

function BioEditor({ profile, save, saving }) {
  const { colors } = useTheme();
  const saved = profile.bio || '';
  const maxLength = Math.max(BIO_MAX, saved.length);
  const [bio, setBio] = useState(saved);
  const dirty = bio.trim() !== saved.trim();
  const addIdea = (idea) => setBio((current) => {
    const next = current.trim() ? `${current.trimEnd()} ${idea}` : idea;
    return next.slice(0, maxLength);
  });

  return (
    <FieldPage intro="ประโยคสั้น ๆ ที่ชวนให้เพื่อนอยากทักมาคุย เช่น สิ่งที่ชอบ หรือเพื่อนแบบที่อยากเจอ" footer={<SaveButton disabled={!dirty} onPress={() => save({ bio: bio.trim() })} saving={saving} />}>
      <View>
        <FieldInput
          maxLength={maxLength}
          multiline
          onChangeText={setBio}
          placeholder="กิจกรรมที่ชอบ เรื่องที่คุยได้ทั้งวัน หรือเพื่อนแบบที่อยากเจอ…"
          style={styles.bioInput}
          value={bio}
        />
        <Text style={[styles.counter, { color: colors.inkMuted }]}>{bio.length}/{maxLength}</Text>
      </View>
      <Group title="ไอเดียเริ่มต้น">
        <View style={styles.groupBody}>
          <Pills onToggle={addIdea} options={BIO_IDEAS.filter((idea) => !bio.includes(idea))} selected={[]} />
        </View>
      </Group>
    </FieldPage>
  );
}

const CARD_SEARCH_CATEGORY = { artist: 'artist', movies: 'movie', games: 'game', team: 'sports', watching: 'anime' };

function InterestCardEditor(props) {
  if (CARD_SEARCH_CATEGORY[props.card]) return <MediaInterestEditor {...props} searchCategory={CARD_SEARCH_CATEGORY[props.card]} />;
  return <LabelInterestEditor {...props} />;
}

function MediaInterestEditor({ card, profile, save, saving, searchCategory }) {
  const { colors } = useTheme();
  const definition = getInterestCard(card);
  const saved = useMemo(() => interestCardEntries(profile.interestCards, card), [profile.interestCards, card]);
  const [selected, setSelected] = useState(saved);

  const submit = (itemsToSave = selected) => {
    const cards = { ...sanitizeInterestCards(profile.interestCards), [card]: itemsToSave };
    save({ interestCards: sanitizeInterestCards(cards) });
  };

  return (
    <FieldPage
      intro={`${definition.hint} ค้นหาและเลือกได้สูงสุด ${INTEREST_CARD_MAX_ITEMS} รายการ`}
      footer={<SaveButton onPress={() => submit(selected)} saving={saving} />}
    >
      <InterestSearchPicker
        cardTitle={definition.title}
        categories={[searchCategory]}
        hideBottomSave
        initialItems={saved}
        onSave={submit}
        onSelectedChange={setSelected}
        saving={saving}
      />
      {!interestCardsShown(profile.privacy) ? (
        <Text style={[styles.intro, { color: colors.amber }]}>ตอนนี้คุณซ่อนสิ่งที่คุณสนใจไว้ เพื่อนจะยังไม่เห็นการ์ดนี้จนกว่าจะเปิด “แสดงสิ่งที่คุณสนใจ”</Text>
      ) : null}
    </FieldPage>
  );
}

function LabelInterestEditor({ card, onToast, profile, save, saving }) {
  const { colors } = useTheme();
  const definition = getInterestCard(card);
  const savedItems = useMemo(() => interestCardItems(profile.interestCards, card), [profile.interestCards, card]);
  const [items, setItems] = useState(savedItems);
  const [draft, setDraft] = useState('');
  const full = items.length >= INTEREST_CARD_MAX_ITEMS;
  const cardItemsToSave = useMemo(() => interestCardItems({ [card]: [...items, draft] }, card), [card, items, draft]);

  const add = (value) => {
    const label = String(value || '').replace(/\s+/g, ' ').trim().slice(0, INTEREST_CARD_MAX_LENGTH);
    if (!label) return;
    if (items.some((item) => item.toLowerCase() === label.toLowerCase())) {
      setDraft('');
      return;
    }
    if (full) {
      onToast?.(`เพิ่มได้สูงสุด ${INTEREST_CARD_MAX_ITEMS} รายการ`, 'info');
      return;
    }
    setItems((current) => [...current, label]);
    setDraft('');
  };
  const submit = () => {
    const cards = { ...sanitizeInterestCards(profile.interestCards), [card]: cardItemsToSave };
    save({ interestCards: sanitizeInterestCards(cards) });
  };
  const suggestions = definition.examples.filter((example) => !items.some((item) => item.toLowerCase() === example.toLowerCase()));

  return (
    <FieldPage intro={`${definition.hint} เพิ่มได้สูงสุด ${INTEREST_CARD_MAX_ITEMS} รายการ`} footer={<SaveButton onPress={submit} saving={saving} />}>
      <Group title={`ของฉัน (${items.length}/${INTEREST_CARD_MAX_ITEMS})`}>
        <View style={styles.groupBody}>
          {items.length ? (
            <View style={styles.pills}>
              {items.map((item) => (
                <Pressable
                  accessibilityLabel={`ลบ ${item}`}
                  accessibilityRole="button"
                  key={item}
                  onPress={() => setItems((current) => current.filter((value) => value !== item))}
                  style={({ pressed }) => [styles.pill, styles.removablePill, { backgroundColor: colors.primarySoft }, pressed && styles.pressed]}
                >
                  <Text style={[styles.pillText, { color: colors.accentText }]}>{item}</Text>
                  <FeatureIcon color={colors.accentText} name="xmark" size={13} />
                </Pressable>
              ))}
            </View>
          ) : (
            <Text style={[styles.empty, { color: colors.inkMuted }]}>ยังไม่มีรายการ ลองเลือกจากไอเดียด้านล่าง</Text>
          )}
        </View>
      </Group>
      <View style={styles.addRow}>
        <View style={styles.addInput}>
          <FieldInput
            editable={!full}
            maxLength={INTEREST_CARD_MAX_LENGTH}
            onChangeText={setDraft}
            onSubmitEditing={() => add(draft)}
            placeholder={full ? 'ครบแล้ว ลบบางรายการก่อนเพิ่ม' : 'พิมพ์แล้วกดเพิ่ม'}
            returnKeyType="done"
            submitBehavior="submit"
            value={draft}
          />
        </View>
        <Pressable
          accessibilityLabel="เพิ่มรายการ"
          accessibilityRole="button"
          accessibilityState={{ disabled: full || !draft.trim() }}
          disabled={full || !draft.trim()}
          onPress={() => add(draft)}
          style={({ pressed }) => [
            styles.addButton,
            { backgroundColor: colors.primary, opacity: full || !draft.trim() ? 0.4 : 1 },
            pressed && styles.pressed,
          ]}
        >
          <FeatureIcon color={colors.onPrimary} name="plus" size={22} />
        </Pressable>
      </View>
      {suggestions.length && !full ? (
        <Group title="ไอเดีย">
          <View style={styles.groupBody}>
            <Pills onToggle={add} options={suggestions} selected={[]} />
          </View>
        </Group>
      ) : null}
      {!interestCardsShown(profile.privacy) ? (
        <Text style={[styles.intro, { color: colors.amber }]}>ตอนนี้คุณซ่อนสิ่งที่คุณสนใจไว้ เพื่อนจะยังไม่เห็นการ์ดนี้จนกว่าจะเปิด “แสดงสิ่งที่คุณสนใจ”</Text>
      ) : null}
    </FieldPage>
  );
}

function FieldInput({ inset = false, multiline = false, style, ...props }) {
  const { colors } = useTheme();
  return (
    <TextInput
      {...props}
      multiline={multiline}
      placeholderTextColor={colors.inkSoft}
      style={[
        styles.input,
        { backgroundColor: inset ? colors.surfaceRaised : colors.card, borderColor: inset ? 'transparent' : colors.line, color: colors.ink },
        multiline && styles.multiline,
        style,
      ]}
      textAlignVertical={multiline ? 'top' : 'center'}
    />
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  content: { gap: spacing.xl, padding: spacing.lg, paddingBottom: 32, width: '100%', maxWidth: 640, alignSelf: 'center' },
  intro: { flex: 1, fontSize: type.bodySmall, lineHeight: 22 },
  introCard: { alignItems: 'center', borderCurve: 'continuous', borderRadius: radius.xl, flexDirection: 'row', gap: spacing.md, padding: spacing.lg },
  introIcon: { alignItems: 'center', borderCurve: 'continuous', borderRadius: 14, height: 44, justifyContent: 'center', width: 44 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  radio: { alignItems: 'center', borderRadius: 11, borderWidth: 2, height: 22, justifyContent: 'center', width: 22 },
  pressed: { opacity: 0.7 },
  group: { gap: spacing.sm },
  groupTitle: { fontSize: type.caption, fontWeight: '700', paddingHorizontal: spacing.xs },
  groupCard: { borderRadius: radius.xl, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  groupFooter: { fontSize: type.caption, lineHeight: 19, paddingHorizontal: spacing.xs },
  groupBody: { gap: spacing.md, padding: spacing.lg },
  row: { alignItems: 'center', flexDirection: 'row', gap: spacing.md, minHeight: 56, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  rowLabel: { flex: 1, fontSize: type.body },
  choiceLabel: { lineHeight: 24 },
  lockedCopy: { flex: 1, gap: 2 },
  lockedLabel: { fontSize: type.caption },
  lockedValue: { fontSize: type.body, fontWeight: '600' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  pill: { borderRadius: radius.pill, minHeight: Platform.OS === 'android' ? 48 : 44, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 8 },
  pillText: { fontSize: type.bodySmall },
  removablePill: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  activityGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  detailField: { gap: spacing.sm },
  detailLabel: { fontSize: type.bodySmall, fontWeight: '700' },
  input: { borderRadius: radius.lg, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, fontSize: type.body, minHeight: 52, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  multiline: { minHeight: 120 },
  bioInput: { lineHeight: 26, minHeight: 170 },
  counter: { fontSize: type.caption2, marginTop: 6, textAlign: 'right' },
  empty: { fontSize: type.bodySmall },
  addRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm },
  addInput: { flex: 1 },
  addButton: { alignItems: 'center', borderRadius: 26, height: 52, justifyContent: 'center', width: 52 },
  save: { alignSelf: 'center', width: '100%', maxWidth: 608 },
});
