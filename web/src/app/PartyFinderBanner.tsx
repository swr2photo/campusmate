import { useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, Plus, Sparkles, Users } from 'lucide-react';
import campusBg from '../../../src/assets/images/campus/DSC_5070.jpg';
import mascotImg from '../../../assets/mascot/likes-matched.png';

type PartyFinderBannerProps = {
  campusName?: string;
  openCount?: number | null;
  pendingHostedCount?: number;
  onBrowse: () => void;
  onCreate: () => void;
};

const BANNER_ACTION_WIDTH = 84;
const ACTIONS_WIDTH = BANNER_ACTION_WIDTH * 2;

export function PartyFinderBanner({
  onBrowse,
  onCreate,
}: PartyFinderBannerProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [dragOffset, setDragOffset] = useState<number | null>(null);
  const pointerRef = useRef<{
    id: number;
    startX: number;
    startY: number;
    baseOffset: number;
    dragging: boolean;
    moved: boolean;
  } | null>(null);
  const suppressNextClickRef = useRef(false);

  const currentTranslate = dragOffset !== null ? dragOffset : drawerOpen ? -ACTIONS_WIDTH : 0;
  const actionsOpacity = Math.min(1, Math.max(0, Math.abs(currentTranslate) / ACTIONS_WIDTH));

  const clampDrag = (raw: number) => {
    if (raw > 0) return raw * 0.25;
    if (raw < -ACTIONS_WIDTH) return -ACTIONS_WIDTH + (raw + ACTIONS_WIDTH) * 0.25;
    return raw;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button[data-banner-hint="true"]')) return;
    pointerRef.current = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseOffset: drawerOpen ? -ACTIONS_WIDTH : 0,
      dragging: false,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = pointerRef.current;
    if (!state || state.id !== e.pointerId) return;
    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    if (!state.dragging) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        pointerRef.current = null;
        return;
      }
      if (Math.abs(dx) > 8) {
        state.dragging = true;
        state.moved = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore pointer capture errors
        }
      }
    }
    if (state.dragging) {
      setDragOffset(clampDrag(state.baseOffset + dx));
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = pointerRef.current;
    if (!state || state.id !== e.pointerId) return;
    if (state.dragging) {
      const dx = e.clientX - state.startX;
      const finalOffset = clampDrag(state.baseOffset + dx);
      setDrawerOpen(finalOffset < -(ACTIONS_WIDTH * 0.45));
      suppressNextClickRef.current = state.moved;
    }
    setDragOffset(null);
    pointerRef.current = null;
  };

  const handleCardClick = () => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    if (drawerOpen) {
      setDrawerOpen(false);
      return;
    }
    onBrowse();
  };

  return (
    <div
      className="relative w-full overflow-hidden rounded-[24px] border border-black/[0.06] bg-[#14161C] shadow-[0_6px_16px_rgba(0,0,0,0.2)] dark:border-white/[0.08]"
      style={{ aspectRatio: '4 / 1', minHeight: 92, maxHeight: 136 }}
    >
      {/* Hidden swipe actions underneath (100% parity with PartyFinderEntry.js) */}
      <div
        className="absolute bottom-0 right-0 top-0 flex flex-row transition-opacity duration-200"
        style={{ width: ACTIONS_WIDTH, opacity: actionsOpacity }}
      >
        <button
          type="button"
          aria-label="ดูตี้ที่เปิดรับ"
          onClick={() => {
            setDrawerOpen(false);
            onBrowse();
          }}
          className="flex h-full w-[84px] flex-col items-center justify-center gap-1 bg-primary px-1 text-white transition active:opacity-75 hover:brightness-110"
        >
          <ArrowRight size={20} />
          <span className="text-[12px] font-extrabold leading-none">ดูตี้</span>
        </button>

        <button
          type="button"
          aria-label="เปิดตี้ใหม่"
          onClick={() => {
            setDrawerOpen(false);
            onCreate();
          }}
          className="flex h-full w-[84px] flex-col items-center justify-center gap-1 bg-coral px-1 text-white transition active:opacity-75 hover:brightness-110"
        >
          <Plus size={20} />
          <span className="text-[12px] font-extrabold leading-none">เปิดตี้</span>
        </button>
      </div>

      {/* Foreground banner content */}
      <div
        role="button"
        tabIndex={0}
        aria-label="หาตี้ใน ม.อ. กิจกรรม กินข้าว กีฬา ติว คาเฟ่"
        onClick={handleCardClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onBrowse();
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            setDrawerOpen(true);
          } else if (e.key === 'ArrowRight' || e.key === 'Escape') {
            setDrawerOpen(false);
          }
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        className={`absolute inset-0 flex cursor-pointer select-none items-stretch bg-[#14161C] text-left touch-pan-y focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
          dragOffset === null ? 'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]' : ''
        }`}
        style={{ transform: `translateX(${currentTranslate}px)` }}
      >
        {/* Left-bleed campus backdrop (56% width) with exact horizontal gradient fade into #14161C */}
        <div className="pointer-events-none absolute inset-0">
          <img
            src={campusBg}
            alt=""
            draggable={false}
            className="absolute bottom-0 left-0 top-0 h-full w-[56%] object-cover"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, rgba(20, 22, 28, 0) 9.75%, rgba(20, 22, 28, 0.42) 22.75%, rgba(20, 22, 28, 0.90) 33.8%, #14161C 45.5%)',
            }}
          />
        </div>

        {/* Mascot container on the left (aspectRatio 4/3, full height) */}
        <div className="relative h-full shrink-0" style={{ aspectRatio: '4 / 3' }}>
          <img
            src={mascotImg}
            alt="เพื่อนร่วมตี้ CampusMate"
            draggable={false}
            className="absolute inset-[6px] size-[calc(100%-12px)] object-contain"
          />
        </div>

        {/* Center copy matching app layout & typography verbatim */}
        <div className="relative flex min-w-0 flex-1 flex-col justify-center py-2 pl-3 pr-1 sm:pl-4">
          <div className="flex items-center gap-[6px]">
            <h2
              className="truncate text-[16px] font-extrabold text-white sm:text-[17px]"
              style={{ textShadow: '0 1px 3px rgba(0,0,0,0.35)' }}
            >
              หาตี้ใน ม.อ.
            </h2>
            <Sparkles size={14} className="shrink-0 fill-[#F59E0B] text-[#F59E0B]" />
          </div>

          <p
            className="mt-[2px] truncate text-[12.5px] leading-[18px] text-[#E2E8F0] sm:text-[13px]"
            style={{ textShadow: '0 1px 3px rgba(0,0,0,0.35)' }}
          >
            กินข้าว · กีฬา · ติว · คาเฟ่
          </p>

          <div className="mt-[6px] inline-flex items-center gap-1 self-start rounded-full bg-white/[0.14] px-2 py-[2.5px]">
            <Users size={12} className="shrink-0 text-[#6EE7B7]" />
            <span className="text-[11px] font-extrabold leading-tight text-[#6EE7B7]">
              เปิดรับเพื่อนร่วมตี้
            </span>
          </div>
        </div>

        {/* Right chevron hint button (slides open swipe options on click as well) */}
        <button
          type="button"
          data-banner-hint="true"
          aria-label={drawerOpen ? 'ซ่อนตัวเลือก' : 'แสดงตัวเลือก ดูตี้ และ เปิดตี้'}
          onClick={(e) => {
            e.stopPropagation();
            setDrawerOpen((prev) => !prev);
          }}
          className="relative flex shrink-0 items-center justify-center px-[10px] text-white/80 opacity-60 transition hover:opacity-100"
        >
          <ChevronLeft
            size={14}
            className={`transition-transform duration-200 ${drawerOpen ? 'rotate-180' : ''}`}
          />
        </button>
      </div>
    </div>
  );
}
