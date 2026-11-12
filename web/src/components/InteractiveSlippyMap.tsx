import React, { useRef, useState, useEffect, useCallback } from 'react';
import { Plus, Minus, Compass, Layers, MapPin } from 'lucide-react';

export interface SlippyMapMarker {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  emoji?: string;
  category?: string;
  categoryLabel?: string;
  photoUrl?: string;
  isDiscovered?: boolean;
}

interface InteractiveSlippyMapProps {
  centerLat?: number;
  centerLng?: number;
  initialZoom?: number;
  height?: number;
  markers?: SlippyMapMarker[];
  selectedId?: string | null;
  activePin?: { lat: number; lng: number; label?: string } | null;
  onSelectMarker?: (marker: SlippyMapMarker) => void;
  onMapClick?: (lat: number, lng: number) => void;
}

type TileStyle = 'voyager' | 'osm' | 'satellite';

const TILE_SIZE = 256;

function lng2tileX(lon: number, zoom: number): number {
  return ((lon + 180) / 360) * Math.pow(2, zoom);
}

function lat2tileY(lat: number, zoom: number): number {
  const rad = (lat * Math.PI) / 180;
  return (
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) *
    Math.pow(2, zoom)
  );
}

function tileX2lng(x: number, zoom: number): number {
  return (x / Math.pow(2, zoom)) * 360 - 180;
}

function tileY2lat(y: number, zoom: number): number {
  const n = Math.PI - (2 * Math.PI * y) / Math.pow(2, zoom);
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

function getTileUrl(style: TileStyle, z: number, x: number, y: number): string {
  const maxTile = Math.pow(2, z);
  const wrappedX = ((x % maxTile) + maxTile) % maxTile;
  if (style === 'satellite') {
    return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${wrappedX}`;
  }
  if (style === 'osm') {
    const sub = ['a', 'b', 'c'][Math.abs(wrappedX + y) % 3];
    return `https://${sub}.tile.openstreetmap.org/${z}/${wrappedX}/${y}.png`;
  }
  // Carto's public basemaps now return an "API KEY REQUIRED" watermark, so the
  // default street layer comes from Esri, which the hosting CSP already allows.
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${wrappedX}`;
}

export function InteractiveSlippyMap({
  centerLat = 7.0086,
  centerLng = 100.4984,
  initialZoom = 16,
  height = 420,
  markers = [],
  selectedId = null,
  activePin = null,
  onSelectMarker,
  onMapClick,
}: InteractiveSlippyMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 800, height });
  const [zoom, setZoom] = useState(initialZoom);
  const [center, setCenter] = useState({ lat: centerLat, lng: centerLng });
  const [tileStyle, setTileStyle] = useState<TileStyle>('voyager');
  const [hoveredMarker, setHoveredMarker] = useState<SlippyMapMarker | null>(null);

  const dragState = useRef<{
    dragging: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    startTileX: number;
    startTileY: number;
  }>({
    dragging: false,
    moved: false,
    startX: 0,
    startY: 0,
    startTileX: 0,
    startTileY: 0,
  });

  useEffect(() => {
    if (Number.isFinite(centerLat) && Number.isFinite(centerLng)) {
      setCenter({ lat: centerLat, lng: centerLng });
    }
  }, [centerLat, centerLng]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        setSize({ width: rect.width, height });
      }
    };
    updateSize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateSize) : null;
    ro?.observe(el);
    window.addEventListener('resize', updateSize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, [height]);

  const centerTileX = lng2tileX(center.lng, zoom);
  const centerTileY = lat2tileY(center.lat, zoom);

  const latLngToPixel = useCallback(
    (lat: number, lng: number) => {
      const tx = lng2tileX(lng, zoom);
      const ty = lat2tileY(lat, zoom);
      return {
        x: size.width / 2 + (tx - centerTileX) * TILE_SIZE,
        y: size.height / 2 + (ty - centerTileY) * TILE_SIZE,
      };
    },
    [centerTileX, centerTileY, size.height, size.width, zoom],
  );

  const pixelToLatLng = useCallback(
    (px: number, py: number) => {
      const tx = centerTileX + (px - size.width / 2) / TILE_SIZE;
      const ty = centerTileY + (py - size.height / 2) / TILE_SIZE;
      return {
        lat: tileY2lat(ty, zoom),
        lng: tileX2lng(tx, zoom),
      };
    },
    [centerTileX, centerTileY, size.height, size.width, zoom],
  );

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    dragState.current = {
      dragging: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      startTileX: centerTileX,
      startTileY: centerTileY,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragState.current.dragging) return;
    const dx = e.clientX - dragState.current.startX;
    const dy = e.clientY - dragState.current.startY;
    if (Math.hypot(dx, dy) > 4) {
      dragState.current.moved = true;
    }
    const nextTileX = dragState.current.startTileX - dx / TILE_SIZE;
    const nextTileY = dragState.current.startTileY - dy / TILE_SIZE;
    setCenter({
      lat: Math.max(-85, Math.min(85, tileY2lat(nextTileY, zoom))),
      lng: Math.max(-180, Math.min(180, tileX2lng(nextTileX, zoom))),
    });
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragState.current.dragging) return;
    const wasMoved = dragState.current.moved;
    dragState.current.dragging = false;
    if (!wasMoved && onMapClick && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const coords = pixelToLatLng(px, py);
      onMapClick(coords.lat, coords.lng);
    }
  };

  // Compute visible tiles
  const halfCols = Math.ceil(size.width / TILE_SIZE / 2) + 1;
  const halfRows = Math.ceil(size.height / TILE_SIZE / 2) + 1;
  const baseTileX = Math.floor(centerTileX);
  const baseTileY = Math.floor(centerTileY);
  const maxTile = Math.pow(2, zoom);

  const tiles: Array<{ key: string; url: string; left: number; top: number }> = [];
  for (let dx = -halfCols; dx <= halfCols; dx++) {
    for (let dy = -halfRows; dy <= halfRows; dy++) {
      const tx = baseTileX + dx;
      const ty = baseTileY + dy;
      if (ty < 0 || ty >= maxTile) continue;
      const left = size.width / 2 + (tx - centerTileX) * TILE_SIZE;
      const top = size.height / 2 + (ty - centerTileY) * TILE_SIZE;
      tiles.push({
        key: `${tileStyle}-${zoom}-${tx}-${ty}`,
        url: getTileUrl(tileStyle, zoom, tx, ty),
        left: Math.round(left),
        top: Math.round(top),
      });
    }
  }

  return (
    <div
      ref={containerRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={() => {
        dragState.current.dragging = false;
      }}
      style={{
        position: 'relative',
        width: '100%',
        height,
        borderRadius: 16,
        overflow: 'hidden',
        background: '#f8fafc',
        border: '1px solid #cbd5e1',
        cursor: dragState.current.dragging ? 'grabbing' : onMapClick ? 'crosshair' : 'grab',
        userSelect: 'none',
      }}
    >
      {/* Map Tiles */}
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
        {tiles.map((t) => (
          <img
            key={t.key}
            src={t.url}
            alt=""
            draggable={false}
            style={{
              position: 'absolute',
              left: t.left,
              top: t.top,
              width: TILE_SIZE,
              height: TILE_SIZE,
              display: 'block',
              pointerEvents: 'none',
            }}
          />
        ))}
      </div>

      {/* Markers */}
      {markers.map((m) => {
        if (!Number.isFinite(m.latitude) || !Number.isFinite(m.longitude)) return null;
        const pos = latLngToPixel(m.latitude, m.longitude);
        if (pos.x < -60 || pos.x > size.width + 60 || pos.y < -60 || pos.y > size.height + 60) {
          return null;
        }
        const isSelected = selectedId === m.id;
        const isHovered = hoveredMarker?.id === m.id;
        const badgeBg = m.isDiscovered
          ? '#0ea5e9'
          : isSelected
            ? '#f59e0b'
            : m.photoUrl
              ? '#10b981'
              : '#6366f1';

        return (
          <div
            key={m.id}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onSelectMarker?.(m);
            }}
            onMouseEnter={() => setHoveredMarker(m)}
            onMouseLeave={() => setHoveredMarker((prev) => (prev?.id === m.id ? null : prev))}
            style={{
              position: 'absolute',
              left: pos.x,
              top: pos.y,
              transform: 'translate(-50%, -100%)',
              zIndex: isSelected ? 40 : isHovered ? 35 : m.isDiscovered ? 20 : 25,
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
            }}
          >
            {(isHovered || isSelected) && (
              <div
                style={{
                  marginBottom: 6,
                  padding: '6px 10px',
                  borderRadius: 10,
                  background: '#ffffff',
                  color: '#0f172a',
                  fontSize: 12,
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  boxShadow: '0 8px 24px rgba(15, 23, 42, 0.16)',
                  border: `2px solid ${badgeBg}`,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  pointerEvents: 'none',
                }}
              >
                {m.photoUrl && (
                  <img
                    src={m.photoUrl}
                    alt=""
                    style={{ width: 28, height: 28, borderRadius: 6, objectFit: 'cover' }}
                  />
                )}
                <div>
                  <div style={{ color: '#0f172a', fontWeight: 700 }}>{m.name}</div>
                  <div style={{ fontSize: 10, color: '#64748b', fontWeight: 500 }}>
                    {m.isDiscovered ? '📡 ดึงจากแผนที่ (คลิกเพื่อนำเข้า)' : m.categoryLabel || m.category || 'คลิกเพื่อแก้ไข'}
                  </div>
                </div>
              </div>
            )}

            <div
              style={{
                width: isSelected ? 38 : 32,
                height: isSelected ? 38 : 32,
                borderRadius: '50%',
                background: badgeBg,
                border: isSelected ? '3px solid #ffffff' : '2px solid rgba(255,255,255,0.92)',
                boxShadow: '0 4px 12px rgba(0,0,0,0.38)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: isSelected ? 18 : 15,
                transition: 'transform 0.15s ease',
                transform: isHovered || isSelected ? 'scale(1.14)' : 'scale(1)',
              }}
            >
              {m.emoji || '📍'}
            </div>
            <div
              style={{
                width: 0,
                height: 0,
                borderLeft: '5px solid transparent',
                borderRight: '5px solid transparent',
                borderTop: `7px solid ${badgeBg}`,
                marginTop: -1,
              }}
            />
          </div>
        );
      })}

      {/* Active Clicked Pin */}
      {activePin && Number.isFinite(activePin.lat) && Number.isFinite(activePin.lng) && (() => {
        const pos = latLngToPixel(activePin.lat, activePin.lng);
        return (
          <div
            style={{
              position: 'absolute',
              left: pos.x,
              top: pos.y,
              transform: 'translate(-50%, -100%)',
              zIndex: 50,
              pointerEvents: 'none',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
            }}
          >
            <div
              style={{
                marginBottom: 4,
                padding: '3px 8px',
                borderRadius: 999,
                background: '#ef4444',
                color: '#fff',
                fontSize: 11,
                fontWeight: 700,
                whiteSpace: 'nowrap',
                boxShadow: '0 4px 12px rgba(239,68,68,0.45)',
              }}
            >
              {activePin.label || `${activePin.lat.toFixed(5)}, ${activePin.lng.toFixed(5)}`}
            </div>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: '50%',
                background: '#ef4444',
                border: '3px solid #fff',
                boxShadow: '0 6px 16px rgba(239,68,68,0.6)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
              }}
            >
              <MapPin size={18} />
            </div>
          </div>
        );
      })()}

      {/* Top Left Layer Switcher */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          top: 12,
          left: 12,
          zIndex: 60,
          display: 'flex',
          gap: 6,
          background: 'rgba(255, 255, 255, 0.94)',
          backdropFilter: 'blur(8px)',
          padding: 4,
          borderRadius: 10,
          border: '1px solid #cbd5e1',
          boxShadow: '0 4px 12px rgba(15, 23, 42, 0.1)',
        }}
      >
        {(
          [
            { id: 'voyager', label: '🗺️ แผนที่คมชัด' },
            { id: 'osm', label: '🏛️ อาคารในมอ (OSM)' },
            { id: 'satellite', label: '🛰️ ดาวเทียม' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setTileStyle(tab.id)}
            style={{
              padding: '5px 10px',
              fontSize: 12,
              fontWeight: 600,
              borderRadius: 7,
              border: 'none',
              cursor: 'pointer',
              background: tileStyle === tab.id ? '#0284c7' : 'transparent',
              color: tileStyle === tab.id ? '#ffffff' : '#334155',
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Top Right Zoom & Reset Controls */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          top: 12,
          right: 12,
          zIndex: 60,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}
      >
        <button
          type="button"
          title="ซูมเข้า"
          onClick={() => setZoom((z) => Math.min(19, z + 1))}
          style={{
            width: 34,
            height: 34,
            borderRadius: 8,
            border: '1px solid #cbd5e1',
            background: 'rgba(255, 255, 255, 0.94)',
            color: '#0f172a',
            boxShadow: '0 2px 8px rgba(15, 23, 42, 0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <Plus size={16} />
        </button>
        <button
          type="button"
          title="ซูมออก"
          onClick={() => setZoom((z) => Math.max(13, z - 1))}
          style={{
            width: 34,
            height: 34,
            borderRadius: 8,
            border: '1px solid #cbd5e1',
            background: 'rgba(255, 255, 255, 0.94)',
            color: '#0f172a',
            boxShadow: '0 2px 8px rgba(15, 23, 42, 0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <Minus size={16} />
        </button>
        <button
          type="button"
          title="กลับไปจุดกึ่งกลางมหาวิทยาลัยที่เลือก"
          onClick={() => {
            setCenter({ lat: centerLat, lng: centerLng });
            setZoom(initialZoom);
          }}
          style={{
            width: 34,
            height: 34,
            borderRadius: 8,
            border: '1px solid #cbd5e1',
            background: 'rgba(255, 255, 255, 0.94)',
            color: '#0284c7',
            boxShadow: '0 2px 8px rgba(15, 23, 42, 0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <Compass size={16} />
        </button>
      </div>

      {/* Bottom Help Bar */}
      <div
        style={{
          position: 'absolute',
          bottom: 8,
          left: 12,
          right: 12,
          zIndex: 55,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          pointerEvents: 'none',
          fontSize: 11,
          color: '#0f172a',
          fontWeight: 500,
          background: 'rgba(255, 255, 255, 0.9)',
          border: '1px solid #cbd5e1',
          backdropFilter: 'blur(6px)',
          padding: '5px 12px',
          borderRadius: 8,
        }}
      >
        <span>
          {onMapClick
            ? '💡 คลิกบนแผนที่เพื่อดึงชื่อสถานที่และพิกัดจากแผนที่โดยตรง · ลากเพื่อเลื่อนแผนที่'
            : 'ลากเพื่อเลื่อนแผนที่ · แตะหมุดเพื่อดูสถานที่'}
        </span>
        <span style={{ color: '#475569' }}>
          Zoom {zoom} · {tileStyle === 'osm' ? '© OpenStreetMap' : '© Esri'}
        </span>
      </div>
    </div>
  );
}
