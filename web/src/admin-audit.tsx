import { useEffect, useMemo, useState } from 'react';
import {
  History, Flag, Users, MapPin, Settings, QrCode, Bell, ShieldCheck, Gauge, Mail, Sparkles, MessageSquareWarning,
  Apple, Search, ChevronDown, ChevronRight, ArrowRight, Image as ImageIcon, MousePointerClick, FileJson, StickyNote,
  ExternalLink, User as UserIcon, type LucideIcon,
} from 'lucide-react';

type Row = Record<string, any>;
type Kind = 'reports' | 'users' | 'content' | 'settings' | 'promo' | 'comms' | 'identity' | 'system' | 'other';
type TargetType = 'user' | 'report' | 'spot' | 'party' | 'config' | 'campaign' | 'feedback' | 'waitlist' | 'notification' | 'none';
type Spec = {
  label: string;
  kind: Kind;
  icon: LucideIcon;
  page?: string;
  target: TargetType;
  /** What the admin clicked, in order, rebuilt from the action type and the saved values. */
  steps: (d: Row, r: Row) => string[];
  summary?: (d: Row, r: Row) => string;
};

const KINDS: { id: Kind | 'all'; label: string }[] = [
  { id: 'all', label: 'ทั้งหมด' },
  { id: 'reports', label: 'รายงาน' },
  { id: 'users', label: 'ผู้ใช้' },
  { id: 'identity', label: 'ยืนยันตัวตน' },
  { id: 'content', label: 'สถานที่ & ตี้' },
  { id: 'promo', label: 'โปรโมชั่น' },
  { id: 'comms', label: 'อีเมล & แจ้งเตือน' },
  { id: 'settings', label: 'การตั้งค่า' },
  { id: 'system', label: 'ระบบ' },
];

const STATUS_TH: Row = {
  pending: 'รอตรวจสอบ', reviewing: 'กำลังตรวจสอบ', resolved: 'ดำเนินการแล้ว', dismissed: 'ปิดโดยไม่ดำเนินการ',
  open: 'เปิดรับสมัคร', cancelled: 'ยกเลิกแล้ว', closed: 'ปิดแล้ว', new: 'ใหม่', done: 'เสร็จแล้ว',
  APPROVED: 'อนุมัติ', REJECTED: 'ไม่อนุมัติ', approved: 'อนุมัติ', rejected: 'ไม่อนุมัติ',
};
const MODERATION_TH: Row = { warn: 'ส่งคำเตือน', removeMessage: 'ลบข้อความที่ถูกรายงาน', suspendUser: 'ระงับบัญชีผู้ถูกรายงาน', deleteMedia: 'ลบไฟล์สื่อ' };
const FIELD_TH: Row = {
  status: 'สถานะ', reviewNote: 'ผลการตรวจสอบ', note: 'บันทึก/เหตุผล', isAdmin: 'สิทธิ์แอดมิน', disabled: 'ระงับบัญชี',
  emailVerified: 'ยืนยันอีเมล', isFaceVerified: 'ยืนยันใบหน้า', faceMatchScore: 'คะแนนเทียบใบหน้า', activeUntil: 'ใช้ Plus ได้ถึง',
  latestVersion: 'เวอร์ชันล่าสุด', minVersion: 'เวอร์ชันขั้นต่ำ', forceUpdate: 'บังคับอัปเดต', enabled: 'เปิดใช้งาน',
  title: 'หัวข้อ', message: 'ข้อความ', body: 'ข้อความ', releaseNotes: 'รายละเอียดอัปเดต', snoozeHours: 'พักแจ้งเตือน (ชม.)',
  playStorePublished: 'เผยแพร่บน Google Play', playStoreUrl: 'ลิงก์ Google Play (แอป)', playStoreWebUrl: 'ลิงก์ Google Play', appStoreUrl: 'ลิงก์ App Store',
  startsAt: 'เริ่ม', endsAt: 'สิ้นสุด', name: 'ชื่อ', description: 'คำอธิบาย', category: 'หมวดหมู่', categoryLabel: 'ชื่อหมวด',
  latitude: 'ละติจูด', longitude: 'ลองจิจูด', emoji: 'อีโมจิ', group: 'กลุ่ม', rating: 'คะแนน', busyTime: 'ช่วงคนเยอะ',
  campusName: 'วิทยาเขต', universityName: 'มหาวิทยาลัย', province: 'จังหวัด', region: 'ภาค',
  placePhoto: 'รูปสถานที่', url: 'รูปเต็ม', thumbnailUrl: 'รูปย่อ', credit: 'เครดิตรูป', license: 'สัญญาอนุญาต',
  code: 'โค้ด', plusDays: 'จำนวนวัน Plus', maxRedemptions: 'รับสิทธิ์ได้สูงสุด', active: 'เปิดใช้งาน', showInApp: 'แสดงในแอป',
  route: 'หน้าที่เปิดเมื่อแตะ', audience: 'กลุ่มผู้รับ', persisted: 'บันทึกประกาศ (บัญชี)', accepted: 'Push รับแล้ว', failed: 'ล้มเหลว',
  skipped: 'ข้าม', kind: 'ประเภทอีเมล', to: 'ส่งถึง', email: 'อีเมล', decision: 'ผลการตัดสิน', removedPhoto: 'ลบรูปเดิม',
  customNotificationsEnabled: 'อนุญาตประกาศกำหนดเอง', maxNotificationRecipients: 'เพดานผู้รับต่อประกาศ',
  notificationCooldownSeconds: 'เว้นระยะประกาศ (วินาที)', adminEmailCooldownSeconds: 'เว้นระยะอีเมล (วินาที)',
  faculty: 'คณะ', studentId: 'รหัสนักศึกษา', year: 'ชั้นปี', major: 'สาขา',
};

const USERS = 'ผู้ใช้ & การสื่อสาร › ผู้ใช้และบัญชี';
const openUser = (r: Row) => `ค้นหาบัญชี ${short(r.target)} แล้วกดเปิดโปรไฟล์`;
const short = (v: any) => {
  const s = String(v ?? '').trim();
  return s.length > 14 ? `${s.slice(0, 6)}…${s.slice(-4)}` : s || '—';
};
const quoteNote = (d: Row) => (d.note ? ` พร้อมกรอกเหตุผล “${String(d.note).slice(0, 80)}”` : '');
const onOff = (v: any) => (v ? 'เปิด' : 'ปิด');

const CONFIG_SPECS: Record<string, { label: string; path: string; button: string; page: string }> = {
  version: { label: 'บันทึกเวอร์ชันแอปและการแจ้งอัปเดต', path: 'การตั้งค่าระบบ › เวอร์ชันแอป', button: 'บันทึกการตั้งค่าเวอร์ชัน', page: 'settings' },
  plusTrial: { label: 'ตั้งช่วงทดลองใช้ Plus', path: 'การตั้งค่าระบบ › ทดลองใช้ Plus', button: 'บันทึกช่วงทดลองใช้', page: 'settings' },
  adminOperations: { label: 'แก้นโยบายการส่งอีเมลและประกาศ', path: 'การตั้งค่าระบบ › ขั้นสูง', button: 'บันทึกนโยบายการส่ง', page: 'settings' },
  remoteConfig: { label: 'เผยแพร่ Remote Config', path: 'การตั้งค่าระบบ › Remote Config', button: 'เผยแพร่ค่าที่ตรวจผ่านแล้ว', page: 'settings' },
  maintenance: { label: 'ตั้งค่าโหมดปิดปรับปรุง', path: 'ภาพรวม & ระบบ › สถานะระบบ & ปิดปรับปรุง', button: 'บันทึกการปิดปรับปรุง', page: 'status' },
  web_system: { label: 'ตั้งค่าระบบเว็บ', path: 'ภาพรวม & ระบบ › สถานะระบบ & ปิดปรับปรุง', button: 'บันทึก', page: 'status' },
  promoVisibility: { label: 'ตั้งการแสดงโปรโมชั่นในแอป', path: 'เนื้อหาในแอป › โปรโมชั่น & QR Plus', button: 'บันทึก', page: 'promotions' },
};

const SPECS: Record<string, Spec> = {
  review: {
    label: 'บันทึกผลตรวจรายงาน', kind: 'reports', icon: Flag, page: 'reports', target: 'report',
    summary: d => `${STATUS_TH[d.before?.status] || d.before?.status || '—'} → ${STATUS_TH[d.after?.status] || d.after?.status || '—'}`,
    steps: (d, r) => [
      'เปิดเมนู “ดูแลความปลอดภัย › รายงานจากผู้ใช้”',
      `เลือกรายงานรหัส ${short(r.target)} จากรายการ`,
      `เลือกสถานะ “${STATUS_TH[d.after?.status] || d.after?.status || '—'}”`,
      d.after?.reviewNote ? `กรอกผลการตรวจสอบ “${String(d.after.reviewNote).slice(0, 80)}”` : 'ไม่ได้กรอกผลการตรวจสอบ',
      'กดปุ่ม “บันทึกผลการตรวจสอบ”',
    ],
  },
  moderateReport: {
    label: 'ดำเนินการกับผู้ถูกรายงาน', kind: 'reports', icon: Flag, page: 'reports', target: 'report',
    summary: d => MODERATION_TH[d.action] || d.action || '',
    steps: (d, r) => [
      'เปิดเมนู “ดูแลความปลอดภัย › รายงานจากผู้ใช้”',
      `เลือกรายงานรหัส ${short(r.target)}`,
      'กรอกผลการตรวจสอบ (ใช้เป็นข้อความเตือนผู้ใช้)',
      `กดปุ่ม “${MODERATION_TH[d.action] || d.action}” ในส่วนรายละเอียดผู้ถูกรายงาน`,
      d.target ? `ระบบดำเนินการกับบัญชี ${short(d.target)}` : 'ระบบบันทึกผลการดำเนินการ',
    ],
  },
  accountStatus: {
    label: 'เปลี่ยนสถานะการระงับบัญชี', kind: 'users', icon: Users, page: 'users', target: 'user',
    summary: d => (d.after?.disabled ? 'ระงับบัญชี' : 'ยกเลิกการระงับ'),
    steps: (d, r) => [`เปิดเมนู “${USERS}”`, openUser(r), 'เปิดแท็บ “สถานะบัญชี & ความปลอดภัย”', `กดปุ่ม “${d.after?.disabled ? 'ระงับบัญชี' : 'ยกเลิกการระงับ'}”${quoteNote(d)}`],
  },
  setAdminRole: {
    label: 'เปลี่ยนสิทธิ์แอดมินของผู้ใช้', kind: 'users', icon: ShieldCheck, page: 'users', target: 'user',
    summary: d => `${d.before?.isAdmin ? 'แอดมิน' : 'ผู้ใช้'} → ${d.after?.isAdmin ? 'แอดมิน' : 'ผู้ใช้'}`,
    steps: (d, r) => [`เปิดเมนู “${USERS}”`, openUser(r), 'เปิดแท็บ “สถานะบัญชี & ความปลอดภัย”', `กดปุ่ม “${d.after?.isAdmin ? 'ให้สิทธิ์แอดมิน' : 'ถอนสิทธิ์แอดมิน'}”${quoteNote(d)}`],
  },
  switchMyRole: {
    label: 'สลับสิทธิ์ของตัวเอง', kind: 'users', icon: ShieldCheck, target: 'user',
    summary: d => `${d.before?.isAdmin ? 'แอดมิน' : 'ผู้ใช้'} → ${d.after?.isAdmin ? 'แอดมิน' : 'ผู้ใช้'}`,
    steps: d => ['กดเมนูบัญชีที่มุมขวาบน', `กด “${d.after?.isAdmin ? 'สลับกลับเป็นสิทธิ์แอดมิน' : 'สลับเป็นสิทธิ์ผู้ใช้ทั่วไป'}”`],
  },
  grantPlus: {
    label: 'มอบสิทธิ์ Plus', kind: 'users', icon: Sparkles, page: 'users', target: 'user',
    summary: d => (d.activeUntil ? `ถึง ${fmtDate(d.activeUntil)}` : ''),
    steps: (d, r) => [`เปิดเมนู “${USERS}”`, openUser(r), 'ในแท็บ “โปรไฟล์เต็ม” ส่วนสมาชิก Plus', `เลือกวันหมดอายุ ${fmtDate(d.activeUntil)}`, `กดปุ่ม “มอบสิทธิ์ Plus”${quoteNote(d)}`],
  },
  revokePlus: {
    label: 'ยกเลิกสิทธิ์ Plus', kind: 'users', icon: Sparkles, page: 'users', target: 'user',
    steps: (d, r) => [`เปิดเมนู “${USERS}”`, openUser(r), 'ในแท็บ “โปรไฟล์เต็ม” ส่วนสมาชิก Plus', `กดปุ่มยกเลิกสิทธิ์ Plus${quoteNote(d)}`],
  },
  setFaceVerification: {
    label: 'ตั้งสถานะยืนยันใบหน้า', kind: 'identity', icon: ShieldCheck, page: 'users', target: 'user',
    summary: d => (d.after?.isFaceVerified ? 'ยืนยันแล้ว' : 'ยกเลิกการยืนยัน'),
    steps: (d, r) => [`เปิดเมนู “${USERS}”`, openUser(r), 'เปิดแท็บ “สถานะบัญชี & ความปลอดภัย”', `กดปุ่ม${d.after?.isFaceVerified ? 'ยืนยันใบหน้าโดยแอดมิน' : 'ยกเลิกการยืนยันใบหน้า'}${quoteNote(d)}`],
  },
  setEmailVerification: {
    label: 'ตั้งสถานะยืนยันอีเมล', kind: 'users', icon: Mail, page: 'users', target: 'user',
    summary: d => (d.after?.emailVerified ? 'ยืนยันแล้ว' : 'ยกเลิกการยืนยัน'),
    steps: (d, r) => [`เปิดเมนู “${USERS}”`, openUser(r), 'เปิดแท็บ “จัดการและส่งอีเมล”', `กดปุ่ม${d.after?.emailVerified ? 'ยืนยันอีเมลแทนผู้ใช้' : 'ยกเลิกการยืนยันอีเมล'}${quoteNote(d)}`],
  },
  updateUserAcademic: {
    label: 'แก้ข้อมูลการศึกษาของผู้ใช้', kind: 'users', icon: Users, page: 'users', target: 'user',
    steps: (d, r) => [`เปิดเมนู “${USERS}”`, openUser(r), 'ในแท็บ “โปรไฟล์เต็ม” แก้ข้อมูลการศึกษา', `แก้ ${Object.keys(d).map(k => FIELD_TH[k] || k).join(', ') || 'ข้อมูล'}`, 'กดปุ่มบันทึก'],
  },
  sendEmail: {
    label: 'ส่งอีเมลถึงผู้ใช้', kind: 'comms', icon: Mail, page: 'users', target: 'user',
    summary: d => [d.kind, d.to].filter(Boolean).join(' → '),
    steps: (d, r) => [`เปิดเมนู “${USERS}”`, openUser(r), 'เปิดแท็บ “จัดการและส่งอีเมล”', `เลือกอีเมลประเภท “${d.kind || '—'}”`, 'กดปุ่มส่งอีเมล', 'ระบบเข้าคิวส่งอีเมล'],
  },
  resendVerificationEmail: {
    label: 'ส่งอีเมลยืนยันซ้ำ', kind: 'comms', icon: Mail, page: 'emails', target: 'user',
    summary: d => d.email || '',
    steps: () => ['เปิดเมนู “ผู้ใช้ & การสื่อสาร › ประวัติส่งอีเมล”', 'เลือกบัญชีที่ยังไม่ยืนยันอีเมล', 'กดปุ่มส่งอีเมลยืนยันซ้ำ'],
  },
  sendNotification: {
    label: 'ส่งแจ้งเตือนถึงผู้ใช้', kind: 'comms', icon: Bell, page: 'notifications', target: 'notification',
    summary: d => `บันทึก ${d.persisted ?? 0} บัญชี · Push ${d.accepted ?? 0}`,
    steps: d => ['เปิดเมนู “ผู้ใช้ & การสื่อสาร › ส่งแจ้งเตือน”', 'กรอกหัวข้อ ข้อความ และเลือกกลุ่มผู้รับ', 'กดปุ่ม “ตรวจผู้รับและสร้างตัวอย่าง”', 'กดปุ่ม “ยืนยันส่งแจ้งเตือน” แล้วยืนยันในกล่องถาม', `ระบบบันทึกประกาศ ${d.persisted ?? 0} บัญชี`],
  },
  previewNotification: {
    label: 'สร้างตัวอย่างแจ้งเตือน', kind: 'comms', icon: Bell, page: 'notifications', target: 'none',
    summary: d => d.title || '',
    steps: d => ['เปิดเมนู “ผู้ใช้ & การสื่อสาร › ส่งแจ้งเตือน”', `กรอกหัวข้อ “${d.title || '—'}” และข้อความ`, `เลือกกลุ่มผู้รับ “${d.audience === 'all' ? 'ผู้ใช้ทั้งหมด' : `เลือกเอง ${Array.isArray(d.uids) ? d.uids.length : 0} บัญชี`}”`, 'กดปุ่ม “ตรวจผู้รับและสร้างตัวอย่าง” (ยังไม่ได้ส่งจริง)'],
  },
  reviewEvidenceViewed: {
    label: 'เปิดดูหลักฐานยืนยันใบหน้า', kind: 'identity', icon: ShieldCheck, page: 'verifications', target: 'user',
    steps: () => ['เปิดเมนู “ดูแลความปลอดภัย › ตรวจทานใบหน้า”', 'เลือกคำขอตรวจทาน', 'กดเปิดดูภาพหลักฐาน (ภาพไม่ถูกเก็บในประวัตินี้)'],
  },
  identityReviewApproved: {
    label: 'อนุมัติการยืนยันใบหน้า', kind: 'identity', icon: ShieldCheck, page: 'verifications', target: 'user',
    steps: d => ['เปิดเมนู “ดูแลความปลอดภัย › ตรวจทานใบหน้า”', 'เลือกคำขอตรวจทานและดูหลักฐาน', `กดปุ่ม “อนุมัติ”${quoteNote(d)}`],
  },
  identityReviewRejected: {
    label: 'ไม่อนุมัติการยืนยันใบหน้า', kind: 'identity', icon: ShieldCheck, page: 'verifications', target: 'user',
    steps: d => ['เปิดเมนู “ดูแลความปลอดภัย › ตรวจทานใบหน้า”', 'เลือกคำขอตรวจทานและดูหลักฐาน', `กดปุ่ม “ไม่อนุมัติ”${quoteNote(d)}`],
  },
  identityAlternativeResolved: {
    label: 'ปิดคำขอยืนยันตัวตนแบบอื่น', kind: 'identity', icon: ShieldCheck, page: 'verifications', target: 'user',
    summary: d => STATUS_TH[d.status] || d.status || '',
    steps: d => ['เปิดเมนู “ดูแลความปลอดภัย › ตรวจทานใบหน้า”', 'เลือกคำขอยืนยันตัวตนแบบอื่น', `ตั้งผลเป็น “${STATUS_TH[d.status] || d.status || '—'}”${quoteNote(d)}`, 'กดบันทึก'],
  },
  createSpot: {
    label: 'เพิ่มสถานที่ใหม่', kind: 'content', icon: MapPin, page: 'spots', target: 'spot',
    summary: d => d.after?.name || '',
    steps: d => ['เปิดเมนู “เนื้อหาในแอป › สถานที่และรูปภาพ”', 'กดปุ่มเพิ่มสถานที่', `กรอกชื่อ “${d.after?.name || '—'}” และข้อมูลสถานที่`, 'กดบันทึก'],
  },
  saveSpot: {
    label: 'แก้ไขสถานที่', kind: 'content', icon: MapPin, page: 'spots', target: 'spot',
    summary: d => d.after?.name || d.before?.name || '',
    steps: (d, r) => {
      const changed = diffRows(d.before, d.after).filter(x => x.changed && !x.path.startsWith('placePhoto.')).map(x => x.label);
      return [
        'เปิดเมนู “เนื้อหาในแอป › สถานที่และรูปภาพ”',
        `เลือกสถานที่ “${d.before?.name || r.target}”`,
        ...(d.after?.placePhoto ? ['อัปโหลดรูปใหม่ (ระบบย่อรูปแล้วเก็บใน R2)'] : []),
        ...(d.removedPhoto && !d.after?.placePhoto ? ['กดลบรูปสถานที่เดิม'] : []),
        ...(changed.length ? [`แก้ ${changed.slice(0, 6).join(', ')}${changed.length > 6 ? ' และอื่น ๆ' : ''}`] : []),
        'กดบันทึก',
      ];
    },
  },
  deleteSpot: {
    label: 'ลบสถานที่', kind: 'content', icon: MapPin, page: 'spots', target: 'spot',
    summary: d => d.before?.name || '',
    steps: d => ['เปิดเมนู “เนื้อหาในแอป › สถานที่และรูปภาพ”', `เลือกสถานที่ “${d.before?.name || '—'}”`, 'กดปุ่มลบ แล้วยืนยันในกล่องถาม'],
  },
  cancelParty: {
    label: 'ยกเลิกตี้', kind: 'content', icon: Sparkles, page: 'parties', target: 'party',
    steps: d => ['เปิดเมนู “เนื้อหาในแอป › ระบบตี้ / นัดพบ”', 'เลือกตี้', `กดปุ่มยกเลิกตี้${quoteNote(d)}`],
  },
  updateFeedback: {
    label: 'อัปเดตบัค/ข้อเสนอแนะ', kind: 'reports', icon: MessageSquareWarning, page: 'feedback', target: 'feedback',
    summary: d => `${STATUS_TH[d.before?.status] || d.before?.status || '—'} → ${STATUS_TH[d.after?.status] || d.after?.status || '—'}`,
    steps: d => ['เปิดเมนู “ดูแลความปลอดภัย › บัคและข้อเสนอแนะ”', 'เลือกรายการ', `เปลี่ยนสถานะเป็น “${STATUS_TH[d.after?.status] || d.after?.status || '—'}”${quoteNote(d)}`, 'กดบันทึก'],
  },
  resetAutoProtect: {
    label: 'รีเซ็ตระบบป้องกันอัตโนมัติ', kind: 'system', icon: Gauge, page: 'status', target: 'none',
    steps: () => ['เปิดเมนู “ภาพรวม & ระบบ › สถานะระบบ & ปิดปรับปรุง”', 'กดปุ่มรีเซ็ตการปิดรับผู้ใช้อัตโนมัติ'],
  },
  deleteIosWaitlist: {
    label: 'ลบรายชื่อรอ iOS', kind: 'comms', icon: Apple, page: 'waitlist', target: 'waitlist',
    steps: () => ['เปิดเมนู “ผู้ใช้ & การสื่อสาร › ลงทะเบียนรอ iOS”', 'เลือกรายชื่อ', 'กดปุ่มลบ แล้วยืนยัน'],
  },
  createPromoCampaign: {
    label: 'สร้างแคมเปญโปรโมชั่น', kind: 'promo', icon: QrCode, page: 'promotions', target: 'campaign',
    summary: d => [d.code, d.plusDays ? `Plus ${d.plusDays} วัน` : ''].filter(Boolean).join(' · '),
    steps: d => ['เปิดเมนู “เนื้อหาในแอป › โปรโมชั่น & QR Plus”', `กรอกโค้ด “${d.code || '—'}” จำนวนวัน Plus ${d.plusDays ?? '—'} สิทธิ์สูงสุด ${d.maxRedemptions ?? 'ไม่จำกัด'}`, `ตั้งแสดงในแอป: ${onOff(d.showInApp)}`, 'กดปุ่มสร้าง QR โปรโมชั่น'],
  },
  updatePromoCampaign: {
    label: 'แก้ไขแคมเปญโปรโมชั่น', kind: 'promo', icon: QrCode, page: 'promotions', target: 'campaign',
    summary: d => d.code || '',
    steps: d => ['เปิดเมนู “เนื้อหาในแอป › โปรโมชั่น & QR Plus”', `เลือกแคมเปญ “${d.code || short(d.campaignId)}”`, 'แก้ค่าที่ต้องการ', 'กดบันทึก'],
  },
  togglePromoCampaign: {
    label: 'เปิด/ปิดแคมเปญโปรโมชั่น', kind: 'promo', icon: QrCode, page: 'promotions', target: 'campaign',
    summary: d => `ใช้งาน: ${onOff(d.active)} · แสดงในแอป: ${onOff(d.showInApp)}`,
    steps: d => ['เปิดเมนู “เนื้อหาในแอป › โปรโมชั่น & QR Plus”', `เลือกแคมเปญ ${short(d.campaignId)}`, `กดสวิตช์ให้เป็น “${d.active ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}”`],
  },
  deletePromoCampaign: {
    label: 'ลบแคมเปญโปรโมชั่น', kind: 'promo', icon: QrCode, page: 'promotions', target: 'campaign',
    steps: d => ['เปิดเมนู “เนื้อหาในแอป › โปรโมชั่น & QR Plus”', `เลือกแคมเปญ ${short(d.campaignId)}`, 'กดปุ่มลบ แล้วยืนยัน'],
  },
};

const specFor = (action: string): Spec => {
  if (SPECS[action]) return SPECS[action];
  if (action.startsWith('save:')) {
    const id = action.slice(5);
    const c = CONFIG_SPECS[id] || { label: `บันทึกการตั้งค่า ${id}`, path: 'การตั้งค่าระบบ', button: 'บันทึก', page: 'settings' };
    return {
      label: c.label, kind: id === 'maintenance' || id === 'web_system' ? 'system' : 'settings', icon: id === 'maintenance' ? Gauge : Settings, page: c.page, target: 'config',
      steps: d => {
        const changed = diffRows(d.before, d.after).filter(x => x.changed).map(x => x.label);
        return [`เปิดเมนู “${c.path}”`, changed.length ? `แก้ ${changed.slice(0, 6).join(', ')}${changed.length > 6 ? ` และอีก ${changed.length - 6} ค่า` : ''}` : 'ไม่ได้เปลี่ยนค่าใด ๆ', `กดปุ่ม “${c.button}”`, 'กด “ตกลง” ในกล่องยืนยันการบันทึกสำหรับผู้ใช้จริง'];
      },
      summary: d => {
        const n = diffRows(d.before, d.after).filter(x => x.changed).length;
        return n ? `เปลี่ยน ${n} ค่า` : 'ไม่มีค่าที่เปลี่ยน';
      },
    };
  }
  return { label: action || 'ไม่ทราบคำสั่ง', kind: 'other', icon: History, target: 'none', steps: () => [`คำสั่ง “${action}” (ยังไม่มีคำอธิบายขั้นตอนสำหรับคำสั่งนี้)`] };
};

const fmtDate = (v: any) => {
  if (v === null || v === undefined || v === '') return '—';
  const d = new Date(typeof v === 'number' || /^\d+$/.test(String(v)) ? Number(v) : v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' });
};
const isDateKey = (k: string) => /(At|Until|Date|Time)$/.test(k) && !/busyTime/i.test(k);
const isImageUrl = (path: string, v: any) =>
  typeof v === 'string' && /^https:\/\//.test(v) &&
  (/\.(png|jpe?g|webp|gif|avif)(\?|#|$)/i.test(v) || /(photo|image|avatar|thumbnail|cover)/i.test(path)) &&
  !/(source|license|store|play|app)Url$/i.test(path);

function flatten(obj: any, prefix = '', out: Record<string, any> = {}, depth = 0): Record<string, any> {
  if (obj === null || obj === undefined || typeof obj !== 'object' || depth > 3) {
    if (prefix) out[prefix] = obj;
    return out;
  }
  if (Array.isArray(obj)) {
    out[prefix] = obj.length && obj.every(x => x === null || typeof x !== 'object') ? obj.join(', ') : JSON.stringify(obj);
    return out;
  }
  const keys = Object.keys(obj);
  if (!keys.length && prefix) out[prefix] = '';
  for (const k of keys) flatten(obj[k], prefix ? `${prefix}.${k}` : k, out, depth + 1);
  return out;
}
type DiffRow = { path: string; label: string; before: any; after: any; changed: boolean; image: boolean };
function diffRows(before: any, after: any): DiffRow[] {
  const b = before && typeof before === 'object' ? flatten(before) : {};
  const a = after && typeof after === 'object' ? flatten(after) : {};
  const keys = Array.from(new Set([...Object.keys(b), ...Object.keys(a)]));
  return keys.filter(k => !/revision$|^modifications$|\.modifications$/.test(k)).map(path => {
    const label = path.split('.').map(p => FIELD_TH[p] || p).join(' › ');
    const bv = b[path], av = a[path];
    return { path, label, before: bv, after: av, changed: JSON.stringify(bv ?? null) !== JSON.stringify(av ?? null), image: isImageUrl(path, bv) || isImageUrl(path, av) };
  });
}
const fmtValue = (path: string, v: any): string => {
  if (v === undefined) return '—';
  if (v === null || v === '') return '(ว่าง)';
  const key = path.split('.').pop() || '';
  if (typeof v === 'boolean') return v ? 'เปิด / ใช่' : 'ปิด / ไม่';
  if (key === 'status' || key === 'decision') return STATUS_TH[v] || String(v);
  if (isDateKey(key) || (typeof v === 'number' && v > 1e12 && v < 1e13)) return fmtDate(v);
  return String(v);
};

/** Normalises both backends: Rust nests before/after/note under `details`, Firebase put them on the row. */
const detailsOf = (r: Row): Row => {
  if (r.details && typeof r.details === 'object' && !Array.isArray(r.details)) return r.details;
  const d: Row = {};
  for (const k of ['before', 'after', 'note', 'moderationAction', 'mediaState', 'notification']) if (r[k] !== undefined) d[k] = r[k];
  if (r.moderationAction && !d.action) d.action = r.moderationAction;
  return d;
};
const noteOf = (d: Row) => d.note || d.after?.reviewNote || '';

const dayLabel = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'ไม่ทราบวันที่';
  const key = (x: Date) => x.toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
  const today = new Date();
  const yesterday = new Date(Date.now() - 864e5);
  if (key(d) === key(today)) return 'วันนี้';
  if (key(d) === key(yesterday)) return 'เมื่อวาน';
  return d.toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' });
};
const timeOnly = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' }) + ' น.';
};

// Looked-up people stay cached for the whole admin session.
const peopleCache = new Map<string, Promise<Row | null>>();

function Person({ uid, role, lookup, onOpenUser }: { uid: string; role: string; lookup: (uid: string) => Promise<Row>; onOpenUser: (uid: string) => void }) {
  const [p, setP] = useState<Row | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    if (!uid) { setP(null); return; }
    if (!peopleCache.has(uid)) peopleCache.set(uid, lookup(uid).then(r => r || null).catch(() => null));
    void peopleCache.get(uid)!.then(r => { if (alive) setP(r); });
    return () => { alive = false; };
  }, [uid, lookup]);
  const name = p?.name || p?.nickname || p?.email || '';
  return <div className="audit-person">
    <span className="audit-avatar" aria-hidden="true">{p?.avatarUrl ? <img src={p.avatarUrl} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <UserIcon size={16} />}</span>
    <span className="audit-person-text">
      <small>{role}</small>
      <strong>{p === undefined ? 'กำลังโหลด…' : name || 'ไม่พบข้อมูลบัญชี'}</strong>
      <code title={uid}>{p?.email && p.email !== name ? p.email : uid}</code>
    </span>
    <button type="button" className="audit-mini" onClick={() => onOpenUser(uid)}>เปิดโปรไฟล์ <ExternalLink size={12} /></button>
  </div>;
}

function ImageCompare({ rows }: { rows: DiffRow[] }) {
  return <div className="audit-images">
    {rows.map(r => <figure key={r.path} className="audit-image-pair">
      <figcaption>{r.label}{r.changed ? '' : ' (ไม่เปลี่ยน)'}</figcaption>
      <div className="audit-image-row">
        <ImageBox label="ก่อน" url={r.before} />
        {r.changed && <><ArrowRight size={18} className="audit-image-arrow" aria-hidden="true" /><ImageBox label="หลัง" url={r.after} /></>}
      </div>
    </figure>)}
  </div>;
}
function ImageBox({ label, url }: { label: string; url: any }) {
  const ok = typeof url === 'string' && url.startsWith('https://');
  return <div className="audit-image-box">
    <span>{label}</span>
    {ok ? <a href={url} target="_blank" rel="noopener noreferrer" title="เปิดรูปเต็มในแท็บใหม่"><img src={url} alt={`รูป${label}`} loading="lazy" referrerPolicy="no-referrer" /></a> : <div className="audit-image-empty"><ImageIcon size={18} aria-hidden="true" />ไม่มีรูป</div>}
  </div>;
}

function AuditEntry({ r, open, onToggle, lookup, onOpenUser, onNavigate }: { r: Row; open: boolean; onToggle: () => void; lookup: (uid: string) => Promise<Row>; onOpenUser: (uid: string) => void; onNavigate: (page: string) => void }) {
  const spec = specFor(String(r.action || ''));
  const d = detailsOf(r);
  const hasDiff = d.before !== undefined || d.after !== undefined;
  const rows = useMemo(() => {
    if (hasDiff) return diffRows(d.before, d.after);
    const rest = Object.fromEntries(Object.entries(d).filter(([k]) => k !== 'note'));
    return diffRows(undefined, rest);
  }, [r]);
  const [showAll, setShowAll] = useState(false);
  const images = rows.filter(x => x.image && !x.path.endsWith('thumbnailUrl'));
  const fields = rows.filter(x => !x.image);
  const visible = hasDiff && !showAll ? fields.filter(x => x.changed) : fields;
  const hiddenCount = fields.length - visible.length;
  const note = noteOf(d);
  const summary = spec.summary?.(d, r) || '';
  const steps = spec.steps(d, r);
  const thumb = images.find(x => x.changed)?.after || images[0]?.after || images[0]?.before;
  const Icon = spec.icon;
  const isUserTarget = spec.target === 'user' && r.target && r.target !== r.actor;
  return <article className={'audit-entry' + (open ? ' open' : '')}>
    <button type="button" className="audit-entry-head" aria-expanded={open} onClick={onToggle}>
      <span className={`audit-icon kind-${spec.kind}`}><Icon size={17} aria-hidden="true" /></span>
      <span className="audit-main">
        <strong>{spec.label}</strong>
        {summary && <span className="audit-summary">{summary}</span>}
        <span className="audit-meta">{timeOnly(r.createdAt)} · โดย <code>{short(r.actor)}</code>{r.target ? <> · เป้าหมาย <code>{short(r.target)}</code></> : null}</span>
      </span>
      {typeof thumb === 'string' && thumb.startsWith('https://') && <img className="audit-thumb" src={thumb} alt="" loading="lazy" referrerPolicy="no-referrer" />}
      {r.state && r.state !== 'completed' && <span className="badge">{r.state}</span>}
      <ChevronDown size={16} className="audit-chevron" aria-hidden="true" />
    </button>
    {open && <div className="audit-body">
      <section className="audit-section">
        <h4><MousePointerClick size={15} aria-hidden="true" /> ขั้นตอนที่แอดมินกด</h4>
        <ol className="audit-steps">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
        <p className="audit-hint">ขั้นตอนสร้างจากประเภทคำสั่งและค่าที่บันทึกไว้ ไม่ได้เป็นการอัดการคลิกจริงทีละครั้ง</p>
      </section>
      <section className="audit-section">
        <h4><Users size={15} aria-hidden="true" /> ผู้เกี่ยวข้อง</h4>
        <div className="audit-people">
          {r.actor && <Person uid={String(r.actor)} role="ผู้ดำเนินการ (แอดมิน)" lookup={lookup} onOpenUser={onOpenUser} />}
          {isUserTarget && <Person uid={String(r.target)} role="บัญชีเป้าหมาย" lookup={lookup} onOpenUser={onOpenUser} />}
          {!isUserTarget && r.target && <div className="audit-person"><span className="audit-avatar" aria-hidden="true"><Icon size={16} /></span><span className="audit-person-text"><small>เป้าหมาย</small><code>{String(r.target)}</code></span></div>}
          {d.target && spec.kind === 'reports' && <Person uid={String(d.target)} role="ผู้ถูกรายงาน" lookup={lookup} onOpenUser={onOpenUser} />}
        </div>
      </section>
      {images.length > 0 && <section className="audit-section">
        <h4><ImageIcon size={15} aria-hidden="true" /> รูปภาพ</h4>
        <ImageCompare rows={images} />
      </section>}
      {note && <section className="audit-section">
        <h4><StickyNote size={15} aria-hidden="true" /> เหตุผล / บันทึกของแอดมิน</h4>
        <blockquote className="audit-note">{String(note)}</blockquote>
      </section>}
      <section className="audit-section">
        <h4><History size={15} aria-hidden="true" /> {hasDiff ? 'ค่าก่อนและหลัง' : 'ข้อมูลที่บันทึก'}</h4>
        {visible.length ? <div className="table-scroll"><table className="audit-diff">
          <thead><tr><th>รายการ</th>{hasDiff && <th>ก่อน</th>}<th>{hasDiff ? 'หลัง' : 'ค่า'}</th></tr></thead>
          <tbody>{visible.map(x => <tr key={x.path} className={x.changed && hasDiff ? 'changed' : ''}>
            <td>{x.label}<small>{x.path}</small></td>
            {hasDiff && <td className="before">{fmtValue(x.path, x.before)}</td>}
            <td className="after">{fmtValue(x.path, x.after)}</td>
          </tr>)}</tbody>
        </table></div> : <p className="muted small">{hasDiff ? 'ไม่มีค่าที่เปลี่ยนแปลง' : 'คำสั่งนี้ไม่ได้บันทึกข้อมูลเพิ่มเติม'}</p>}
        {hasDiff && (hiddenCount > 0 || showAll) && <button type="button" className="audit-mini" onClick={() => setShowAll(v => !v)}>{showAll ? 'ซ่อนค่าที่ไม่เปลี่ยน' : `แสดงค่าที่ไม่เปลี่ยนอีก ${hiddenCount} รายการ`}</button>}
      </section>
      <details className="audit-raw">
        <summary><FileJson size={14} aria-hidden="true" /> ข้อมูลดิบ (JSON)</summary>
        <pre>{JSON.stringify({ id: r.id, action: r.action, actor: r.actor, target: r.target, createdAt: r.createdAt, details: d }, null, 2)}</pre>
      </details>
      {spec.page && <div className="audit-actions"><button type="button" onClick={() => onNavigate(spec.page!)}>ไปที่หน้าที่ทำรายการนี้ <ChevronRight size={14} /></button></div>}
    </div>}
  </article>;
}

export function AdminAuditLog({ rows, cursor, busy, onLoadMore, lookupUser, onOpenUser, onNavigate }: {
  rows: Row[];
  cursor: string | null;
  busy: boolean;
  onLoadMore: () => void;
  lookupUser: (uid: string) => Promise<Row>;
  onOpenUser: (uid: string) => void;
  onNavigate: (page: string) => void;
}) {
  const [query, setQuery] = useState(''), [kind, setKind] = useState<Kind | 'all'>('all'), [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const q = query.trim().toLowerCase();
  const filtered = rows.filter(r => {
    const spec = specFor(String(r.action || ''));
    if (kind !== 'all' && spec.kind !== kind) return false;
    if (!q) return true;
    return [spec.label, r.action, r.target, r.actor, noteOf(detailsOf(r)), spec.summary?.(detailsOf(r), r)].map(v => String(v || '')).join(' ').toLowerCase().includes(q);
  });
  const counts = rows.reduce((m: Row, r) => { const k = specFor(String(r.action || '')).kind; m[k] = (m[k] || 0) + 1; return m; }, {});
  const groups: { day: string; items: Row[] }[] = [];
  for (const r of filtered) {
    const day = dayLabel(r.createdAt);
    if (!groups.length || groups[groups.length - 1].day !== day) groups.push({ day, items: [] });
    groups[groups.length - 1].items.push(r);
  }
  const toggle = (id: string) => setOpenIds(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allOpen = filtered.length > 0 && filtered.every(r => openIds.has(r.id));
  return <section className="panel audit-panel">
    <div className="panel-heading">
      <h2>ประวัติการจัดการ <span className="count">{rows.length}</span></h2>
      <div className="audit-tools">
        <div className="input-icon panel-search"><Search size={15} aria-hidden="true" /><input type="search" aria-label="ค้นหาในประวัติที่โหลด" placeholder="ค้นหาคำสั่ง เป้าหมาย ผู้ดำเนินการ หรือเหตุผล" value={query} onChange={e => setQuery(e.target.value)} /></div>
        <button type="button" disabled={!filtered.length} onClick={() => setOpenIds(allOpen ? new Set() : new Set(filtered.map(r => r.id)))}>{allOpen ? 'ย่อทั้งหมด' : 'ขยายทั้งหมด'}</button>
      </div>
    </div>
    <div className="filter-chips" role="group" aria-label="กรองตามประเภท">
      {KINDS.filter(k => k.id === 'all' || counts[k.id]).map(k => <button type="button" key={k.id} className={'chip' + (kind === k.id ? ' active' : '')} aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>{k.label}<span className="chip-count">{k.id === 'all' ? rows.length : counts[k.id]}</span></button>)}
    </div>
    <p className="small muted">กดรายการเพื่อดูขั้นตอนที่กด ผู้เกี่ยวข้อง รูปภาพก่อน/หลัง และค่าที่เปลี่ยน · โหลดครั้งละ 30 รายการ ตัวกรองใช้กับรายการที่โหลดแล้ว</p>
    {groups.map(g => <div className="audit-day" key={g.day}>
      <h3 className="audit-day-label">{g.day}</h3>
      {g.items.map(r => <AuditEntry key={r.id} r={r} open={openIds.has(r.id)} onToggle={() => toggle(r.id)} lookup={lookupUser} onOpenUser={onOpenUser} onNavigate={onNavigate} />)}
    </div>)}
    {!rows.length && !busy && <div className="empty"><History /><h3>ยังไม่มีการดำเนินการ</h3><p>การแก้ไขจากแอดมินจะถูกบันทึกที่นี่</p></div>}
    {rows.length > 0 && !filtered.length && <div className="empty compact"><History /><h3>ไม่พบรายการที่ตรงกับตัวกรอง</h3><button type="button" onClick={() => { setQuery(''); setKind('all'); }}>ล้างตัวกรอง</button></div>}
    {cursor && <button disabled={busy} onClick={onLoadMore}>โหลดประวัติเพิ่มเติม</button>}
  </section>;
}
