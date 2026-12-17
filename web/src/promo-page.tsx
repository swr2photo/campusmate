import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  Gift,
  Globe,
  QrCode,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { HostedShell } from '@/components/brand-shell';
import { IosWaitlistModal, PLAY_STORE_URL } from './landing/ios-waitlist';
import {
  decodePublicCampusQrPreview,
  extractPromoTokenFromSearch,
  savePendingPromo,
} from './app/promo-rules.mjs';

function hasWebSession() {
  try {
    return Boolean(JSON.parse(localStorage.getItem('campusmate_web_session') || 'null')?.accessToken);
  } catch {
    return false;
  }
}

export function PromoHandoffPage() {
  const [waitlistOpen, setWaitlistOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const token = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return extractPromoTokenFromSearch(window.location.search);
  }, []);

  const preview = useMemo(
    () => (token ? decodePublicCampusQrPreview(token) : null),
    [token],
  );

  const [signedInOnWeb] = useState(() => hasWebSession());

  const { isAndroid, isIos } = useMemo(() => {
    if (typeof navigator === 'undefined') return { isAndroid: false, isIos: false };
    const ua = navigator.userAgent || '';
    const android = /android/i.test(ua);
    const ios =
      /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    return { isAndroid: android, isIos: ios };
  }, []);

  useEffect(() => {
    if (token) {
      savePendingPromo(token);
    }
  }, [token]);

  const encodedToken = token ? encodeURIComponent(token) : '';
  const webAppUrl = token ? `/app?promo=${encodedToken}` : '/app';
  const customSchemeUrl = token
    ? `campusmate://promotions?promo=${encodedToken}`
    : 'campusmate://promotions';
  const androidAppHref = `intent://promotions${
    token ? `?promo=${encodedToken}` : ''
  }#Intent;scheme=campusmate;package=com.campusmate.app;S.browser_fallback_url=${encodeURIComponent(
    PLAY_STORE_URL,
  )};end`;
  const openInAppHref = isAndroid ? androidAppHref : customSchemeUrl;

  const copyCode = async () => {
    const valueToCopy = preview?.code || token;
    if (!valueToCopy || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(valueToCopy);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const isReferral = preview?.kind === 'ref';

  return (
    <>
      <HostedShell
        eyebrow={token ? (isReferral ? 'คำเชิญเพื่อน CampusMate' : 'โปรโมชั่นพิเศษ Plus') : 'โปรโมชั่น CampusMate'}
        title={token ? 'รับสิทธิ์ CampusMate Plus' : 'เปิดใช้งาน CampusMate'}
        subtitle="โปรโมชั่น & ชวนเพื่อน"
        badgeText="QR เฉพาะ CampusMate"
        description={
          token
            ? isReferral
              ? 'เพื่อนส่งคำเชิญ CampusMate ให้คุณ เลือกเปิดในแอปมือถือ ใช้งานผ่านเว็บแอป หรือดาวน์โหลดแอปได้ทันที โค้ดจะถูกเก็บไว้ให้อัตโนมัติแม้เพิ่งสมัครใหม่'
              : 'พบคิวอาร์โปรโมชั่น CampusMate Plus เลือกเปิดในแอปมือถือหรือใช้งานผ่านเว็บแอปเพื่อรับสิทธิ์ได้ทันที'
            : 'ไม่พบโค้ดโปรโมชั่นในลิงก์นี้ คุณสามารถเข้าใช้งานผ่านเว็บแอปหรือดาวน์โหลดแอปมือถือได้เลย'
        }
        footer={
          <>
            รหัสโปรโมชั่นและคำเชิญจะถูกตรวจสอบความถูกต้องกับเซิร์ฟเวอร์เมื่อคุณกดยืนยันในแอปหรือเว็บแอป
            <br />
            หากยังไม่เคยสมัคร สามารถยืนยันด้วยอีเมลมหาวิทยาลัย (@*.ac.th) และรับสิทธิ์ได้ในขั้นตอนสร้างโปรไฟล์
          </>
        }
      >
        <Card className="mt-7 overflow-hidden border-border/80 shadow-sm">
          <CardHeader className="bg-[linear-gradient(135deg,color-mix(in_oklab,var(--primary)_11%,transparent),color-mix(in_oklab,#f59e0b_9%,transparent))] pb-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1 text-xs font-bold text-primary">
                {isReferral ? <Gift className="size-3.5" /> : <Sparkles className="size-3.5" />}
                {token
                  ? isReferral
                    ? 'คำเชิญเพื่อน · ทดลอง Plus ฟรี 1 วัน'
                    : 'บัตรโปรโมชั่น CampusMate Plus'
                  : 'CampusMate App & Web'}
              </span>
              {preview?.code ? (
                <button
                  type="button"
                  onClick={() => void copyCode()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/85 px-3 py-1 font-mono text-xs font-bold tracking-wider text-foreground transition hover:bg-muted"
                >
                  {copiedCode ? (
                    <Check className="size-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="size-3.5 text-muted-foreground" />
                  )}
                  {copiedCode ? 'คัดลอกโค้ดแล้ว' : preview.code}
                </button>
              ) : null}
            </div>
            <CardTitle className="mt-3 text-lg">
              {token ? 'เลือกช่องทางเปิดรับสิทธิ์ของคุณ' : 'เลือกช่องทางเข้าใช้งาน CampusMate'}
            </CardTitle>
            <CardDescription>
              {isAndroid
                ? 'หากติดตั้งแอป Android ไว้แล้ว สามารถกดเปิดในแอปได้ทันที หรือกดรับสิทธิ์บนเว็บแอปได้เลย'
                : isIos
                ? 'บน iPhone / iPad สามารถกดเปิดผ่านเว็บแอปเพื่อใช้งานและรับสิทธิ์ได้ทันที หรือเปิดในแอปหากติดตั้งไว้แล้ว'
                : 'ใช้งานผ่านเว็บแอปได้ทันทีบนเบราว์เซอร์นี้ หรือสแกน/ดาวน์โหลดแอปมือถือ'}
            </CardDescription>
          </CardHeader>

          <CardContent className="grid gap-3 pt-5">
            {isAndroid ? (
              <>
                <Button asChild size="lg" className="h-12 w-full justify-between px-4 text-sm font-bold">
                  <a href={openInAppHref}>
                    <span className="inline-flex items-center gap-2">
                      <Smartphone className="size-4" />
                      เปิดในแอป CampusMate (Android)
                    </span>
                    <ArrowRight className="size-4" />
                  </a>
                </Button>
                <Button
                  asChild
                  variant="secondary"
                  size="lg"
                  className="h-12 w-full justify-between px-4 text-sm font-bold"
                >
                  <a href={webAppUrl}>
                    <span className="inline-flex items-center gap-2">
                      <Globe className="size-4" />
                      {signedInOnWeb
                        ? 'เปิดเว็บแอปเพื่อรับสิทธิ์ทันที'
                        : 'ใช้งาน / สมัครผ่านเว็บแอปทันที'}
                    </span>
                    <ArrowRight className="size-4" />
                  </a>
                </Button>
              </>
            ) : (
              <>
                <Button asChild size="lg" className="h-12 w-full justify-between px-4 text-sm font-bold">
                  <a href={webAppUrl}>
                    <span className="inline-flex items-center gap-2">
                      <Globe className="size-4" />
                      {signedInOnWeb
                        ? 'เปิดเว็บแอปเพื่อรับสิทธิ์ทันที'
                        : 'เข้าใช้งาน / สมัครผ่านเว็บแอปทันที'}
                    </span>
                    <ArrowRight className="size-4" />
                  </a>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  size="lg"
                  className="h-11 w-full justify-between px-4 text-sm font-semibold"
                >
                  <a href={openInAppHref}>
                    <span className="inline-flex items-center gap-2">
                      <Smartphone className="size-4" />
                      เปิดในแอป CampusMate (ถ้าติดตั้งไว้แล้ว)
                    </span>
                    <ArrowRight className="size-4" />
                  </a>
                </Button>
              </>
            )}

            <div className="mt-2 rounded-2xl border border-border/80 bg-muted/40 p-4">
              <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                <Download className="size-3.5 text-primary" />
                <span>ยังไม่มีแอปมือถือ? ดาวน์โหลด CampusMate</span>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <Button asChild variant="outline" className="h-10 justify-between px-3 text-xs font-bold">
                  <a href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer">
                    <span>Google Play (Android)</span>
                    <ExternalLink className="size-3.5 opacity-70" />
                  </a>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setWaitlistOpen(true)}
                  className="h-10 justify-between px-3 text-xs font-bold"
                >
                  <span>iPhone / iPad (รอ iOS)</span>
                  <QrCode className="size-3.5 opacity-70" />
                </Button>
              </div>
              <p className="mt-2.5 text-[11px] leading-relaxed text-muted-foreground">
                เคล็ดลับ: ถ้าติดตั้งแอป Android ใหม่จาก Google Play สามารถกดปุ่มคัดลอกรหัส{' '}
                <strong className="font-mono text-foreground">{preview?.code || 'PROMO'}</strong>{' '}
                ไปวางในเมนู <strong>โปรโมชั่นพิเศษ</strong> หรือกลับมาแตะลิงก์นี้ซ้ำได้ทันที
              </p>
            </div>
          </CardContent>
        </Card>
      </HostedShell>

      <IosWaitlistModal open={waitlistOpen} onClose={() => setWaitlistOpen(false)} />
    </>
  );
}
