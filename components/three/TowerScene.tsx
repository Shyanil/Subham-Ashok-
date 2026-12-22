'use client';

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import { Suspense, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { DepthPlane, clampCenter, type DepthState } from './DepthPlane';
import { HOTSPOTS, SCENES, VIEWS, ZOOM_MAX, ZOOM_MIN, type UV, type ViewId } from './towerData';

type Props = {
  night: boolean;
  view: ViewId;
  spot: string | null;
  /** Target zoom (1 = the render fills the frame). */
  zoom: number;
  onSpot: (id: string | null) => void;
  /** Pinch / ctrl + wheel asks the parent for a new zoom. */
  onZoom: (zoom: number) => void;
  paused?: boolean;
  onReady: () => void;
};

const LABELS: { title: string; note: string; day: UV; night: UV }[] = [
  { title: 'Block B', note: 'B + G + 11', day: [0.5, 0.2], night: [0.52, 0.17] },
  { title: 'Block A', note: 'G + 6', day: [0.61, 0.62], night: [0.4, 0.56] },
];

/** Shared between the R3F frame loop and the DOM overlay without re-rendering React. */
type Live = {
  state: DepthState;
  goal: { center: [UV, UV]; zoom: number; mix: number };
};

const ease = (dt: number, speed: number) => 1 - Math.exp(-Math.min(dt, 0.1) * speed);

const approach = (value: number, goal: number, factor: number) => Math.abs(goal - value) < 0.001 ? goal : value + (goal - value) * factor;

function Scene({ live, onFrame, onReady }: { live: React.RefObject<Live>; onFrame: (covers: [number, number][]) => void; onReady: () => void }) {
  const [dayMap, dayDepth, nightMap, nightDepth] = useTexture([SCENES.day.src, SCENES.day.depth, SCENES.night.src, SCENES.night.depth]);
  const state = useRef<DepthState>(live.current.state);
  const invalidate = useThree((s) => s.invalidate);
  const frames = useRef(0);

  useFrame((_, dt) => {
    const l = live.current;
    const s = l.state;
    const k = ease(dt, 5.5);
    let moving = false;
    for (const i of [0, 1] as const) {
      s.center[i] = [approach(s.center[i][0], l.goal.center[i][0], k), approach(s.center[i][1], l.goal.center[i][1], k)];
      moving ||= s.center[i][0] !== l.goal.center[i][0] || s.center[i][1] !== l.goal.center[i][1];
    }
    s.zoom = approach(s.zoom, l.goal.zoom, k);
    s.mix = approach(s.mix, l.goal.mix, ease(dt, 4.5));
    moving ||= s.zoom !== l.goal.zoom || s.mix !== l.goal.mix;
    // Keep the poster until a frame with the loaded textures has been drawn.
    if (frames.current < 2) {
      frames.current++;
      if (frames.current === 2) onReady();
      else invalidate();
    }
    // Demand rendering stops completely once the camera and lighting settle.
    if (moving) invalidate();
  }, -1);

  return (
    <DepthPlane
      layers={[
        { map: dayMap, depth: dayDepth },
        { map: nightMap, depth: nightDepth },
      ]}
      state={state}
      onFrame={onFrame}
    />
  );
}

/**
 * Site tour: dragging pans the aerial renders and their markers together. Day / Night
 * cross-dissolves between the two renders; views and amenities glide the frame to a point.
 */
export default function TowerScene({ night, view, spot, zoom, onSpot, onZoom, paused = false, onReady }: Props) {
  const v = VIEWS[0];
  const live = useRef<Live>({
    state: { center: [v.day, v.night], zoom, pointer: [0, 0], mix: night ? 1 : 0, strength: 0 },
    goal: { center: [v.day, v.night], zoom: v.zoom, mix: night ? 1 : 0 },
  });
  const invalidate = useRef<(() => void) | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const markers = useRef<(HTMLElement | null)[]>([]);
  const labels = useRef<(HTMLElement | null)[]>([]);
  const coversRef = useRef<[number, number][]>([[1, 1], [1, 1]]);
  const dragFrom = useRef<{ x: number; y: number; centers: [UV, UV] } | null>(null);

  useEffect(() => {
    const h = HOTSPOTS.find((x) => x.id === spot);
    const target = VIEWS.find((x) => x.id === view) ?? VIEWS[0];
    const l = live.current;
    l.goal = { center: h ? [h.day, h.night] : [target.day, target.night], zoom, mix: night ? 1 : 0 };
    invalidate.current?.();
  }, [view, spot, night, zoom]);
  useEffect(() => {
    if (!paused) invalidate.current?.();
  }, [paused]);

  // Trackpad pinch arrives as ctrl + wheel; plain wheel keeps scrolling the page.
  const zoomRef = useRef(zoom);
  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      onZoom(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoomRef.current * Math.exp(-e.deltaY * 0.01))));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [onZoom]);

  // Project image UVs to screen % so the DOM markers ride on the scene.
  const onFrame = (covers: [number, number][]) => {
    coversRef.current = covers;
    const s = live.current.state;
    const which = s.mix > 0.5 ? 1 : 0;
    const fade = Math.abs(s.mix - 0.5) * 2;
    const W = box.current?.clientWidth ?? 0;
    // Read layout before writing any marker styles to avoid a forced reflow per label.
    const labelHalves = labels.current.map((label) => label && W ? (label.offsetWidth / 2 + 8) / W : 0);
    const c = clampCenter(s.center[which], covers[which], s.zoom);
    const place = (el: HTMLElement | null, uv: UV, half = 0) => {
      if (!el) return;
      const x = ((uv[0] - c[0]) * s.zoom) / covers[which][0] + 0.5;
      const y = ((uv[1] - c[1]) * s.zoom) / covers[which][1] + 0.5;
      const inside = x > 0.03 && x < 0.97 && y > 0.06 && y < 0.94;
      // Labels are wide: clamp their centre so they never spill past the frame edge.
      el.style.left = `${(half ? Math.min(1 - half, Math.max(half, x)) : x) * 100}%`;
      el.style.top = `${y * 100}%`;
      el.style.opacity = inside ? String(fade) : '0';
      el.style.visibility = inside && fade > 0.05 ? 'visible' : 'hidden';
      if (el instanceof HTMLButtonElement) el.tabIndex = inside && fade > 0.05 ? 0 : -1;
    };
    HOTSPOTS.forEach((h, i) => {
      const marker = markers.current[i];
      place(marker, which ? h.night : h.day);
      if (marker && (s.zoom < 1.3 || (which === 1 && h.nightVisible === false))) {
        marker.style.opacity = '0';
        marker.style.visibility = 'hidden';
        marker.tabIndex = -1;
      }
    });
    LABELS.forEach((lb, i) => place(labels.current[i], which ? lb.night : lb.day, labelHalves[i]));
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    dragFrom.current = { x: e.clientX, y: e.clientY, centers: live.current.state.center.map((c) => [...c]) as [UV, UV] };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const from = dragFrom.current;
    if (!from) return;
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    const l = live.current;
    l.goal.center = from.centers.map((center, i) => clampCenter([
      center[0] - ((e.clientX - from.x) / r.width) * coversRef.current[i][0] / l.state.zoom,
      center[1] - ((e.clientY - from.y) / r.height) * coversRef.current[i][1] / l.state.zoom,
    ], coversRef.current[i], l.state.zoom)) as [UV, UV];
    invalidate.current?.();
  };
  const endDrag = () => {
    dragFrom.current = null;
  };

  return (
    <div
      ref={box}
      className="absolute inset-0 cursor-grab touch-pan-y select-none active:cursor-grabbing"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <Canvas
        frameloop={paused ? 'never' : 'demand'}
        dpr={[1, 1.25]}
        gl={{ antialias: false, powerPreference: 'default' }}
        onCreated={(state) => { invalidate.current = state.invalidate; }}
        aria-label="Interactive 3D depth view of Subham Ashok Heights"
        role="img"
      >
        <color attach="background" args={['#120605']} />
        <Suspense fallback={null}>
          <Scene live={live} onFrame={onFrame} onReady={onReady} />
        </Suspense>
      </Canvas>

      {/* Soft vignette keeps the overlay controls legible on bright renders. */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_45%,transparent_55%,rgba(18,6,5,.55))]" aria-hidden="true" />

      {LABELS.map((lb, i) => (
        <div key={lb.title} ref={(el) => { labels.current[i] = el; }} className="pointer-events-none absolute -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-full bg-white/95 px-2.5 py-1 text-center opacity-0 sm:px-3 sm:py-1.5 shadow-lg ring-1 ring-black/5 transition-opacity duration-300" aria-hidden="true">
          <p className="font-serif text-[14px] leading-none text-ink sm:text-[16px]">{lb.title}</p>
          <p className="mt-0.5 text-[10px] font-semibold text-muted sm:text-[11px]">{lb.note}</p>
        </div>
      ))}

      {HOTSPOTS.map((h, i) => (
        <button
          key={h.id}
          ref={(el) => { markers.current[i] = el; }}
          type="button"
          tabIndex={-1}
          aria-label={`${h.marker}: ${h.name}`}
          title={h.name}
          onClick={() => onSpot(spot === h.id ? null : h.id)}
          className={`absolute grid size-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 text-[11px] sm:text-[12px] font-bold opacity-0 shadow-[0_6px_18px_rgba(0,0,0,.35)] transition-[transform,background-color,opacity] duration-300 hover:scale-110 sm:size-9 ${
            spot === h.id ? 'scale-110 border-white bg-brand text-white' : 'border-brand bg-white text-brand'
          }`}
        >
          {spot === h.id && <span className="absolute inset-0 animate-pulse-ring rounded-full bg-white" aria-hidden="true" />}
          <span className="relative">{h.marker}</span>
        </button>
      ))}
    </div>
  );
}
