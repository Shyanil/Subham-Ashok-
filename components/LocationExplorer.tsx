'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  setWorkerUrl,
  type GeoJSONSource,
  type LngLatBoundsLike,
  type Map as MapInstance,
  type Marker as MapMarker,
  type StyleSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  LANDMARK_CATEGORIES,
  landmarksData,
  PROJECT_ORIGIN,
  type LandmarkFilterCategory,
  type LandmarkItem,
} from '@/content/landmarksData';
import { PinIcon } from './icons';
import {
  ARCHITECTURAL_STYLE_URL,
  buildArchitecturalStyle,
  buildHybridSatelliteStyle,
  buildRouteData,
  ensureCustomLayers,
  slicePolylineByProgress,
  MASTERPLAN_PERSPECTIVE,
  type MapStyleMode,
} from './neighbourhood/mapStyle';
import {
  createLandmarkPinElement,
  createProjectOriginElement,
  setLandmarkPinFocusState,
} from './neighbourhood/MarkerElements';
import { LandmarkPreviewCard } from './neighbourhood/LandmarkPreviewCard';

const MIN_ZOOM = 11.5;
const MAX_ZOOM = 18.5;
const OVERVIEW_BOUNDS: LngLatBoundsLike = [
  [91.712, 26.104],
  [91.819, 26.124],
];
const [projectLongitude, projectLatitude] = PROJECT_ORIGIN.coordinates;
const PROJECT_DIRECTIONS_URL = `https://www.google.com/maps/dir/?api=1&destination=${projectLatitude},${projectLongitude}&travelmode=driving`;

type MarkerEntry = { marker: MapMarker; item: LandmarkItem };

export function LocationExplorer() {
  const sectionRef = useRef<HTMLElement>(null);
  const mapWrapperRef = useRef<HTMLDivElement>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapInstance | null>(null);
  const compassRef = useRef<HTMLDivElement>(null);
  const originMarkerRef = useRef<MapMarker | null>(null);
  const landmarkMarkersRef = useRef<globalThis.Map<string, MarkerEntry>>(new globalThis.Map());
  const routeRafRef = useRef<number | null>(null);
  const routeDataRef = useRef(buildRouteData(null));

  const [started, setStarted] = useState(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [activeCategory, setActiveCategory] = useState<LandmarkFilterCategory>('All');
  const [selectedLandmark, setSelectedLandmark] = useState<LandmarkItem | null>(null);
  const [mapStyleMode, setMapStyleMode] = useState<MapStyleMode>('architectural');
  const [zoom, setZoom] = useState(14.0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const selectedRef = useRef<LandmarkItem | null>(null);
  const mapStyleModeRef = useRef<MapStyleMode>('architectural');
  selectedRef.current = selectedLandmark;
  mapStyleModeRef.current = mapStyleMode;

  const visibleLandmarks = useMemo(
    () =>
      activeCategory === 'All'
        ? landmarksData
        : landmarksData.filter((item) => item.category === activeCategory),
    [activeCategory],
  );

  const prefersReducedMotion = () =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const cancelRouteAnimation = useCallback(() => {
    if (routeRafRef.current !== null) {
      window.cancelAnimationFrame(routeRafRef.current);
      routeRafRef.current = null;
    }
  }, []);

  const setRouteData = useCallback((data: ReturnType<typeof buildRouteData>) => {
    routeDataRef.current = data;
    const source = mapRef.current?.getSource('route-source') as GeoJSONSource | undefined;
    source?.setData(data);
  }, []);

  const animateRouteLine = useCallback(
    (landmark: LandmarkItem) => {
      cancelRouteAnimation();
      const coords = landmark.routeCoordinates;
      if (coords.length < 2 || prefersReducedMotion()) {
        setRouteData(buildRouteData(landmark));
        return;
      }

      const durationMs = 820;
      const startTime = performance.now();
      setRouteData(buildRouteData(null));

      const tick = (now: number) => {
        const elapsed = now - startTime;
        const t = Math.min(1, elapsed / durationMs);
        const eased = 1 - Math.pow(1 - t, 3);
        setRouteData(buildRouteData(landmark, slicePolylineByProgress(coords, eased)));
        if (t < 1) {
          routeRafRef.current = window.requestAnimationFrame(tick);
        } else {
          routeRafRef.current = null;
        }
      };

      routeRafRef.current = window.requestAnimationFrame(tick);
    },
    [cancelRouteAnimation, setRouteData],
  );

  const setDimOpacity = useCallback((focusActive: boolean) => {
    const current = mapRef.current;
    if (!current || !current.getLayer('focus-dim-layer')) return;
    current.setPaintProperty('focus-dim-layer', 'fill-opacity', focusActive ? 0.58 : 0);
  }, []);

  const fitOverviewCamera = useCallback(() => {
    const current = mapRef.current;
    if (!current) return;
    const isDesktop = current.getContainer().clientWidth >= 768;
    current.fitBounds(OVERVIEW_BOUNDS, {
      padding: isDesktop ? { top: 90, bottom: 100, left: 72, right: 72 } : { top: 100, bottom: 96, left: 32, right: 32 },
      ...MASTERPLAN_PERSPECTIVE,
      maxZoom: 14.5,
      duration: prefersReducedMotion() ? 0 : 800,
    });
  }, []);

  const exitFocusMode = useCallback(
    (resetCamera = false) => {
      cancelRouteAnimation();
      setSelectedLandmark(null);
      setRouteData(buildRouteData(null));
      setDimOpacity(false);
      if (resetCamera) {
        fitOverviewCamera();
      }
    },
    [cancelRouteAnimation, fitOverviewCamera, setDimOpacity, setRouteData],
  );

  const selectLandmark = useCallback(
    (landmark: LandmarkItem) => {
      const current = mapRef.current;
      if (!current) return;

      setSelectedLandmark(landmark);
      setDimOpacity(true);
      animateRouteLine(landmark);

      const bounds = new LngLatBounds(
        PROJECT_ORIGIN.coordinates,
        PROJECT_ORIGIN.coordinates,
      );
      bounds.extend(landmark.coordinates);
      for (const pt of landmark.routeCoordinates) {
        bounds.extend(pt);
      }

      const isDesktop = current.getContainer().clientWidth >= 768;
      current.fitBounds(bounds, {
        padding: isDesktop
          ? { top: 96, bottom: 104, left: 90, right: 356 }
          : { top: 100, bottom: 380, left: 40, right: 40 },
        ...MASTERPLAN_PERSPECTIVE,
        maxZoom: 16.4,
        duration: prefersReducedMotion() ? 0 : 1100,
      });
    },
    [animateRouteLine, setDimOpacity],
  );

  // Lazy-start MapLibre when the section approaches the viewport
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setStarted(true);
        observer.disconnect();
      },
      { rootMargin: '320px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Initialize MapLibre GL JS
  useEffect(() => {
    if (!started || !mapContainerRef.current) return;
    let cancelled = false;
    let instance: MapInstance | undefined;

    const loadTimeout = window.setTimeout(() => setStatus('error'), 25000);

    setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href);

    const current = new MapLibreMap({
      container: mapContainerRef.current,
      style: ARCHITECTURAL_STYLE_URL,
      center: PROJECT_ORIGIN.overviewCenter,
      zoom: 14.0,
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
      ...MASTERPLAN_PERSPECTIVE,
      maxPitch: 65,
      cooperativeGestures: true,
      attributionControl: { compact: true },
      transformStyle: (_previous: StyleSpecification | undefined, next: StyleSpecification) =>
        mapStyleModeRef.current === 'hybrid'
          ? buildHybridSatelliteStyle(next)
          : buildArchitecturalStyle(next),
    });

    instance = current;
    mapRef.current = current;

    const handleZoom = () => {
      setZoom(Number(current.getZoom().toFixed(2)));
    };
    current.on('zoom', handleZoom);
    current.on('rotate', () => {
      if (compassRef.current) {
        compassRef.current.style.transform = `rotate(${-current.getBearing()}deg)`;
      }
    });

    current.on('click', () => {
      if (selectedRef.current) {
        exitFocusMode(true);
      }
    });

    const syncCustomLayersOnStyle = () => {
      if (cancelled) return;
      ensureCustomLayers(current, {
        focusActive: Boolean(selectedRef.current),
        routeData: routeDataRef.current,
      });
    };

    current.on('style.load', syncCustomLayersOnStyle);

    current.once('load', () => {
      if (cancelled) return;
      window.clearTimeout(loadTimeout);
      syncCustomLayersOnStyle();

      const originEl = createProjectOriginElement(() => {
        exitFocusMode(false);
        current.flyTo({
          center: PROJECT_ORIGIN.coordinates,
          zoom: 16.6,
          ...MASTERPLAN_PERSPECTIVE,
          duration: prefersReducedMotion() ? 0 : 1100,
        });
      });
      originEl.style.zIndex = '40';

      originMarkerRef.current = new Marker({
        element: originEl,
        anchor: 'bottom',
        subpixelPositioning: true,
      })
        .setLngLat(PROJECT_ORIGIN.coordinates)
        .addTo(current);

      // Instantiate every landmark Marker properly on the MapLibre layer
      const markerMap = new globalThis.Map<string, MarkerEntry>();
      landmarksData.forEach((landmark, index) => {
        const el = createLandmarkPinElement(landmark, (item) => {
          selectLandmark(item);
        });
        const inner = el.querySelector<HTMLElement>('[data-pin-inner]');
        if (inner) inner.style.animationDelay = `${index * 28}ms`;

        const marker = new Marker({
          element: el,
          anchor: 'bottom',
          subpixelPositioning: true,
        })
          .setLngLat(landmark.coordinates)
          .addTo(current);

        markerMap.set(landmark.id, { marker, item: landmark });
      });
      landmarkMarkersRef.current = markerMap;

      setStatus('ready');
      fitOverviewCamera();
    });

    current.on('error', () => {
      if (!current.isStyleLoaded() && !current.loaded() && !current.getStyle()) {
        window.clearTimeout(loadTimeout);
        setStatus('error');
      }
    });

    return () => {
      cancelled = true;
      window.clearTimeout(loadTimeout);
      cancelRouteAnimation();
      originMarkerRef.current?.remove();
      originMarkerRef.current = null;
      for (const { marker } of landmarkMarkersRef.current.values()) marker.remove();
      landmarkMarkersRef.current.clear();
      instance?.remove();
      mapRef.current = null;
    };
  }, [cancelRouteAnimation, exitFocusMode, fitOverviewCamera, selectLandmark, started]);

  // Filter MapLibre markers cleanly on activeCategory change using marker.addTo(map) / marker.remove()
  useEffect(() => {
    const current = mapRef.current;
    if (status !== 'ready' || !current) return;
    let visibleIdx = 0;

    for (const { marker, item } of landmarkMarkersRef.current.values()) {
      const el = marker.getElement();
      const shouldShow = activeCategory === 'All' || item.category === activeCategory;

      if (!shouldShow) {
        marker.remove();
        continue;
      }

      const wasDetached = !el.isConnected;
      marker.addTo(current);
      el.style.display = '';

      if (wasDetached) {
        const inner = el.querySelector<HTMLElement>('[data-pin-inner]');
        if (inner) {
          inner.classList.remove('neighbourhood-pin-enter');
          void inner.offsetWidth;
          inner.style.animationDelay = `${visibleIdx * 35}ms`;
          inner.classList.add('neighbourhood-pin-enter');
        }
      }
      visibleIdx += 1;
      el.dataset.labelHidden = String(activeCategory === 'All' && selectedLandmark?.id !== item.id);

      if (!selectedLandmark) {
        setLandmarkPinFocusState(el, 'idle');
      } else if (selectedLandmark.id === item.id) {
        setLandmarkPinFocusState(el, 'active');
      } else {
        setLandmarkPinFocusState(el, 'dimmed');
      }
    }

  }, [activeCategory, selectedLandmark, status]);

  // ESC key exits Focus Mode
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (selectedRef.current) exitFocusMode(true);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exitFocusMode]);

  // Sync browser fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      const fsEl = document.fullscreenElement;
      const active = fsEl === mapWrapperRef.current;
      setIsFullscreen(active);
      window.setTimeout(() => mapRef.current?.resize(), 120);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleStyleToggle = () => {
    const next: MapStyleMode = mapStyleMode === 'architectural' ? 'hybrid' : 'architectural';
    setMapStyleMode(next);
    mapStyleModeRef.current = next;
    mapRef.current?.setStyle(ARCHITECTURAL_STYLE_URL, { diff: false });
  };

  const handleCategoryClick = (category: LandmarkFilterCategory) => {
    setActiveCategory(category);

    if (selectedLandmark && category !== 'All' && selectedLandmark.category !== category) {
      exitFocusMode(false);
    }

    const current = mapRef.current;
    if (!current) return;

    const matching =
      category === 'All'
        ? landmarksData
        : landmarksData.filter((item) => item.category === category);

    if (category === 'All') {
      fitOverviewCamera();
      return;
    }

    const bounds = new LngLatBounds(PROJECT_ORIGIN.coordinates, PROJECT_ORIGIN.coordinates);
    for (const item of matching) bounds.extend(item.coordinates);
    current.fitBounds(bounds, {
      padding: 100,
      ...MASTERPLAN_PERSPECTIVE,
      maxZoom: 15.6,
      duration: prefersReducedMotion() ? 0 : 800,
    });
  };

  const handleResetAll = () => {
    setActiveCategory('All');
    exitFocusMode(true);
  };

  const handleFullscreen = async () => {
    const target = mapWrapperRef.current;
    if (!target) return;
    try {
      if (document.fullscreenElement === target) {
        await document.exitFullscreen();
      } else {
        await target.requestFullscreen();
      }
    } catch {
      // Ignore if fullscreen is blocked by browser policy
    }
  };

  const adjustZoom = (delta: number) => {
    const current = mapRef.current;
    if (!current) return;
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current.getZoom() + delta));
    current.easeTo({ zoom: next, duration: 240 });
  };

  return (
    <section
      ref={sectionRef}
      id="location-explorer"
      aria-labelledby="location-explorer-title"
      data-track-section="location_explorer"
      className="scroll-mt-[68px] bg-deep text-white on-dark pt-10 sm:pt-12"
    >
      {/* Preserved Section Header */}
      <div className="container-x pb-6 sm:pb-7">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="kicker !text-gold">
              <PinIcon className="size-3.5" /> Beharbari, Guwahati
            </p>
            <h2 id="location-explorer-title" className="h2 mt-4 !text-white">
              Explore the Neighbourhood
            </h2>
          </div>
          <p className="max-w-xl text-sm leading-relaxed text-white/75 sm:text-base lg:pb-1">
            Explore the streets around Subham Ashok Heights and click any landmark to reveal routes, distance, and drive times.
          </p>
        </div>
      </div>

      {/* Edge-to-Edge Full-Bleed Map Wrapper */}
      <div
        ref={mapWrapperRef}
        className={`relative w-full overflow-hidden border-t border-[#C5A059]/20 bg-[#EFECE6] select-none ${
          isFullscreen ? 'h-screen min-h-screen' : 'h-[82vh] min-h-[700px]'
        }`}
      >
        {/* MapLibre Canvas Container */}
        <div
          ref={mapContainerRef}
          className="relative h-full w-full overflow-hidden"
          aria-label="Interactive architectural neighbourhood map of Subham Ashok Heights in Beharbari, Guwahati"
        />

        {/* Loading / Error State Overlay */}
        {status !== 'ready' && (
          <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center bg-[#EFECE6]/85 p-6 text-center text-[#261110]">
            {status === 'loading' ? (
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-[#C5A059]/35 bg-[#261110]/95 px-6 py-5 text-[#FFF8EB] shadow-2xl backdrop-blur-md">
                <span className="size-6 animate-spin rounded-full border-2 border-[#C5A059] border-t-transparent" />
                <p role="status" className="text-xs font-semibold uppercase tracking-[0.18em]">
                  Loading Guwahati Masterplan…
                </p>
              </div>
            ) : (
              <div className="pointer-events-auto max-w-sm rounded-2xl border border-[#C5A059]/35 bg-[#261110] p-6 text-[#FFF8EB] shadow-2xl">
                <p role="status" className="text-sm font-semibold">
                  The interactive masterplan couldn’t load.
                </p>
                <a
                  href={PROJECT_DIRECTIONS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#C5A059] px-4 py-2 text-xs font-bold text-[#261110]"
                >
                  Open in Google Maps
                </a>
              </div>
            )}
          </div>
        )}

        {/* ── FLOATING HUD OVERLAYS (Espresso #261110 & Champagne Gold #C5A059) ── */}
        {status !== 'error' && (
          <div className="pointer-events-none absolute inset-0 z-30">
            {/* TOP BAR: Non-overlapping Top-Left Pill Bar + Top-Right Action Controls */}
            <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-start justify-between gap-2.5 sm:inset-x-6 sm:top-5">
              {/* 1. TOP-LEFT FLOATING PILL BAR */}
              <div className="pointer-events-auto flex max-w-full flex-wrap items-center gap-1 rounded-full border border-[#C5A059]/30 bg-[#261110]/95 p-1.5 text-[#FFF8EB] shadow-2xl backdrop-blur-md sm:gap-2">
                <button
                  type="button"
                  onClick={handleResetAll}
                  title="Reset masterplan"
                  aria-label="Reset masterplan"
                  className="grid size-8 shrink-0 place-items-center rounded-full bg-[#C5A059]/15 text-[#C5A059] transition-colors hover:bg-[#C5A059] hover:text-[#261110] sm:size-9"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="size-4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5" />
                  </svg>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    exitFocusMode(false);
                    mapRef.current?.flyTo({
                      center: PROJECT_ORIGIN.coordinates,
                      zoom: 16.5,
                      ...MASTERPLAN_PERSPECTIVE,
                      duration: prefersReducedMotion() ? 0 : 1100,
                    });
                  }}
                  className="flex items-center gap-2 rounded-full px-2 py-1 text-left transition-colors hover:bg-[#C5A059]/15 sm:px-2.5"
                >
                  <span className="size-2 shrink-0 rounded-full bg-[#C5A059] shadow-[0_0_8px_#C5A059]" />
                  <span className="whitespace-nowrap text-[10.5px] font-bold tracking-[0.12em] text-[#FFF8EB] sm:text-xs sm:tracking-[0.14em]">
                    {PROJECT_ORIGIN.badge}
                  </span>
                </button>
              </div>

              {/* 2. TOP-RIGHT FLOATING ACTION CONTROLS */}
              <div className="pointer-events-auto ml-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleFullscreen}
                  title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen masterplan'}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen masterplan'}
                  className="grid size-9 place-items-center rounded-full border border-[#C5A059]/30 bg-[#261110]/95 text-[#FFF8EB] shadow-xl backdrop-blur-md transition-colors hover:bg-[#C5A059] hover:text-[#261110] sm:size-10"
                >
                  {isFullscreen ? (
                    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                    </svg>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleStyleToggle}
                  aria-pressed={mapStyleMode === 'hybrid'}
                  title={mapStyleMode === 'architectural' ? 'Switch to Hybrid Satellite' : 'Switch to Monochrome Architectural'}
                  aria-label="Hybrid Satellite"
                  className={`grid size-9 place-items-center rounded-full border shadow-xl backdrop-blur-md transition-colors sm:size-10 ${
                    mapStyleMode === 'hybrid'
                      ? 'border-[#C5A059] bg-[#C5A059] text-[#261110]'
                      : 'border-[#C5A059]/30 bg-[#261110]/95 text-[#FFF8EB] hover:bg-[#C5A059] hover:text-[#261110]'
                  }`}
                >
                  <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polygon points="12 2 2 7 12 12 22 7 12 2" />
                    <polyline points="2 17 12 22 22 17" />
                    <polyline points="2 12 12 17 22 12" />
                  </svg>
                </button>
              </div>
            </div>

            <div
              role="img"
              aria-label="Map compass showing north and south"
              className="absolute bottom-20 right-3 grid size-14 place-items-center rounded-full border border-[#C5A059]/40 bg-[#261110]/95 text-[#FFF8EB] shadow-xl backdrop-blur-md sm:right-6"
            >
              <div
                ref={compassRef}
                aria-hidden="true"
                className="flex flex-col items-center text-[9px] font-bold leading-none"
                style={{ transform: `rotate(${-MASTERPLAN_PERSPECTIVE.bearing}deg)` }}
              >
                <span className="mb-0.5 text-[#C5A059]">N</span>
                <span className="border-x-[5px] border-b-[11px] border-x-transparent border-b-[#C5A059]" />
                <span className="border-x-[5px] border-t-[11px] border-x-transparent border-t-[#FFF8EB]/70" />
                <span className="mt-0.5">S</span>
              </div>
            </div>

            {/* 3. TOP-RIGHT FLOATING LANDMARK PREVIEW CARD (FOCUS MODE) */}
            <LandmarkPreviewCard
              landmark={selectedLandmark}
              onClose={() => exitFocusMode(true)}
            />

            {/* 4. BOTTOM-CENTER FLOATING CATEGORY PILLS */}
            <div className="pointer-events-auto absolute bottom-6 left-1/2 z-30 max-w-[calc(100vw-24px)] -translate-x-1/2">
              <div
                role="group"
                aria-label="Filter neighbourhood landmarks"
                className="flex items-center gap-1 overflow-x-auto rounded-full border border-[#C5A059]/30 bg-[#261110]/95 p-1.5 shadow-2xl backdrop-blur-md [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {LANDMARK_CATEGORIES.map((category) => {
                  const isActive = activeCategory === category;
                  return (
                    <button
                      key={category}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => handleCategoryClick(category)}
                      className={`relative whitespace-nowrap rounded-full px-3.5 py-2 text-xs font-semibold transition-all duration-200 sm:px-4 ${
                        isActive
                          ? 'bg-[#C5A059] text-[#261110] shadow-sm'
                          : 'text-[#FFF8EB]/85 hover:bg-[#C5A059]/15 hover:text-[#FFF8EB]'
                      }`}
                    >
                      {category}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 5. BOTTOM-LEFT ZOOM SLIDER & CORRIDOR LEGEND (kept clear of bottom-right ChatBot widget) */}
            <div className="pointer-events-auto absolute bottom-6 left-6 z-30 hidden flex-col items-start gap-2 lg:flex">
              <div className="flex items-center gap-3 rounded-full border border-[#C5A059]/30 bg-[#261110]/95 px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#FFF8EB] shadow-xl backdrop-blur-md">
                <span className="flex items-center gap-2">
                  <span className="h-[2.5px] w-4 rounded-full bg-[#C5A059]" aria-hidden="true" />
                  <span>NH-27 CORRIDOR</span>
                </span>
                <span className="h-3 w-px bg-[#C5A059]/25" aria-hidden="true" />
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-[3px] border border-[#C5A059] bg-[#6B2D2B]" aria-hidden="true" />
                  <span>SITE</span>
                </span>
              </div>

              <div className="flex items-center gap-2 rounded-full border border-[#C5A059]/30 bg-[#261110]/95 px-3 py-1.5 text-[#FFF8EB] shadow-2xl backdrop-blur-md">
                <button
                  type="button"
                  aria-label="Zoom out"
                  onClick={() => adjustZoom(-0.75)}
                  className="grid size-6 place-items-center rounded-full text-sm font-bold text-[#C5A059] transition-colors hover:bg-[#C5A059]/20 hover:text-[#FFF8EB]"
                >
                  −
                </button>
                <input
                  type="range"
                  aria-label="Map zoom level"
                  min={MIN_ZOOM}
                  max={MAX_ZOOM}
                  step={0.05}
                  value={zoom}
                  onChange={(event) => {
                    const nextZoom = Number(event.target.value);
                    setZoom(nextZoom);
                    mapRef.current?.setZoom(nextZoom);
                  }}
                  className="neighbourhood-zoom-slider w-24"
                />
                <button
                  type="button"
                  aria-label="Zoom in"
                  onClick={() => adjustZoom(0.75)}
                  className="grid size-6 place-items-center rounded-full text-sm font-bold text-[#C5A059] transition-colors hover:bg-[#C5A059]/20 hover:text-[#FFF8EB]"
                >
                  +
                </button>
              </div>
            </div>

            <p className="sr-only" aria-live="polite">
              Showing {visibleLandmarks.length} landmarks in {activeCategory}.
              {selectedLandmark ? ` Focused on ${selectedLandmark.name}, ${selectedLandmark.distanceKm} km away.` : ''}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
