import React, { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Constants from 'expo-constants';
import { router, useLocalSearchParams } from 'expo-router';
import Text, { AppTextInput as TextInput } from '../components/AppText';
import FeatureIcon from '../components/FeatureIcon';
import { SettingsDescription, SettingsFrame, SettingsGroup, SettingsRow, SettingsSection, SettingsToggle, useSettingsPalette } from '../components/settings-primitives';
import { usePreferences } from '../context/PreferencesContext';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { useToast } from '../context/ToastContext';
import { LEGAL_CONTACT } from '../content/legalDocuments';
import { openFeedbackSheet } from '../services/feedbackService';
import { getPushPermissionStatusAsync, registerForPushNotificationsAsync, unregisterPushNotificationsAsync } from '../services/notificationService';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { useAppActions, useAppProfile } from '../context/AppContext';
import { useAppTour } from '../context/AppTourContext';
import { useMembership } from '../context/MembershipContext';
import { FEATURE_INCOGNITO } from '../data/plans';
import { requireFirebase } from '../services/dbService';
import { RUST_BACKEND, publicRpc, rpc } from '../services/rust/backend';
import { liveQuery } from '../services/rust/events';
import { secureDiscoveryCall, secureDiscoveryConfigured } from '../services/secureDiscoveryService';
import {
  checkAppUpdate,
  getCurrentAppBuild,
  getCurrentAppVersion,
  openAppStore,
  forceReloadWeb,
} from '../services/versionCheckService';

const titles = {
  activity: 'สถานะการใช้งาน',
  autoplay: 'เล่นวิดีโออัตโนมัติ',
  username: 'ชื่อผู้ใช้',
  email: 'การแจ้งเตือนทางอีเมล',
  push: 'การแจ้งเตือนแบบ Push',
  sms: 'การแจ้งเตือนทาง SMS',
  team: 'Team CampusMate',
  'safety-tips': 'เคล็ดลับความปลอดภัย',
  safety: 'ศูนย์ความปลอดภัย',
  cookies: 'ข้อมูลบนอุปกรณ์',
  discovery: 'การมองเห็นและการแนะนำ',
  notifications: 'การแจ้งเตือน',
  appearance: 'ธีมและการแสดงผล',
  privacy: 'ความเป็นส่วนตัว',
  about: 'ช่วยเหลือและเกี่ยวกับแอป',
  version: 'เวอร์ชันและการอัปเดต',
  system: 'ระบบและพื้นที่จัดเก็บ',
};
const detail = (section) => router.push({ pathname: '/settings-detail', params: { section } });

export default function SettingsDetailScreen() {
  const { section = 'activity' } = useLocalSearchParams();
  const sectionKey = String(section);
  const { user } = useAuth();
  const { preferences, updatePreferences, ready, serverReady, capabilities, syncError, retry } = usePreferences();
  const { confirm } = useConfirm();
  const { startTour } = useAppTour();
  const { showToast } = useToast();
  const palette = useSettingsPalette();
  const [username, setUsername] = useState(preferences.publicUsername || '');
  const [usernameNotice, setUsernameNotice] = useState('');
  const usernameDraft = useRef(username);
  usernameDraft.current = username;
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), [permission, setPermission] = useState('loading');
  const busyRef = useRef(false), usernameEdited = useRef(false);
  const locked = !ready || !serverReady || !!busy;
  useEffect(() => { usernameEdited.current = false; setUsername(preferences.publicUsername || ''); setUsernameNotice(''); }, [user?.id]);
  useEffect(() => { if (!usernameEdited.current) setUsername(preferences.publicUsername || ''); }, [preferences.publicUsername]);
  useEffect(() => {
    if (sectionKey !== 'push') return;
    let active = true;
    const refresh = () => { void getPushPermissionStatusAsync().then(value => { if (active) setPermission(value); }).catch(() => { if (active) setPermission('error'); }); };
    refresh();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    return () => { active = false; subscription.remove(); };
  }, [sectionKey]);
  const run = async (key, action) => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(key); setError('');
    try { await action(); }
    catch (reason) {
      const msg = reason?.message || 'ทำรายการไม่สำเร็จ กรุณาลองอีกครั้ง';
      setError(msg);
      showToast?.(msg, 'error');
    }
    finally { busyRef.current = false; setBusy(''); }
  };
  const save = patch => run('save', () => updatePreferences(patch));
  const openSystemSettings = () => run('system', () => Linking.openSettings());
  const changePush = enabled => run('push', async () => {
    if (enabled) {
      const registration = await registerForPushNotificationsAsync(user?.id);
      const status = await getPushPermissionStatusAsync(); setPermission(status);
      if (!registration || status !== 'granted') throw new Error('กรุณาอนุญาตการแจ้งเตือนในการตั้งค่าของอุปกรณ์ก่อน');
    }
    await updatePreferences({ notifications: { push: enabled } });
    if (!enabled) await unregisterPushNotificationsAsync(user?.id).catch(() => {});
  });
  const clearImages = async () => {
    const accepted = await confirm({ title: 'ล้างแคชรูปภาพ?', body: 'รูปที่เคยเปิดอาจต้องดาวน์โหลดใหม่ ข้อความ รูปที่กำลังส่ง และข้อมูลบัญชียังคงอยู่', confirmLabel: 'ล้างแคช', icon: 'photo' });
    if (accepted) await run('cache', async () => {
      const results = await Promise.all([Image.clearMemoryCache(), Image.clearDiskCache()]);
      if (results.some(value => value === false)) throw new Error('ล้างแคชบางส่วนไม่ได้ กรุณาลองใหม่');
    });
  };
  const help = <SettingsGroup>
    <SettingsRow label="เคล็ดลับนัดพบอย่างปลอดภัย" onPress={() => detail('safety-tips')} />
    <SettingsRow label="หลักปฏิบัติของชุมชน" onPress={() => router.push('/community-guidelines')} />
    <SettingsRow label="จัดการบัญชีที่บล็อก" onPress={() => router.push('/blocked-users')} />
    <SettingsRow label="ติดต่อทีมงาน" description="เปิดแอปอีเมลเพื่อเขียนข้อความถึงทีมงาน" onPress={() => run('contact', () => Linking.openURL(`mailto:${LEGAL_CONTACT.supportEmail}`))} last />
  </SettingsGroup>;
  const content = () => {
    switch (sectionKey) {
      case 'discovery': return <DiscoverySettings onError={setError} />;
      case 'notifications': return <SettingsSection><SettingsGroup>
        <SettingsRow label="การแจ้งเตือนบนเครื่อง" value={preferences.notifications.push ? 'เปิด' : 'ปิด'} onPress={() => detail('push')} />
        <SettingsRow label="ประกาศจาก CampusMate" value={preferences.notifications.team ? 'เปิด' : 'ปิด'} onPress={() => detail('team')} last />
      </SettingsGroup><SettingsDescription>เลือกได้ว่าอยากรู้เรื่องอะไรบ้าง ข้อความในแชตยังเปิดอ่านในแอปได้เสมอ</SettingsDescription></SettingsSection>;
      case 'appearance': return <>
        <SettingsSection title="ธีม"><SettingsGroup>
          {[['system', 'ตามการตั้งค่าของเครื่อง'], ['light', 'โหมดสว่าง'], ['dark', 'โหมดมืด']].map(([value, label], index) =>
            <SettingsRow key={value} label={label} selected={preferences.theme === value} disabled={locked} onPress={() => save({ theme: value })} last={index === 2} />)}
        </SettingsGroup></SettingsSection>
        <SettingsSection title="สถานะและวิดีโอ"><SettingsGroup>
          <SettingsRow label="สถานะออนไลน์" value={preferences.showOnlineStatus ? 'แสดง' : 'ซ่อน'} onPress={() => detail('activity')} />
          <SettingsRow label="เล่นวิดีโออัตโนมัติ" onPress={() => detail('autoplay')} last />
        </SettingsGroup></SettingsSection>
      </>;
      case 'privacy': return <SettingsSection><SettingsGroup>
        <SettingsRow label="ข้อมูลที่เพื่อนมองเห็น" onPress={() => router.push('/profile-visibility')} />
        <SettingsRow label="บัญชีที่บล็อกไว้" onPress={() => router.push('/blocked-users')} />
        <SettingsRow label="ข้อมูลบนอุปกรณ์" onPress={() => detail('cookies')} />
        <SettingsRow label="นโยบายความเป็นส่วนตัว" onPress={() => router.push('/privacy-policy')} last />
      </SettingsGroup></SettingsSection>;
      case 'about': return <>
        <SettingsSection title="เริ่มต้นใช้งาน"><SettingsGroup>
          <SettingsRow label="ดูหน้าต้อนรับอีกครั้ง" onPress={() => router.push('/onboarding')} />
          <SettingsRow label="ดูการแนะนำแอปอีกครั้ง" onPress={() => { router.navigate('/home'); startTour({ replay: true }); }} last />
        </SettingsGroup></SettingsSection>
        <SettingsSection title="ติดต่อและข้อมูล"><SettingsGroup>
          <SettingsRow label="รายงานปัญหาหรือส่งข้อเสนอแนะ" description="หรือเขย่าเครื่องเพื่อเปิดเมนูนี้ได้ทุกหน้า" onPress={() => openFeedbackSheet()} />
          <SettingsRow label="ติดต่อทีมงาน" onPress={() => run('contact', () => Linking.openURL(`mailto:${LEGAL_CONTACT.supportEmail}`))} />
          <SettingsRow label="หลักปฏิบัติของชุมชน" onPress={() => router.push('/community-guidelines')} />
          <SettingsRow label="ข้อกำหนดการให้บริการ" onPress={() => router.push('/terms')} />
          <SettingsRow label="ไลเซนส์" onPress={() => router.push('/legal-notice')} />
          <SettingsRow label="เกี่ยวกับ CampusMate" onPress={() => router.push('/about')} last />
        </SettingsGroup></SettingsSection>
      </>;
      case 'activity': return <SettingsSection title="การแสดงสถานะ"><SettingsGroup>
        <SettingsToggle label="แสดงสถานะออนไลน์" value={preferences.showOnlineStatus} disabled={locked || !capabilities.presence}
          busy={busy === 'save'} onValueChange={showOnlineStatus => save({ showOnlineStatus })} />
      </SettingsGroup><SettingsDescription>{capabilities.presence ? 'เปิดไว้ เพื่อนในแชตจะเห็นว่าคุณออนไลน์อยู่ ปิดไว้ก็จะไม่เห็นของกันและกัน ส่วนการอ่านข้อความยังเป็นปกติ' : 'ตอนนี้ยังเปลี่ยนส่วนนี้ไม่ได้ ลองใหม่อีกครั้งในภายหลังนะ'}</SettingsDescription></SettingsSection>;
      case 'autoplay': return <SettingsSection title="การเล่นวิดีโอตัวอย่าง"><SettingsGroup>
        {[['always','เล่นอัตโนมัติ'],['wifi','เล่นเมื่อใช้ Wi-Fi เท่านั้น'],['never','ไม่เล่นอัตโนมัติ']].map(([value,label]) =>
          <SettingsRow key={value} label={label} selected={preferences.autoplay === value} disabled={locked} onPress={() => save({ autoplay: value })} />)}
        <SettingsToggle label="ปิดเสียงวิดีโออัตโนมัติ" value={preferences.muteAutoplayVideo} disabled={locked} onValueChange={muteAutoplayVideo => save({ muteAutoplayVideo })} />
      </SettingsGroup><SettingsDescription>ใช้กับวิดีโอตัวอย่างในแอป วิดีโอที่แตะเปิดเพื่อรับชมยังควบคุมการเล่นได้ตามปกติ</SettingsDescription></SettingsSection>;
      case 'username': return <SettingsSection title="ชื่อผู้ใช้บัญชี"><SettingsGroup>
        <View style={styles.inputContainer}><TextInput accessibilityLabel="ชื่อผู้ใช้บัญชี" value={username} editable={!locked}
          onChangeText={value => { usernameEdited.current = true; usernameDraft.current = value; setUsername(value); setUsernameNotice(''); }} maxLength={30} autoCapitalize="none" autoCorrect={false}
          placeholder="เช่น somchai_psu" placeholderTextColor={palette.muted} style={[styles.input,{color:palette.text}]} /></View>
        <SettingsRow label="บันทึกชื่อผู้ใช้" busy={busy === 'username'} disabled={!ready || !!busy}
          onPress={() => run('username', async () => {
            setUsernameNotice('');
            if (!serverReady) {
              const netMsg = 'กำลังเชื่อมต่อเซิร์ฟเวอร์ กรุณารอสักครู่แล้วลองอีกครั้ง';
              setUsernameNotice(netMsg);
              showToast?.(netMsg, 'info');
              return;
            }
            const value = usernameDraft.current.trim().toLowerCase();
            if (value && !/^[a-z0-9_.]{3,30}$/.test(value)) {
              const valMsg = 'ชื่อผู้ใช้ต้องเป็นตัวอักษรภาษาอังกฤษพิมพ์เล็ก (a–z) ตัวเลข จุด หรือขีดล่าง 3–30 ตัวอักษร';
              setUsernameNotice(valMsg);
              showToast?.(valMsg, 'error');
              return;
            }
            const saved = await updatePreferences({ publicUsername: value });
            if (saved?.publicUsername !== value) throw new Error('ยังยืนยันชื่อผู้ใช้ที่บันทึกไม่ได้ กรุณาโหลดการตั้งค่าแล้วลองอีกครั้ง');
            usernameEdited.current = false;
            setUsername(value);
            const successMsg = value ? `บันทึกชื่อผู้ใช้ @${value} เรียบร้อยแล้ว` : 'ยกเลิกชื่อผู้ใช้เรียบร้อยแล้ว';
            setUsernameNotice(successMsg);
            showToast?.(successMsg, 'success');
          })} last />
      </SettingsGroup>
      {usernameNotice ? (
        <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 4 }}>
          <Text accessibilityLiveRegion="polite" style={{ fontSize: 13, color: usernameNotice.includes('เรียบร้อย') ? (palette.primary || '#2869C7') : '#E03131', fontWeight: '500' }}>
            {usernameNotice}
          </Text>
        </View>
      ) : null}
      <SettingsDescription>ใช้ a–z, 0–9, จุด หรือขีดล่าง 3–30 ตัวอักษร ชื่อไม่ซ้ำกับบัญชีอื่นและบันทึกไว้กับบัญชีของคุณ ลบข้อความแล้วบันทึกเพื่อยกเลิกชื่อผู้ใช้</SettingsDescription></SettingsSection>;
      case 'push': return <SettingsSection title="แจ้งเตือนบนอุปกรณ์"><SettingsGroup>
        <SettingsToggle label="รับการแจ้งเตือนแบบ Push" value={preferences.notifications.push} disabled={locked || !capabilities.push || permission === 'unavailable' || permission === 'loading'} busy={busy === 'push'} onValueChange={changePush} />
        <SettingsRow label="สิทธิ์การแจ้งเตือนของอุปกรณ์" value={{loading:'กำลังตรวจสอบ',granted:'อนุญาตแล้ว',denied:'ไม่อนุญาต',undetermined:'ยังไม่ได้อนุญาต',unavailable:'ยังไม่รองรับบนเครื่องนี้',error:'ตรวจสอบไม่ได้'}[permission]} />
        <SettingsRow label="เปิดการตั้งค่าอุปกรณ์" onPress={openSystemSettings} last />
      </SettingsGroup><SettingsDescription>ปิดไว้ก็ยังอ่านข้อความและดูการแจ้งเตือนย้อนหลังในแอปได้ตามปกติ เพียงแต่จะไม่มีการแจ้งเตือนเด้งขึ้นบนเครื่องของคุณ</SettingsDescription></SettingsSection>;
      case 'team': return <SettingsSection title="ประกาศในแอป"><SettingsGroup>
        <SettingsToggle label="แจ้งเตือนประกาศจาก CampusMate" value={preferences.notifications.team} disabled={locked || !capabilities.team}
          busy={busy === 'save'} onValueChange={team => save({ notifications: { team } })} />
      </SettingsGroup><SettingsDescription>ควบคุมการแจ้งเตือนประกาศจากทีมงาน การแจ้งเตือนข้อความและสายเรียกเข้าใช้การตั้งค่า Push แยกกัน</SettingsDescription></SettingsSection>;
      case 'email': return <SettingsSection title="ช่องทางอีเมล"><SettingsGroup>
        <SettingsRow label="อีเมลที่ผูกกับบัญชี" value={user?.email || 'ดูในหน้าบัญชี'} />
        <SettingsRow label="จัดการบัญชีและการยืนยันอีเมล" onPress={() => router.push('/account-security')} />
        <SettingsRow label="ข่าวสารและสรุปรายสัปดาห์" value="ยังไม่เปิดให้บริการ" last />
      </SettingsGroup><SettingsDescription>ระบบยังไม่มีบริการส่งอีเมลข่าวสาร ส่วนอีเมลยืนยันบัญชีและกู้คืนรหัสผ่านใช้ขั้นตอนความปลอดภัยของบัญชีตามปกติ</SettingsDescription></SettingsSection>;
      case 'sms': return <SettingsSection title="SMS"><SettingsGroup><SettingsRow label="การแจ้งเตือนทาง SMS" value="ยังไม่เปิดให้บริการ" last /></SettingsGroup>
        <SettingsDescription>ยังไม่ได้เชื่อมผู้ให้บริการ SMS จึงไม่มีการสมัครรับหรือคิดค่าบริการ SMS จากเมนูนี้</SettingsDescription></SettingsSection>;
      case 'safety-tips': return <><SettingsSection title="นัดพบอย่างปลอดภัย"><SettingsGroup>
        <SettingsRow label="นัดพบในที่สาธารณะ" description="เลือกสถานที่ที่มีคนอยู่ เช่น โรงอาหารหรือห้องสมุด" />
        <SettingsRow label="แจ้งคนที่ไว้ใจ" description="บอกสถานที่และเวลาก่อนนัดพบเพื่อนใหม่" />
        <SettingsRow label="บล็อกและรายงานได้จากห้องแชต" description="เปิดเมนูของคู่สนทนาเพื่อบล็อกหรือส่งรายงานให้ทีมงาน" last />
      </SettingsGroup></SettingsSection><SettingsSection title="ความช่วยเหลือ">{help}</SettingsSection></>;
      case 'safety': return <SettingsSection title="จัดการความปลอดภัย">{help}<SettingsDescription>หากพบพฤติกรรมไม่เหมาะสม ให้รายงานจากเมนูของโปรไฟล์หรือห้องแชต ข้อความติดต่อทีมงานจะเปิดในแอปอีเมลให้คุณตรวจและกดส่งด้วยตนเอง</SettingsDescription></SettingsSection>;
      case 'cookies': return <SettingsSection title="การจัดเก็บบนอุปกรณ์"><SettingsGroup>
        <SettingsRow label="ข้อมูลการตั้งค่า" description="จำการตั้งค่าของคุณไว้ เปลี่ยนเครื่องก็ใช้ค่าเดิมได้ทันที" />
        <SettingsRow label="แคชรูปภาพ" description="ช่วยให้รูปที่เคยเปิดโหลดได้เร็วขึ้น" />
        <SettingsRow label="ล้างแคชรูปภาพ" disabled={!!busy} busy={busy === 'cache'} onPress={clearImages} />
        <SettingsRow label="อ่านนโยบายความเป็นส่วนตัว" onPress={() => router.push('/privacy-policy')} last />
      </SettingsGroup></SettingsSection>;
      case 'version': return <VersionSettings onError={setError} />;
      case 'system': return <SystemSettings onError={setError} onClearCache={clearImages} />;
      default: return <SettingsSection title="ไม่พบการตั้งค่า"><SettingsGroup><SettingsRow label="กลับไปหน้าตั้งค่า" onPress={() => router.back()} last /></SettingsGroup></SettingsSection>;
    }
  };
  return <SettingsFrame title={titles[sectionKey] || 'การตั้งค่า'} detail onClose={() => router.back()} busy={!!busy} error={error || syncError}>
    {syncError ? <SettingsGroup><SettingsRow label="โหลดการตั้งค่าอีกครั้ง" onPress={retry} last /></SettingsGroup> : null}
    {content()}
  </SettingsFrame>;
}

const styles = StyleSheet.create({
  inputContainer: { paddingVertical: 14 },
  input: { fontSize: 17, paddingVertical: 8, minHeight: 48 },
  heroCard: {
    borderRadius: 20,
    borderWidth: 1,
    marginVertical: 10,
    padding: 18,
  },
  heroHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 14,
  },
  heroIconWrap: {
    alignItems: 'center',
    borderRadius: 16,
    height: 52,
    justifyContent: 'center',
    width: 52,
  },
  heroInfo: {
    flex: 1,
  },
  heroTitle: {
    fontSize: 20,
    fontWeight: '800',
  },
  heroSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  heroPlatform: {
    fontSize: 12,
    marginTop: 2,
  },
  statusBanner: {
    alignItems: 'flex-start',
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
    padding: 12,
  },
  statusTextWrap: {
    flex: 1,
  },
  statusTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  statusSubtitle: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 18,
  },
  updateButton: {
    alignItems: 'center',
    borderRadius: 14,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    marginTop: 14,
    minHeight: 46,
    paddingHorizontal: 16,
  },
  updateButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  changelogBox: {
    gap: 14,
    paddingVertical: 14,
  },
  changelogItem: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 10,
  },
  changelogText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
  },
});

// Who can see you and in what order; moved here so the main page stays short.
function DiscoverySettings({ onError }) {
  const { profile } = useAppProfile();
  const { saveProfile } = useAppActions();
  const { user } = useAuth();
  const membership = useMembership();
  const { preferences, updatePreferences, ready, serverReady } = usePreferences();
  const [busy, setBusy] = useState('');
  const [discoverable, setDiscoverable] = useState(profile?.isDiscoverable !== false);
  const visibilityEnabled = secureDiscoveryConfigured();
  const [visibilityMode, setVisibilityMode] = useState(visibilityEnabled ? null : 'public');
  const busyRef = useRef(false);

  useEffect(() => { setDiscoverable(profile?.isDiscoverable !== false); }, [profile?.id, profile?.isDiscoverable]);
  useEffect(() => {
    setVisibilityMode(visibilityEnabled ? null : 'public');
    if (!visibilityEnabled || !user?.id) return undefined;
    const failed = () => { setVisibilityMode(null); onError?.('ยังโหลดการมองเห็นโปรไฟล์ไม่ได้ ลองเปิดหน้านี้อีกครั้งนะ'); };
    if (RUST_BACKEND) return liveQuery('profile', () => rpc('getVisibilityState'), (state) => setVisibilityMode(state?.mode || 'public'), failed);
    try {
      const { db } = requireFirebase();
      return onSnapshot(doc(db, 'profileVisibility', user.id), (snapshot) => {
        setVisibilityMode(snapshot.exists() ? snapshot.data().mode || 'public' : 'public');
      }, failed);
    } catch (reason) {
      onError?.(reason?.message || 'ยังโหลดการมองเห็นโปรไฟล์ไม่ได้');
      return undefined;
    }
  }, [onError, user?.id, visibilityEnabled]);

  const runSave = async (key, action) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(key);
    onError?.('');
    try { await action(); }
    catch (reason) { onError?.(reason?.message || 'บันทึกไม่สำเร็จ ลองอีกครั้งนะ'); }
    finally { busyRef.current = false; setBusy(''); }
  };
  const locked = Boolean(busy) || !ready || !serverReady;
  const changeVisibility = (mode) => {
    if (!visibilityEnabled || visibilityMode == null) return undefined;
    if (mode === 'incognito' && !membership.can(FEATURE_INCOGNITO)) {
      if (membership.ready) router.push('/membership');
      return undefined;
    }
    return runSave('visibility', async () => {
      await secureDiscoveryCall('setProfileVisibility', { mode });
      setVisibilityMode(mode);
    });
  };
  const changeDiscoverable = (value) => runSave('discovery', async () => {
    const previous = discoverable;
    setDiscoverable(value);
    try { await saveProfile({ isDiscoverable: value }); }
    catch (reason) { setDiscoverable(previous); throw reason; }
  });

  return <>
    <SettingsSection title="ให้คนอื่นเจอคุณ">
      <SettingsGroup><SettingsToggle label="แสดงโปรไฟล์ในหน้าค้นหา" value={discoverable} disabled={Boolean(busy)} busy={busy === 'discovery'} onValueChange={changeDiscoverable} /></SettingsGroup>
      <SettingsDescription>ปิดไว้ก็ยังคุยกับเพื่อนที่จับคู่แล้วได้ตามปกติ</SettingsDescription>
    </SettingsSection>
    <SettingsSection title="ใครเห็นคุณได้บ้าง">
      <SettingsGroup>
        <SettingsRow label="ทุกคน" description="เพื่อนใหม่จะเห็นคุณบนหน้าค้นหา" selected={visibilityMode === 'public'} disabled={Boolean(busy) || !visibilityEnabled || visibilityMode == null} onPress={() => changeVisibility('public')} />
        <SettingsRow label="โหมดซ่อนตัว" badge="PLUS" description="เห็นได้เฉพาะคนที่คุณกดถูกใจและเพื่อนที่จับคู่แล้ว" selected={visibilityMode === 'incognito'} disabled={Boolean(busy) || !visibilityEnabled || visibilityMode == null || !membership.ready} onPress={() => changeVisibility('incognito')} last />
      </SettingsGroup>
      {!visibilityEnabled ? <SettingsDescription>โหมดซ่อนตัวยังไม่เปิดให้ใช้งานในตอนนี้</SettingsDescription> : null}
      {visibilityEnabled && visibilityMode == null ? <SettingsDescription>กำลังโหลด…</SettingsDescription> : null}
      {visibilityMode === 'incognito' && membership.ready && !membership.can(FEATURE_INCOGNITO) ? <SettingsDescription>สมาชิก Plus หมดอายุแล้ว โปรไฟล์ยังซ่อนอยู่ เลือก “ทุกคน” เพื่อกลับมาแสดงในหน้าค้นหา</SettingsDescription> : null}
    </SettingsSection>
    <SettingsSection title="ลำดับคนที่คุณเห็น">
      <SettingsGroup>
        <SettingsRow label="แนะนำแบบสมดุล" description="เห็นคนที่น่าจะเข้ากับคุณก่อน (แนะนำ)" selected={preferences.recommendation === 'balanced'} disabled={locked} onPress={() => runSave('recommendation', () => updatePreferences({ recommendation: 'balanced' }))} />
        <SettingsRow label="อัปเดตล่าสุดก่อน" description="เรียงตามคนที่เพิ่งอัปเดตโปรไฟล์" selected={preferences.recommendation === 'recent'} disabled={locked} onPress={() => runSave('recommendation', () => updatePreferences({ recommendation: 'recent' }))} last />
      </SettingsGroup>
    </SettingsSection>
  </>;
}

function VersionSettings({ onError }) {
  const palette = useSettingsPalette();
  const { showToast } = useToast();
  const currentBuild = getCurrentAppBuild();
  const rawCurrentVersion = getCurrentAppVersion() || Constants.expoConfig?.version || '3.1.8';
  const currentVersion = rawCurrentVersion;
  const isWeb = Platform.OS === 'web';

  const [checking, setChecking] = useState(false);
  const [updateInfo, setUpdateInfo] = useState(null);
  const [lastChecked, setLastChecked] = useState(null);

  const fetchUpdate = async (isManual = false) => {
    setChecking(true);
    onError?.('');
    try {
      const res = await checkAppUpdate({ ignoreSnooze: true, forceRefresh: true });
      setUpdateInfo(res);
      setLastChecked(new Date());
      if (isManual) {
        if (res?.needsUpdate) {
          showToast(`พบเวอร์ชันใหม่ v${res.latestVersion} พร้อมให้อัปเดต!`, 'info');
        } else {
          showToast('คุณกำลังใช้เวอร์ชันล่าสุดแล้ว', 'success');
        }
      }
    } catch (err) {
      console.warn('[VersionSettings] check update failed:', err);
      onError?.(err?.message || 'ไม่สามารถตรวจสอบการอัปเดตได้ ลองอีกครั้งนะ');
      if (isManual) {
        showToast('ตรวจสอบเวอร์ชันไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ต', 'error');
      }
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    fetchUpdate(false);
  }, []);

  const handleUpdateNow = () => {
    if (!updateInfo) return;
    const targetUrl = Platform.OS === 'ios' ? updateInfo.appStoreUrl : updateInfo.playStoreUrl;
    openAppStore(targetUrl, Platform.OS === 'ios' ? updateInfo.appStoreUrl : updateInfo.playStoreWebUrl);
  };

  const handleWebReload = async () => {
    showToast('กำลังล้างแคชและโหลดเวอร์ชันล่าสุด...', 'info');
    await forceReloadWeb();
  };

  const formatTime = (date) => {
    if (!date) return 'ยังไม่ได้ตรวจสอบ';
    return date.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
  };

  const platformName = isWeb ? 'เว็บเบราว์เซอร์' : Platform.OS === 'ios' ? 'iOS' : 'Android';
  const hasUpdate = Boolean(updateInfo?.needsUpdate);
  const latestVer = updateInfo?.latestVersion || currentVersion;

  return (
    <>
      <View style={[styles.heroCard, { backgroundColor: palette.card, borderColor: palette.line }]}>
        <View style={styles.heroHeader}>
          <View style={[styles.heroIconWrap, { backgroundColor: isWeb ? '#0284C7' : '#2563EB' }]}>
            <FeatureIcon name={isWeb ? 'globe' : 'flame.fill'} size={28} color="#FFFFFF" />
          </View>
          <View style={styles.heroInfo}>
            <Text style={[styles.heroTitle, { color: palette.text }]}>CampusMate</Text>
            <Text style={[styles.heroSubtitle, { color: palette.muted }]}>
              เวอร์ชันปัจจุบัน v{currentVersion} {currentBuild ? `(บิลด์ ${currentBuild})` : ''}
            </Text>
            <Text style={[styles.heroPlatform, { color: palette.muted }]}>
              แพลตฟอร์ม: {platformName}
            </Text>
          </View>
        </View>

        <View style={[
          styles.statusBanner,
          {
            backgroundColor: checking
              ? (palette.isDark ? '#1E293B' : '#F1F5F9')
              : hasUpdate
                ? (palette.isDark ? '#1E1B4B' : '#EEF2FF')
                : (palette.isDark ? '#064E3B' : '#ECFDF5'),
            borderColor: checking
              ? (palette.isDark ? '#334155' : '#CBD5E1')
              : hasUpdate
                ? '#6366F1'
                : '#10B981',
          }
        ]}>
          <FeatureIcon
            name={checking ? 'arrow.clockwise' : hasUpdate ? 'sparkles' : 'checkmark.circle.fill'}
            size={20}
            color={checking ? '#64748B' : hasUpdate ? '#6366F1' : '#10B981'}
          />
          <View style={styles.statusTextWrap}>
            <Text style={[
              styles.statusTitle,
              { color: checking ? palette.text : hasUpdate ? '#4F46E5' : '#059669' }
            ]}>
              {checking
                ? 'กำลังดึงข้อมูลเวอร์ชันล่าสุดจากเซิร์ฟเวอร์...'
                : hasUpdate
                  ? `มีเวอร์ชันใหม่พร้อมใช้งาน (v${latestVer})`
                  : 'คุณกำลังใช้งานเวอร์ชันล่าสุดแล้ว'}
            </Text>
            <Text style={[styles.statusSubtitle, { color: palette.muted }]}>
              {checking
                ? 'ระบบกำลังตรวจสอบอัปเดตแบบเรียลไทม์'
                : hasUpdate
                  ? (updateInfo?.message || 'แนะนำให้อัปเดตเพื่อรับฟีเจอร์และการปรับปรุงล่าสุด')
                  : `ตรวจสอบล่าสุดเมื่อเวลา ${formatTime(lastChecked)} น.`}
            </Text>
          </View>
        </View>

        {hasUpdate ? (
          <Pressable
            accessibilityRole="button"
            onPress={handleUpdateNow}
            style={({ pressed }) => [
              styles.updateButton,
              { backgroundColor: '#2563EB' },
              pressed && { opacity: 0.8 },
            ]}
          >
            <FeatureIcon name="arrow.down.circle.fill" size={18} color="#FFFFFF" />
            <Text style={styles.updateButtonText}>
              {isWeb ? 'รีโหลดเพื่อใช้เวอร์ชันล่าสุด' : `อัปเดตเป็น v${latestVer} ตอนนี้`}
            </Text>
          </Pressable>
        ) : null}
      </View>

      <SettingsSection title="การตรวจสอบเวอร์ชัน">
        <SettingsGroup>
          <SettingsRow
            icon="arrow.clockwise"
            iconColor="#2563EB"
            label="ตรวจสอบการอัปเดตเดี๋ยวนี้"
            description="ดึงข้อมูลสดจากเซิร์ฟเวอร์โดยตรง ไม่ใช้แคช"
            value={checking ? 'กำลังตรวจ...' : 'ตรวจสอบ'}
            disabled={checking}
            busy={checking}
            onPress={() => fetchUpdate(true)}
            last={!isWeb}
          />
          {isWeb ? (
            <SettingsRow
              icon="arrow.triangle.2.circlepath"
              iconColor="#0284C7"
              label="ล้างแคชเว็บและโหลดเวอร์ชันล่าสุด"
              description="ล้างแคชเบราว์เซอร์และโหลดสคริปต์ล่าสุดจากเซิร์ฟเวอร์"
              onPress={handleWebReload}
              last
            />
          ) : null}
        </SettingsGroup>
        <SettingsDescription>
          CampusMate เชื่อมต่อกับระบบอัปเดตเพื่อตรวจสอบฟีเจอร์ใหม่และการแก้ไขข้อผิดพลาดโดยอัตโนมัติ
        </SettingsDescription>
      </SettingsSection>

      <SettingsSection title="มีอะไรใหม่ในเวอร์ชันนี้">
        <SettingsGroup>
          <View style={styles.changelogBox}>
            <View style={styles.changelogItem}>
              <FeatureIcon name="sparkles" size={16} color="#2563EB" />
              <Text style={[styles.changelogText, { color: palette.text }]}>
                การ์ดจับคู่แบบใหม่ 4:1 และรูปโปรไฟล์ 4:3 พร้อมแบนเนอร์เบลอเนียนตา
              </Text>
            </View>
            <View style={styles.changelogItem}>
              <FeatureIcon name="person.2.fill" size={16} color="#10B981" />
              <Text style={[styles.changelogText, { color: palette.text }]}>
                แบนเนอร์หาตี้กิจกรรมในมอแบบสัดส่วน 4:1 สำหรับค้นหาเพื่อนไปทำกิจกรรม
              </Text>
            </View>
            <View style={styles.changelogItem}>
              <FeatureIcon name="photo.on.rectangle.angled" size={16} color="#8B5CF6" />
              <Text style={[styles.changelogText, { color: palette.text }]}>
                หน้าแก้ไขโปรไฟล์ใหม่ จัดการรูปภาพ 9 รูปแบบ Action Sheet พร้อมระบบแก้ไขรูป
              </Text>
            </View>
            <View style={styles.changelogItem}>
              <FeatureIcon name="bolt.fill" size={16} color="#F59E0B" />
              <Text style={[styles.changelogText, { color: palette.text }]}>
                ระบบดึงเวอร์ชันล่าสุดเสมอและการจัดการระบบและพื้นที่จัดเก็บบนเครื่อง
              </Text>
            </View>
          </View>
        </SettingsGroup>
      </SettingsSection>

      <SettingsSection title="ช่องทางการดาวน์โหลด">
        <SettingsGroup>
          {Platform.OS === 'android' ? (
            <SettingsRow
              icon="arrow.down.app.fill"
              iconColor="#10B981"
              label="Google Play Store"
              description="เปิดหน้ารายการดาวน์โหลดบน Google Play"
              onPress={() => Linking.openURL('https://play.google.com/store/apps/details?id=com.campusmate.app')}
            />
          ) : null}
          {Platform.OS === 'ios' ? (
            <SettingsRow
              icon="arrow.down.app.fill"
              iconColor="#2563EB"
              label="Apple App Store"
              description="เปิดหน้ารายการดาวน์โหลดบน App Store"
              onPress={() => {
                if (updateInfo?.appStoreUrl) Linking.openURL(updateInfo.appStoreUrl);
                else Linking.openURL('https://apps.apple.com/app/campusmate');
              }}
            />
          ) : null}
          <SettingsRow
            icon="globe"
            iconColor="#0284C7"
            label="CampusMate บนเว็บ (Web App)"
            description="เปิดใช้งานผ่านเบราว์เซอร์ได้ทุกอุปกรณ์"
            onPress={() => Linking.openURL('https://campusmate-7f1ab.web.app')}
            last
          />
        </SettingsGroup>
      </SettingsSection>
    </>
  );
}

function SystemSettings({ onError, onClearCache }) {
  const palette = useSettingsPalette();
  const { showToast } = useToast();
  const isWeb = Platform.OS === 'web';
  const currentBuild = getCurrentAppBuild();
  const rawCurrentVersion = getCurrentAppVersion() || Constants.expoConfig?.version || '3.1.8';

  const [pinging, setPinging] = useState(false);
  const [pingResult, setPingResult] = useState('');

  const handlePing = async () => {
    setPinging(true);
    setPingResult('');
    const startTime = Date.now();
    try {
      if (RUST_BACKEND) {
        await publicRpc('getAppConfig', { id: 'version' });
      } else {
        const { db } = requireFirebase();
        await getDoc(doc(db, 'app_config', 'version'));
      }
      const duration = Date.now() - startTime;
      setPingResult(`${duration} ms`);
      showToast(`เชื่อมต่อเซิร์ฟเวอร์สำเร็จ (${duration} ms)`, 'success');
    } catch {
      setPingResult('ไม่สำเร็จ');
      showToast('การเชื่อมต่อขัดข้อง ตรวจสอบสัญญาณอินเทอร์เน็ต', 'error');
    } finally {
      setPinging(false);
    }
  };

  const osName = isWeb
    ? 'Web Browser'
    : Platform.OS === 'ios'
      ? `iOS ${Platform.Version}`
      : `Android (SDK ${Platform.Version})`;

  return (
    <>
      <SettingsSection title="ข้อมูลระบบและอุปกรณ์">
        <SettingsGroup>
          <SettingsRow
            icon="laptopcomputer.and.iphone"
            iconColor="#2563EB"
            label="ระบบปฏิบัติการ"
            value={osName}
          />
          <SettingsRow
            icon="flame.fill"
            iconColor="#EF4444"
            label="เวอร์ชันแอป"
            value={`v${rawCurrentVersion}`}
          />
          <SettingsRow
            icon="number"
            iconColor="#8B5CF6"
            label="หมายเลขบิลด์ (Build Number)"
            value={currentBuild || '1.0.0'}
          />
          <SettingsRow
            icon="cpu"
            iconColor="#10B981"
            label="สภาพแวดล้อมรันไทม์"
            value={RUST_BACKEND ? 'Rust Axum Engine' : 'Firebase Cloud'}
            last
          />
        </SettingsGroup>
        <SettingsDescription>
          ข้อมูลนี้ใช้เพื่อการตรวจสอบความเข้ากันได้และการวินิจฉัยปัญหาของตัวแอปพลิเคชัน
        </SettingsDescription>
      </SettingsSection>

      <SettingsSection title="สถานะการเชื่อมต่อเซิร์ฟเวอร์">
        <SettingsGroup>
          <SettingsRow
            icon="antenna.radiowaves.left.and.right"
            iconColor="#10B981"
            label="สถานะเซิร์ฟเวอร์"
            value="เชื่อมต่อปกติ (ออนไลน์)"
          />
          <SettingsRow
            icon="bolt.horizontal.fill"
            iconColor="#F59E0B"
            label="ทดสอบการเชื่อมต่อ (Ping Diagnostics)"
            description="ทดสอบความเร็วในการตอบสนองระหว่างเครื่องกับเซิร์ฟเวอร์"
            value={pinging ? 'กำลังทดสอบ...' : pingResult || 'กดเพื่อทดสอบ'}
            disabled={pinging}
            busy={pinging}
            onPress={handlePing}
            last
          />
        </SettingsGroup>
      </SettingsSection>

      <SettingsSection title="พื้นที่จัดเก็บและแคช">
        <SettingsGroup>
          <SettingsRow
            icon="photo.on.rectangle"
            iconColor="#0284C7"
            label="ล้างแคชรูปภาพ"
            description="ล้างรูปที่เคยบันทึกไว้ในหน่วยความจำเพื่อเพิ่มพื้นที่ว่าง"
            onPress={onClearCache}
          />
          <SettingsRow
            icon="externaldrive.fill"
            iconColor="#6366F1"
            label="ข้อมูลบนอุปกรณ์ (Cookies & Cache)"
            description="ดูรายละเอียดการจัดเก็บข้อมูลบนเครื่อง"
            onPress={() => detail('cookies')}
            last
          />
        </SettingsGroup>
        <SettingsDescription>
          การล้างแคชจะไม่ทำให้ข้อความแชตหรือข้อมูลบัญชีของคุณสูญหาย เพียงแต่อาจต้องดาวน์โหลดรูปภาพใหม่เมื่อเปิดดู
        </SettingsDescription>
      </SettingsSection>

      <SettingsSection title="สิทธิ์การเข้าถึงของอุปกรณ์">
        <SettingsGroup>
          <SettingsRow
            icon="gearshape.fill"
            iconColor="#6B7280"
            label="เปิดการตั้งค่าระบบของอุปกรณ์"
            description="ไปที่การตั้งค่าระบบของโทรศัพท์เพื่อจัดการสิทธิ์กล้อง, รูปภาพ, และตำแหน่ง"
            onPress={() => Linking.openSettings().catch(() => showToast('เปิดการตั้งค่าไม่ได้ กรุณาเปิดจากการตั้งค่าของอุปกรณ์', 'info'))}
            last
          />
        </SettingsGroup>
      </SettingsSection>
    </>
  );
}
