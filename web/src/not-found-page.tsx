import { useMemo, type CSSProperties } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Compass,
  FileText,
  Globe,
  Home,
  Search,
  Shield,
  Sparkles,
} from 'lucide-react';
import { BrandMark } from '@/components/brand-shell';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { formatDisplayPath, suggestRouteForPath } from '@/lib/not-found-routes.mjs';
import { LEGAL_CONTACT } from '../../src/content/legalDocuments.js';
import { LostScene } from './not-found/LostScene';
import './not-found/not-found.css';

const QUICK_LINKS = [
  {
    href: '/',
    title: 'หน้าหลัก',
    subtitle: 'แนะนำฟีเจอร์และดาวน์โหลดแอป',
    icon: Home,
    tint: 'bg-[#e8f1ff] text-[#2869c7] dark:bg-[#2869c7]/20 dark:text-[#7cb8ff]',
  },
  {
    href: '/app',
    title: 'เว็บแอป CampusMate',
    subtitle: 'เข้าสู่ระบบและใช้งานผ่านเบราว์เซอร์',
    icon: Globe,
    tint: 'bg-[#e8f8f1] text-[#0e7a57] dark:bg-[#18a878]/20 dark:text-[#45d1a1]',
  },
  {
    href: '/privacy',
    title: 'นโยบายความเป็นส่วนตัว',
    subtitle: 'การคุ้มครองข้อมูลส่วนบุคคล (PDPA)',
    icon: Shield,
    tint: 'bg-[#fff1ea] text-[#c2582f] dark:bg-[#ff9f7a]/20 dark:text-[#ffb597]',
  },
  {
    href: '/terms',
    title: 'เงื่อนไขการให้บริการ',
    subtitle: 'ข้อตกลงการใช้งานชุมชน CampusMate',
    icon: FileText,
    tint: 'bg-[#f3edff] text-[#6b46c1] dark:bg-[#8b6cf0]/20 dark:text-[#b9a4ff]',
  },
];

const delay = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties;

export function NotFoundPage() {
  const rawPathname = typeof window !== 'undefined' ? window.location.pathname : '/';
  const displayPath = useMemo(() => formatDisplayPath(rawPathname, 48), [rawPathname]);
  const suggestion = useMemo(() => suggestRouteForPath(rawPathname), [rawPathname]);
  const canGoBack = typeof window !== 'undefined' && window.history.length > 1;

  return (
    <div className="relative min-h-svh overflow-hidden bg-background">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="nf-blob nf-blob--a" />
        <div className="nf-blob nf-blob--b" />
        <div className="nf-blob nf-blob--c" />
        <div className="nf-dots" />
      </div>

      <header className="relative border-b border-border/60 bg-background/60 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-2xl items-center gap-3 px-5">
          <a
            href="/"
            className="flex min-w-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/30"
          >
            <BrandMark size={34} />
            <span className="min-w-0">
              <span className="block text-sm font-bold tracking-tight">CampusMate</span>
              <span className="block truncate text-xs text-muted-foreground">หน้าเว็บไม่พร้อมใช้งาน</span>
            </span>
          </a>
          <span className="ml-auto inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground">
            <Compass className="nf-compass size-3.5" aria-hidden />
            404 Not Found
          </span>
        </div>
      </header>

      <main className="relative mx-auto max-w-2xl px-5 pb-12 pt-6 sm:pt-10">
        <LostScene />

        <div className="mt-5 text-center">
          <p className="nf-rise text-xs font-semibold tracking-[0.14em] text-primary" style={delay(420)}>
            HTTP 404 · หลงทางในแคมปัส
          </p>
          <h1 className="nf-rise mt-2 text-3xl font-bold tracking-tight sm:text-4xl" style={delay(500)}>
            ไม่พบหน้าที่คุณกำลังค้นหา
          </h1>
          <p
            className="nf-rise mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted-foreground"
            style={delay(580)}
          >
            ลิงก์นี้อาจพิมพ์ไม่ถูกต้อง ถูกย้ายตำแหน่ง หรือไม่มีอยู่ในระบบของ CampusMate
            เลือกเส้นทางด้านล่างเพื่อกลับไปใช้งานต่อได้ทันที
          </p>
          <div className="nf-rise mt-4 flex justify-center" style={delay(660)}>
            <span
              title={displayPath}
              className="inline-flex max-w-full items-center gap-2 rounded-full border border-border/80 bg-card/80 py-1.5 pl-3 pr-1.5 font-mono text-xs text-muted-foreground shadow-sm backdrop-blur"
            >
              <Search className="nf-search size-3.5 shrink-0 text-primary" aria-hidden />
              <span className="truncate">{displayPath}</span>
              <span className="nf-tag-pop shrink-0 rounded-full bg-destructive/12 px-2 py-0.5 font-sans text-[11px] font-semibold text-destructive">
                ไม่พบ
              </span>
            </span>
          </div>
        </div>

        {suggestion ? (
          <div className="nf-rise nf-sheen mt-7 rounded-[1.4rem] p-px shadow-sm" style={delay(760)}>
            <div className="flex flex-col gap-3 rounded-[calc(1.4rem-1px)] bg-card/95 p-4 backdrop-blur sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary/12 text-primary">
                  <Sparkles className="nf-sparkle-spin size-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold tracking-wide text-primary">คุณอาจหมายถึงหน้านี้</p>
                  <p className="mt-0.5 text-sm font-bold text-foreground">
                    {suggestion.label}{' '}
                    <span className="font-mono text-xs font-semibold text-muted-foreground">({suggestion.path})</span>
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{suggestion.description}</p>
                </div>
              </div>
              <Button asChild size="sm" className="nf-shine group w-full shrink-0 rounded-full px-4 sm:w-auto">
                <a href={suggestion.path}>
                  ไปเลย
                  <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
                </a>
              </Button>
            </div>
          </div>
        ) : null}

        <div className="nf-rise mt-6 flex flex-wrap justify-center gap-2.5" style={delay(840)}>
          <Button asChild size="lg" className="nf-shine group min-w-40 flex-1 sm:flex-none">
            <a href="/">
              <Home className="size-4 transition-transform group-hover:-translate-y-0.5" aria-hidden />
              กลับหน้าหลัก
            </a>
          </Button>
          <Button asChild variant="outline" size="lg" className="group min-w-40 flex-1 bg-card/70 backdrop-blur sm:flex-none">
            <a href="/app">
              <Globe className="size-4 transition-transform duration-500 group-hover:rotate-180" aria-hidden />
              เปิดเว็บแอป
            </a>
          </Button>
          {canGoBack ? (
            <Button
              type="button"
              variant="ghost"
              size="lg"
              className="group w-full sm:w-auto"
              onClick={() => window.history.back()}
            >
              <ArrowLeft className="size-4 transition-transform group-hover:-translate-x-1" aria-hidden />
              ย้อนกลับ
            </Button>
          ) : null}
        </div>

        <section className="mt-9" aria-labelledby="nf-quick-links">
          <p
            id="nf-quick-links"
            className="nf-rise mb-3 text-center text-xs font-semibold tracking-wide text-muted-foreground"
            style={delay(920)}
          >
            หน้าที่ใช้งานบ่อย
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {QUICK_LINKS.map((item, index) => {
              const Icon = item.icon;
              return (
                <a
                  key={item.href}
                  href={item.href}
                  style={delay(980 + index * 70)}
                  className="nf-rise group flex items-center gap-3 rounded-2xl border border-border/70 bg-card/75 p-3 shadow-sm backdrop-blur transition-[transform,box-shadow,border-color] duration-300 hover:-translate-y-1 hover:border-primary/30 hover:shadow-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/30"
                >
                  <span
                    className={`flex size-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110 ${item.tint}`}
                  >
                    <Icon className="size-[18px]" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-foreground">{item.title}</span>
                    <span className="block text-xs leading-snug text-muted-foreground">{item.subtitle}</span>
                  </span>
                  <ArrowRight
                    className="size-4 shrink-0 -translate-x-1 text-muted-foreground opacity-0 transition-all duration-300 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100"
                    aria-hidden
                  />
                </a>
              );
            })}
          </div>
        </section>

        <div
          className="nf-rise mt-8 rounded-2xl bg-muted/60 px-4 py-3 text-center text-xs leading-relaxed text-muted-foreground"
          style={delay(1260)}
        >
          หากพบลิงก์เสียจากหน้าเว็บหรืออีเมลของ CampusMate สามารถแจ้งทีมงานได้ที่{' '}
          <a
            href={`mailto:${LEGAL_CONTACT.supportEmail}?subject=CampusMate%20Broken%20Link`}
            className="font-semibold text-foreground underline underline-offset-4"
          >
            {LEGAL_CONTACT.supportEmail}
          </a>
        </div>
        <Separator className="mt-8" />
        <nav
          aria-label="ลิงก์ช่วยเหลือ"
          className="mt-4 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-muted-foreground"
        >
          <a href="/" className="hover:text-foreground">หน้าแรก</a>
          <a href="/privacy" className="hover:text-foreground">นโยบายความเป็นส่วนตัว</a>
          <a href="/terms" className="hover:text-foreground">เงื่อนไขการให้บริการ</a>
        </nav>
      </main>
    </div>
  );
}
