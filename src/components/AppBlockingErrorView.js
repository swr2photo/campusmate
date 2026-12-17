import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable } from './NativePressable';
import Text from './AppText';
import FeatureIcon from './FeatureIcon';
import { isServerTroubleError } from '../services/offlineStorage';

const loginHeroPhoto = require('../../assets/login-campus-hero.jpg');

export default function AppBlockingErrorView({ blockingError, isOnline, onRetry, onSignOut }) {
  return (
    <View style={styles.root}>
      <Image
        pointerEvents="none"
        resizeMode="cover"
        source={loginHeroPhoto}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={['rgba(11,13,20,0.5)', 'rgba(11,13,20,0.78)', 'rgba(11,13,20,0.95)']}
        locations={[0, 0.45, 0.9]}
        style={styles.gradient}
      >
        <View style={styles.card}>
          <View style={styles.iconWrap}>
            <FeatureIcon color="#FF4B4B" name="exclamationmark.triangle.fill" size={26} />
          </View>
          <Text style={styles.title}>
            {!isOnline ? 'ยังไม่มีข้อมูลออฟไลน์' : isServerTroubleError(blockingError) ? 'ระบบขัดข้องชั่วคราว' : 'โหลดข้อมูลไม่สำเร็จ'}
          </Text>
          <Text style={styles.subtitle}>
            {(() => {
              if (isOnline && isServerTroubleError(blockingError)) {
                return 'ข้อมูลของคุณปลอดภัย แอปจะลองเชื่อมต่อใหม่ให้อัตโนมัติ';
              }
              const msg = String(blockingError?.message || '');
              if (/deadline[-_ ]?exceeded|timed?[-_ ]?out|timeout/i.test(msg)) {
                return 'การเชื่อมต่อใช้เวลานานเกินไป กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง';
              }
              if (/network|offline|unavailable|internet|connection/i.test(msg)) {
                return 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ต';
              }
              return msg || 'กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่อีกครั้ง';
            })()}
          </Text>
          <Pressable onPress={onRetry} style={styles.retryBtn}>
            <Text style={styles.retryText}>{isOnline ? 'ลองใหม่อีกครั้ง' : 'รอการเชื่อมต่อ'}</Text>
          </Pressable>
          <Pressable onPress={onSignOut} style={styles.signOutBtn}>
            <Text style={styles.signOutText}>ออกจากระบบ</Text>
          </Pressable>
        </View>
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0B0D14' },
  gradient: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 28 },
  card: {
    alignItems: 'center',
    maxWidth: 340,
    width: '100%',
    backgroundColor: 'rgba(20,24,34,0.92)',
    padding: 24,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  iconWrap: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,75,75,0.15)',
    borderRadius: 28,
    height: 56,
    justifyContent: 'center',
    marginBottom: 12,
    width: 56,
  },
  title: { color: '#FFFFFF', fontSize: 18, fontWeight: '800', textAlign: 'center' },
  subtitle: { color: '#B6BDC8', marginTop: 8, textAlign: 'center', fontSize: 13, lineHeight: 18 },
  retryBtn: {
    backgroundColor: '#111318',
    borderColor: 'rgba(255,255,255,0.2)',
    borderRadius: 24,
    borderWidth: 1,
    marginTop: 20,
    paddingHorizontal: 22,
    paddingVertical: 12,
  },
  retryText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  signOutBtn: { marginTop: 12, paddingHorizontal: 20, paddingVertical: 8 },
  signOutText: { color: '#FF7B7B', fontWeight: '600', fontSize: 13 },
});
