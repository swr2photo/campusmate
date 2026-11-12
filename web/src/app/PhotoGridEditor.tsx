import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Loader2, Plus, Star, X } from 'lucide-react';
import { profileImageUrl } from './shared';

/** Main photo + up to 8 gallery photos, the same 3×3 grid as the phone app. */
export const PHOTO_SLOTS = 9;
const LONG_PRESS_MS = 260;
const MOUSE_DRAG_PX = 6;

type DragState = {
  raw: string;
  from: number; // gallery index
  target: number; // gallery index, or -1 for the main slot
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
};

/**
 * Photo editor in the style of the phone app: drag a gallery photo to a new
 * slot (press and hold on touch), drop it on the main slot to make it the main
 * photo, or drop image files from the computer onto the grid to add them.
 */
export function PhotoGridEditor({
  avatar,
  gallery,
  busy,
  canPromote,
  onAdd,
  onRemove,
  onReorder,
  onPromote,
}: {
  /** Display URL of the main photo. */
  avatar?: string;
  /** Raw gallery entries in their saved order (main photo excluded). */
  gallery: string[];
  busy: boolean;
  /** A new main photo is allowed only after face verification. */
  canPromote: boolean;
  onAdd: (files: File[]) => void;
  onRemove: (raw: string) => void;
  onReorder: (next: string[]) => void;
  onPromote: (raw: string) => void;
}) {
  const gridRef = useRef<HTMLDivElement>(null);
  const slotRefs = useRef<(HTMLDivElement | null)[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [fileOver, setFileOver] = useState(false);
  const pending = useRef<{ raw: string; from: number; pointerId: number; x: number; y: number; timer?: number; touch: boolean; el: HTMLElement } | null>(null);
  const dragRef = useRef<DragState | null>(null);
  dragRef.current = drag;

  const capacity = PHOTO_SLOTS - 1 - gallery.length;

  // Touch: once a drag starts, stop the page from scrolling under the finger.
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const block = (event: TouchEvent) => {
      if (dragRef.current) event.preventDefault();
    };
    grid.addEventListener('touchmove', block, { passive: false });
    return () => grid.removeEventListener('touchmove', block);
  }, []);

  function slotUnder(x: number, y: number): number | null {
    for (let i = 0; i < slotRefs.current.length; i += 1) {
      const rect = slotRefs.current[i]?.getBoundingClientRect();
      if (rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return i;
    }
    return null;
  }

  function startDrag(x: number, y: number) {
    const p = pending.current;
    if (!p) return;
    const rect = p.el.getBoundingClientRect();
    setDrag({
      raw: p.raw,
      from: p.from,
      target: p.from,
      x,
      y,
      offsetX: x - rect.left,
      offsetY: y - rect.top,
      width: rect.width,
      height: rect.height,
    });
    navigator.vibrate?.(10);
  }

  function onPointerDown(event: ReactPointerEvent<HTMLElement>, raw: string, from: number) {
    if (busy || (event.pointerType === 'mouse' && event.button !== 0)) return;
    if ((event.target as HTMLElement).closest('button')) return;
    const el = event.currentTarget;
    const touch = event.pointerType !== 'mouse';
    pending.current = { raw, from, pointerId: event.pointerId, x: event.clientX, y: event.clientY, touch, el };
    try {
      el.setPointerCapture(event.pointerId);
    } catch {
      // Dragging still works without capture.
    }
    if (touch) {
      pending.current.timer = window.setTimeout(() => {
        const p = pending.current;
        if (p) startDrag(p.x, p.y);
      }, LONG_PRESS_MS);
    }
  }

  function onPointerMove(event: ReactPointerEvent<HTMLElement>) {
    const p = pending.current;
    if (!p || p.pointerId !== event.pointerId) return;
    const current = dragRef.current;
    if (!current) {
      const moved = Math.hypot(event.clientX - p.x, event.clientY - p.y);
      if (p.touch) {
        // Moving before the hold completes means the person is scrolling.
        if (moved > 8) cancelPending();
        return;
      }
      if (moved < MOUSE_DRAG_PX) return;
      startDrag(event.clientX, event.clientY);
      return;
    }
    const slot = slotUnder(event.clientX, event.clientY);
    let target = current.target;
    if (slot === 0) target = canPromote ? -1 : 0;
    else if (slot !== null) target = Math.min(slot - 1, gallery.length - 1);
    setDrag({ ...current, x: event.clientX, y: event.clientY, target });
  }

  function cancelPending() {
    const p = pending.current;
    if (p?.timer) window.clearTimeout(p.timer);
    pending.current = null;
  }

  function onPointerUp(event: ReactPointerEvent<HTMLElement>) {
    const p = pending.current;
    if (!p || p.pointerId !== event.pointerId) return;
    cancelPending();
    const current = dragRef.current;
    setDrag(null);
    if (!current) return;
    if (current.target === -1) {
      onPromote(current.raw);
      return;
    }
    if (current.target !== current.from) onReorder(moveItem(gallery, current.from, current.target));
  }

  function onPointerCancel() {
    cancelPending();
    setDrag(null);
  }

  function onTileKey(event: KeyboardEvent<HTMLElement>, from: number) {
    const step = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : 0;
    if (!step || busy) return;
    event.preventDefault();
    const to = from + step;
    if (to < 0 || to >= gallery.length) return;
    onReorder(moveItem(gallery, from, to));
  }

  function addFiles(list: FileList | null) {
    const files = Array.from(list ?? []).filter((file) => file.type.startsWith('image/')).slice(0, Math.max(0, capacity));
    if (files.length) onAdd(files);
  }

  function onDragOver(event: DragEvent<HTMLDivElement>) {
    if (!Array.from(event.dataTransfer.types).includes('Files') || capacity <= 0) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setFileOver(true);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    if (!Array.from(event.dataTransfer.types).includes('Files')) return;
    event.preventDefault();
    setFileOver(false);
    if (!busy) addFiles(event.dataTransfer.files);
  }

  // The order shown while dragging: the dragged photo already in its new slot.
  const shown = drag && drag.target >= 0 ? moveItem(gallery, drag.from, drag.target) : gallery;

  return (
    <div>
      <div
        ref={gridRef}
        onDragOver={onDragOver}
        onDragLeave={() => setFileOver(false)}
        onDrop={onDrop}
        className={`grid grid-cols-3 gap-2.5 rounded-[22px] transition ${fileOver ? 'bg-primary/5 ring-2 ring-primary ring-offset-4 ring-offset-background' : ''}`}
      >
        {Array.from({ length: PHOTO_SLOTS }, (_, slot) => {
          // Slot 0 is the main photo; slots 1–8 hold the gallery.
          if (slot === 0) {
            const promoteHover = drag?.target === -1;
            return (
              <div
                key="main"
                ref={(el) => {
                  slotRefs.current[0] = el;
                }}
                className={`relative aspect-[3/4] overflow-hidden rounded-2xl ${
                  avatar ? 'bg-muted ring-2 ring-primary' : 'border-2 border-dashed border-primary/60 bg-card'
                } ${promoteHover ? 'ring-4 ring-amber' : ''}`}
              >
                {avatar ? (
                  <img src={avatar} alt="รูปหลัก" draggable={false} className="size-full select-none object-cover" />
                ) : (
                  <div className="grid size-full place-items-center text-xs font-bold text-primary">รูปหลัก</div>
                )}
                <span className="absolute left-1.5 top-1.5 rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-white shadow">รูปหลัก</span>
                {drag && canPromote && (
                  <div className={`absolute inset-0 grid place-items-center bg-black/45 p-2 text-center text-[11px] font-bold text-white transition ${promoteHover ? 'opacity-100' : 'opacity-70'}`}>
                    วางที่นี่เพื่อตั้งเป็นรูปหลัก
                  </div>
                )}
              </div>
            );
          }
          const index = slot - 1;
          const raw = shown[index];
          if (!raw) {
            const first = index === gallery.length;
            return (
              <div
                key={`empty-${slot}`}
                ref={(el) => {
                  slotRefs.current[slot] = el;
                }}
                className="aspect-[3/4]"
              >
                <button
                  type="button"
                  disabled={busy || capacity <= 0}
                  onClick={() => fileRef.current?.click()}
                  aria-label={`เพิ่มรูปที่ ${slot + 1}`}
                  className={`relative grid size-full place-items-center rounded-2xl border-2 border-dashed bg-card transition hover:border-primary/60 disabled:cursor-not-allowed ${
                    first ? 'border-primary/40' : 'border-border'
                  }`}
                >
                  {first ? (
                    <span className="flex flex-col items-center gap-1.5 text-xs font-bold text-muted-foreground">
                      <span className="grid size-9 place-items-center rounded-full bg-primary text-white shadow">
                        {busy ? <Loader2 size={18} className="animate-spin" /> : <Plus size={18} />}
                      </span>
                      {busy ? 'กำลังบันทึก…' : 'เพิ่มรูป'}
                    </span>
                  ) : (
                    <span className="grid size-7 place-items-center rounded-full bg-secondary text-secondary-foreground">
                      <Plus size={15} />
                    </span>
                  )}
                </button>
              </div>
            );
          }
          const from = gallery.indexOf(raw);
          const isDragged = drag?.raw === raw;
          const display = profileImageUrl(raw);
          return (
            <div
              key={raw}
              ref={(el) => {
                slotRefs.current[slot] = el;
              }}
              tabIndex={0}
              role="button"
              aria-roledescription="รูปที่ลากได้"
              aria-label={`รูปที่ ${slot + 1} · ลากหรือกดลูกศรเพื่อย้ายตำแหน่ง`}
              onPointerDown={(e) => onPointerDown(e, raw, from)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerCancel}
              onKeyDown={(e) => onTileKey(e, from)}
              onContextMenu={(e) => e.preventDefault()}
              style={{ touchAction: 'pan-y', WebkitTouchCallout: 'none' }}
              className={`group relative aspect-[3/4] cursor-grab select-none overflow-hidden rounded-2xl bg-muted outline-none transition-[opacity,box-shadow] focus-visible:ring-2 focus-visible:ring-primary ${
                isDragged ? 'opacity-30 ring-2 ring-dashed ring-primary' : ''
              }`}
            >
              {display && <img src={display} alt="" draggable={false} className="pointer-events-none size-full object-cover" />}
              <span className="absolute left-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-black/60 text-[11px] font-black text-white">
                {slot + 1}
              </span>
              <button
                type="button"
                aria-label={`ลบรูปที่ ${slot + 1}`}
                disabled={busy}
                onClick={() => onRemove(raw)}
                className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-black/55 text-white backdrop-blur transition hover:bg-black/75 disabled:opacity-50"
              >
                <X size={14} />
              </button>
              {canPromote && (
                <button
                  type="button"
                  title="ตั้งเป็นรูปหลัก"
                  aria-label={`ตั้งรูปที่ ${slot + 1} เป็นรูปหลัก`}
                  disabled={busy}
                  onClick={() => onPromote(raw)}
                  className="absolute bottom-1.5 right-1.5 grid size-7 place-items-center rounded-full bg-black/55 text-white backdrop-blur transition hover:bg-amber disabled:opacity-50"
                >
                  <Star size={14} />
                </button>
              )}
            </div>
          );
        })}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          addFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* The photo following the pointer, with its number like the app */}
      {drag && (
        <div
          aria-hidden
          className="pointer-events-none fixed z-[70] overflow-hidden rounded-2xl shadow-2xl ring-2 ring-white"
          style={{
            left: drag.x - drag.offsetX,
            top: drag.y - drag.offsetY,
            width: drag.width,
            height: drag.height,
            transform: 'rotate(-3deg) scale(1.06)',
          }}
        >
          <img src={profileImageUrl(drag.raw)} alt="" className="size-full object-cover" />
          <span className="absolute left-2 top-2 grid size-10 place-items-center rounded-full bg-black/80 text-xl font-black text-white">
            {drag.target === -1 ? 1 : drag.target + 2}
          </span>
        </div>
      )}
    </div>
  );
}

function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, item);
  return next;
}
