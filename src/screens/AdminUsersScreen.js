import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Pressable } from '../components/NativePressable';
import Text from '../components/AppText';
import FeatureIcon from '../components/FeatureIcon';
import { SettingsFrame, SettingsGroup, SettingsRow, SettingsSection, useSettingsPalette } from '../components/settings-primitives';
import { useAppProfile } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { rpc } from '../services/rust/backend';

const label = (value, fallback = '-') => {
  if (value === null || value === undefined || value === '') return fallback;
  return String(value);
};

function InfoRow({ title, value }) {
  return <SettingsRow label={title} value={label(value)} last />;
}

export default function AdminUsersScreen() {
  const palette = useSettingsPalette();
  const { profile } = useAppProfile();
  const { user: authUser } = useAuth();
  const email = (authUser?.email || profile?.email || '').toLowerCase().trim();
  const isSuper = email === '6710210317@psu.ac.th' || email === 'doralaikon.th@gmail.com';
  const isAdmin = isSuper || profile?.isAdmin === true || profile?.role === 'admin' || authUser?.role === 'admin' || authUser?.isAdmin === true;
  const [query, setQuery] = useState('');
  const [user, setUser] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const search = async () => {
    const value = query.trim();
    if (!value || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await rpc('adminConsole', { op: 'user', query: value });
      setUser(result || null);
    } catch (reason) {
      setUser(null);
      setError(reason?.message || 'ไม่พบข้อมูลผู้ใช้หรือไม่มีสิทธิ์เข้าถึง');
    } finally {
      setBusy(false);
    }
  };

  if (!isAdmin) {
    return (
      <SettingsFrame title="ตรวจสอบข้อมูลผู้ใช้">
        <SettingsGroup>
          <SettingsRow label="ไม่มีสิทธิ์เข้าถึง" value="เฉพาะผู้ดูแลระบบ" last />
        </SettingsGroup>
      </SettingsFrame>
    );
  }

  return (
    <SettingsFrame title="ตรวจสอบข้อมูลผู้ใช้" error={error}>
      <View style={styles.searchRow}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={search}
          placeholder="อีเมลหรือ UID"
          placeholderTextColor={palette.muted}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          style={[styles.input, { color: palette.text, backgroundColor: palette.card, borderColor: palette.line }]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="ค้นหาผู้ใช้"
          disabled={busy || !query.trim()}
          onPress={search}
          style={({ pressed }) => [styles.searchButton, { backgroundColor: palette.text }, (pressed || busy) && styles.pressed]}
        >
          {busy ? <ActivityIndicator color={palette.card} /> : <FeatureIcon name="magnifyingglass" size={19} color={palette.card} />}
        </Pressable>
      </View>

      {user ? (
        <View style={styles.content}>
          <SettingsSection title="บัญชี">
            <SettingsGroup>
              <InfoRow title="อีเมล" value={user.email} />
              <InfoRow title="UID" value={user.uid} />
              <InfoRow title="สถานะอีเมล" value={user.emailVerified ? 'ยืนยันแล้ว' : 'ยังไม่ยืนยัน'} />
              <InfoRow title="สิทธิ์" value={user.isAdmin ? 'ผู้ดูแลระบบ' : 'ผู้ใช้ทั่วไป'} />
              <InfoRow title="ผู้ให้บริการเข้าสู่ระบบ" value={Array.isArray(user.providers) ? user.providers.join(', ') : null} />
              <InfoRow title="สร้างบัญชี" value={user.createdAt} />
              <InfoRow title="เข้าใช้ล่าสุด" value={user.lastSignIn} />
            </SettingsGroup>
          </SettingsSection>

          <SettingsSection title="โปรไฟล์">
            <SettingsGroup>
              <InfoRow title="ชื่อ" value={user.name || user.nickname} />
              <InfoRow title="คณะ" value={user.profile?.faculty} />
              <InfoRow title="ชั้นปี" value={user.profile?.year} />
              <InfoRow title="วิทยาเขต" value={user.profile?.campus} />
              <InfoRow
                title="สถานะรูปโปรไฟล์"
                value={
                  user.faceVerificationStatus === 'VERIFIED' && user.faceVerificationMethod === 'HUMAN_REVIEW'
                    ? 'ยืนยันแล้ว (แอดมินยกเว้นการตรวจใบหน้า)'
                    : user.faceVerificationStatus === 'REVIEW_REQUIRED'
                      ? 'รอตรวจสอบโดยแอดมิน'
                      : user.isFaceVerified
                        ? 'ยืนยันแล้ว'
                        : 'ยังไม่ยืนยัน'
                }
              />
              <InfoRow title="วิธียืนยัน" value={user.faceVerificationPolicy || user.faceVerificationMethod} />
              <InfoRow title="การมองเห็น" value={user.visibility?.mode} />
              <InfoRow title="สถานะบัญชี" value={user.restriction?.suspended ? 'ถูกระงับ' : 'ใช้งานปกติ'} />
            </SettingsGroup>
          </SettingsSection>

          <SettingsSection title="สถิติ">
            <SettingsGroup>
              <InfoRow title="รายงานที่ส่ง" value={user.stats?.reportsMade} />
              <InfoRow title="รายงานที่ได้รับ" value={user.stats?.reportsReceived} />
              <InfoRow title="ห้องสนทนา" value={user.stats?.conversations} />
              <InfoRow title="รายการตรวจสอบ" value={user.stats?.auditLogsCount} />
            </SettingsGroup>
          </SettingsSection>

          <SettingsSection title="ประวัติการดำเนินการล่าสุด">
            <SettingsGroup>
              {(Array.isArray(user.auditLogs) ? user.auditLogs : []).slice(0, 10).map((entry) => (
                <InfoRow
                  key={entry.id}
                  title={entry.action}
                  value={`${label(entry.createdAt)} · ผู้ดำเนินการ ${label(entry.actor)}`}
                />
              ))}
              {!user.auditLogs?.length ? <InfoRow title="ประวัติ" value="ยังไม่มีรายการ" /> : null}
            </SettingsGroup>
          </SettingsSection>
        </View>
      ) : (
        <View style={styles.empty}>
          <FeatureIcon name="person.crop.circle.badge.magnifyingglass" size={42} color={palette.muted} />
          <Text style={{ color: palette.muted, textAlign: 'center' }}>ค้นหาด้วยอีเมลหรือ UID เพื่อดูข้อมูลผู้ใช้</Text>
        </View>
      )}

      <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.backButton}>
        <Text style={{ color: palette.muted, textAlign: 'center' }}>กลับ</Text>
      </Pressable>
    </SettingsFrame>
  );
}

const styles = StyleSheet.create({
  searchRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 12 },
  input: { flex: 1, minHeight: 46, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontSize: 16 },
  searchButton: { width: 48, minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  content: { paddingBottom: 24 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 32 },
  backButton: { padding: 16 },
});
