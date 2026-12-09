'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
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
  ensureCustomLayers,
  slicePolylineByProgress,
  TERRAIN_CONFIG,
  VIEW_PRESETS,
  type MapStyleMode,
  type ViewMode,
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

type RectBox = { left: number; top: number; right: number; bottom: number };
type MarkerEntry = { marker: MapMarker; item: LandmarkItem };

function rectsOverlap(a: RectBox, b: RectBox, pad = 6): boolean {
  return !(
    a.right + pad < b.left ||
    a.left - pad > b.right ||
    a.bottom + pad < b.top ||
    a.top - pad > b.bottom
  );
}

/**
 * Prevents floating landmark title pills from overlapping each other, pin circles, or the project origin badge.
 * Hidden titles still appear immediately when hovering or focusing a pin.
 */
function layoutMarkerLabels(
  map: MapInstance,
  activeCategory: LandmarkFilterCategory,
  selectedId: string | null,
  markers: globalThis.Map<string, MarkerEntry>,
) {
  const occupiedBoxes: RectBox[] = [];

  const originPt = map.project(PROJECT_ORIGIN.coordinates);
  occupiedBoxes.push({
    left: originPt.x - 108,
    top: originPt.y - 56,
    right: originPt.x + 108,
    bottom: originPt.y + 10,
  });

  const visibleItems = landmarksData.filter(
    (item) => activeCategory === 'All' || item.category === activeCategory,
  );

  const projected = visibleItems.map((item) => {
    const pt = map.project(item.coordinates);
    occupiedBoxes.push({
      left: pt.x - 25,
      top: pt.y - 56,
      right: pt.x + 25,
      bottom: pt.y + 2,
    });
    return { item, pt };
  });

  projected.sort((a, b) => {
    if (a.item.id === selectedId) return -1;
    if (b.item.id === selectedId) return 1;
    return a.item.distanceKm - b.item.distanceKm;
  });

  for (const { item, pt } of projected) {
    const entry = markers.get(item.id);
    if (!entry) continue;
    const el = entry.marker.getElement();

    if (selectedId && item.id !== selectedId) {
      el.dataset.labelHidden = 'true';
      continue;
    }

    if (item.id === selectedId) {
      el.dataset.labelHidden = 'false';
      continue;
    }

    const labelWidth = Math.min(166, Math.max(88, item.name.length * 6.8 + 22));
    const labelBox: RectBox = {
      left: pt.x - labelWidth / 2,
      top: pt.y - 86,
      right: pt.x + labelWidth / 2,
      bottom: pt.y - 60,
    };

    const collides = occupiedBoxes.some((box) => rectsOverlap(labelBox, box, 5));
    if (collides) {
      el.dataset.labelHidden = 'true';
    } else {
      el.dataset.labelHidden = 'false';
      occupiedBoxes.push(labelBox);
    }
  }
}

export function LocationExplorer() {
  const sectionRef = useRef<HTMLElement>(null);
  const mapWrapperRef = useRef<HTMLDivElement>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapInstance | null>(null);
  const originMarkerRef = useRef<MapMarker | null>(null);
  const landmarkMarkersRef = useRef<globalThis.Map<string, MarkerEntry>>(new globalThis.Map());
  const routeRafRef = useRef<number | null>(null);

  const [started, setStarted] = useState(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [activeCategory, setActiveCategory] = useState<LandmarkFilterCategory>('All');
  const [selectedLandmark, setSelectedLandmark] = useState<LandmarkItem | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('masterplan');
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const [mapStyleMode, setMapStyleMode] = useState<MapStyleMode>('architectural');
  const [zoom, setZoom] = useState(14.0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [copiedToast, setCopiedToast] = useState(false);

  const selectedRef = useRef<LandmarkItem | null>(null);
  const activeCategoryRef = useRef<LandmarkFilterCategory>('All');
  const viewModeRef = useRef<ViewMode>('masterplan');
  const mapStyleModeRef = useRef<MapStyleMode>('architectural');
  selectedRef.current = selectedLandmark;
  activeCategoryRef.current = activeCategory;
  viewModeRef.current = viewMode;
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

  const setRouteGeoJson = useCallback((coords: [number, number][]) => {
    const current = mapRef.current;
    if (!current) return;
    const source = current.getSource('route-source') as GeoJSONSource | undefined;
    if (!source) return;
    source.setData({
      type: 'FeatureCollection',
      features:
        coords.length >= 2
          ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } }]
          : [],
    });
  }, []);

  const animateRouteLine = useCallback(
    (coords: [number, number][]) => {
      cancelRouteAnimation();
      if (coords.length < 2 || prefersReducedMotion()) {
        setRouteGeoJson(coords);
        return;
      }

      const durationMs = 820;
      const startTime = performance.now();
      setRouteGeoJson([]);

      const tick = (now: number) => {
        const elapsed = now - startTime;
        const t = Math.min(1, elapsed / durationMs);
        const eased = 1 - Math.pow(1 - t, 3);
        setRouteGeoJson(slicePolylineByProgress(coords, eased));
        if (t < 1) {
          routeRafRef.current = window.requestAnimationFrame(tick);
        } else {
          routeRafRef.current = null;
        }
      };

      routeRafRef.current = window.requestAnimationFrame(tick);
    },
    [cancelRouteAnimation, setRouteGeoJson],
  );

  const setDimOpacity = useCallback((focusActive: boolean) => {
    const current = mapRef.current;
    if (!current || !current.getLayer('focus-dim-layer')) return;
    current.setPaintProperty('focus-dim-layer', 'fill-opacity', focusActive ? 0.58 : 0);
  }, []);

  const fitOverviewCamera = useCallback((mode: ViewMode = viewModeRef.current) => {
    const current = mapRef.current;
    if (!current) return;
    const preset = VIEW_PRESETS[mode];
    const isDesktop = current.getContainer().clientWidth >= 768;
    current.fitBounds(OVERVIEW_BOUNDS, {
      padding: isDesktop ? { top: 90, bottom: 100, left: 72, right: 72 } : { top: 100, bottom: 96, left: 32, right: 32 },
      pitch: preset.pitch,
      bearing: preset.bearing,
      maxZoom: 14.5,
      duration: prefersReducedMotion() ? 0 : 800,
    });
  }, []);

  const exitFocusMode = useCallback(
    (resetCamera = false) => {
      cancelRouteAnimation();
      setSelectedLandmark(null);
      setRouteGeoJson([]);
      setDimOpacity(false);
      if (resetCamera) {
        fitOverviewCamera();
      }
    },
    [cancelRouteAnimation, fitOverviewCamera, setDimOpacity, setRouteGeoJson],
  );

  const selectLandmark = useCallback(
    (landmark: LandmarkItem) => {
      const current = mapRef.current;
      if (!current) return;

      setViewMenuOpen(false);
      setSelectedLandmark(landmark);
      setDimOpacity(true);
      animateRouteLine(landmark.routeCoordinates);

      const bounds = new LngLatBounds(
        PROJECT_ORIGIN.coordinates,
        PROJECT_ORIGIN.coordinates,
      );
      bounds.extend(landmark.coordinates);
      for (const pt of landmark.routeCoordinates) {
        bounds.extend(pt);
      }

      const isDesktop = current.getContainer().clientWidth >= 768;
      const preset = VIEW_PRESETS[viewModeRef.current];
      current.fitBounds(bounds, {
        padding: isDesktop
          ? { top: 96, bottom: 104, left: 90, right: 356 }
          : { top: 100, bottom: 255, left: 40, right: 40 },
        pitch: preset.pitch,
        bearing: preset.bearing,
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
      pitch: VIEW_PRESETS.masterplan.pitch,
      bearing: VIEW_PRESETS.masterplan.bearing,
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
    const handleRelayout = () => {
      layoutMarkerLabels(
        current,
        activeCategoryRef.current,
        selectedRef.current?.id ?? null,
        landmarkMarkersRef.current,
      );
    };

    current.on('zoom', handleZoom);
    current.on('move', handleRelayout);

    current.on('click', () => {
      if (selectedRef.current) {
        exitFocusMode(true);
      }
      setViewMenuOpen(false);
    });

    const syncCustomLayersOnStyle = () => {
      if (cancelled) return;
      ensureCustomLayers(current, {
        focusActive: Boolean(selectedRef.current),
        routeCoords: selectedRef.current ? selectedRef.current.routeCoordinates : [],
        enableTerrain: viewModeRef.current !== '2d',
      });
    };

    current.on('style.load', syncCustomLayersOnStyle);

    current.once('load', () => {
      if (cancelled) return;
      window.clearTimeout(loadTimeout);
      syncCustomLayersOnStyle();

      // Origin radar marker (Subham Ashok Heights)
      const originEl = createProjectOriginElement(() => {
        exitFocusMode(false);
        setViewMenuOpen(false);
        const preset = VIEW_PRESETS[viewModeRef.current];
        current.flyTo({
          center: PROJECT_ORIGIN.coordinates,
          zoom: 16.6,
          pitch: preset.pitch,
          bearing: preset.bearing,
          duration: prefersReducedMotion() ? 0 : 1100,
        });
      });
      originEl.style.zIndex = '40';

      originMarkerRef.current = new Marker({
        element: originEl,
        anchor: 'bottom',
        offset: [0, 12],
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
      fitOverviewCamera('masterplan');
      handleRelayout();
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

      if (!selectedLandmark) {
        setLandmarkPinFocusState(el, 'idle');
      } else if (selectedLandmark.id === item.id) {
        setLandmarkPinFocusState(el, 'active');
      } else {
        setLandmarkPinFocusState(el, 'dimmed');
      }
    }

    layoutMarkerLabels(
      current,
      activeCategory,
      selectedLandmark?.id ?? null,
      landmarkMarkersRef.current,
    );
  }, [activeCategory, selectedLandmark, status]);

  // ESC key exits Focus Mode or closes dropdown
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (viewMenuOpen) setViewMenuOpen(false);
      if (selectedRef.current) exitFocusMode(true);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exitFocusMode, viewMenuOpen]);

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

  const handleViewModeChange = (nextMode: ViewMode) => {
    setViewMode(nextMode);
    setViewMenuOpen(false);
    const current = mapRef.current;
    if (!current) return;
    const preset = VIEW_PRESETS[nextMode];
    current.setTerrain(nextMode === '2d' ? null : TERRAIN_CONFIG);
    current.easeTo({
      pitch: preset.pitch,
      bearing: preset.bearing,
      duration: prefersReducedMotion() ? 0 : 700,
    });
  };

  const handleStyleToggle = () => {
    const next: MapStyleMode = mapStyleMode === 'architectural' ? 'hybrid' : 'architectural';
    setMapStyleMode(next);
    mapStyleModeRef.current = next;
    mapRef.current?.setStyle(ARCHITECTURAL_STYLE_URL, { diff: false });
  };

  const handleCategoryClick = (category: LandmarkFilterCategory) => {
    setActiveCategory(category);
    setViewMenuOpen(false);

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
    const preset = VIEW_PRESETS[viewModeRef.current];
    current.fitBounds(bounds, {
      padding: 100,
      pitch: preset.pitch,
      bearing: preset.bearing,
      maxZoom: 15.6,
      duration: prefersReducedMotion() ? 0 : 800,
    });
  };

  const handleResetAll = () => {
    setViewMenuOpen(false);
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

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/#location-explorer`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: 'Subham Ashok Heights — Neighbourhood Masterplan',
          text: 'Explore landmarks and connectivity around Subham Ashok Heights in Beharbari, Guwahati.',
          url: shareUrl,
        });
        return;
      }
    } catch {
      // Fallback to clipboard
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedToast(true);
      window.setTimeout(() => setCopiedToast(false), 2200);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const activeDirectionsHref = useMemo(() => {
    const target = selectedLandmark?.coordinates ?? PROJECT_ORIGIN.coordinates;
    const params = new URLSearchParams({
      api: '1',
      destination: `${target[1]},${target[0]}`,
      travelmode: 'driving',
    });
    if (selectedLandmark) {
      params.set('origin', `${PROJECT_ORIGIN.coordinates[1]},${PROJECT_ORIGIN.coordinates[0]}`);
    }
    return `https://www.google.com/maps/dir/?${params.toString()}`;
  }, [selectedLandmark]);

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
                  href={activeDirectionsHref}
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
                  title={selectedLandmark ? 'Back to overview' : 'Reset masterplan'}
                  aria-label={selectedLandmark ? 'Back to overview' : 'Reset masterplan'}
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
                    <path d="M19 12H5M12 19l-7-7 7-7" />
                  </svg>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    exitFocusMode(false);
                    mapRef.current?.flyTo({
                      center: PROJECT_ORIGIN.coordinates,
                      zoom: 16.5,
                      pitch: VIEW_PRESETS[viewMode].pitch,
                      bearing: VIEW_PRESETS[viewMode].bearing,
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

                <span className="hidden h-4 w-px bg-[#C5A059]/25 sm:block" aria-hidden="true" />

                {/* Interactive View Switcher Dropdown */}
                <div className="relative">
                  <button
                    type="button"
                    aria-expanded={viewMenuOpen}
                    aria-haspopup="listbox"
                    onClick={() => setViewMenuOpen((open) => !open)}
                    className="flex items-center gap-1.5 rounded-full bg-[#C5A059]/15 px-2.5 py-1.5 text-[11px] font-semibold text-[#FFF8EB] transition-colors hover:bg-[#C5A059]/25 sm:px-3 sm:text-xs"
                  >
                    <span className="whitespace-nowrap">{VIEW_PRESETS[viewMode].label}</span>
                    <svg
                      viewBox="0 0 24 24"
                      className={`size-3.5 text-[#C5A059] transition-transform duration-200 ${viewMenuOpen ? 'rotate-180' : ''}`}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2.2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>

                  <AnimatePresence>
                    {viewMenuOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: -6, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.97 }}
                        transition={{ duration: 0.16 }}
                        role="listbox"
                        aria-label="Map perspective mode"
                        className="absolute left-0 top-[calc(100%+8px)] z-50 min-w-[175px] overflow-hidden rounded-2xl border border-[#C5A059]/30 bg-[#261110]/95 p-1.5 shadow-2xl backdrop-blur-xl"
                      >
                        {(Object.keys(VIEW_PRESETS) as ViewMode[]).map((mode) => {
                          const active = viewMode === mode;
                          return (
                            <button
                              key={mode}
                              type="button"
                              role="option"
                              aria-selected={active}
                              onClick={() => handleViewModeChange(mode)}
                              className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold transition-colors ${
                                active
                                  ? 'bg-[#C5A059] text-[#261110]'
                                  : 'text-[#FFF8EB]/85 hover:bg-[#C5A059]/15 hover:text-[#FFF8EB]'
                              }`}
                            >
                              <span>{VIEW_PRESETS[mode].label}</span>
                              {active && <span className="size-1.5 rounded-full bg-[#261110]" />}
                            </button>
                          );
                        })}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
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
                  onClick={handleResetAll}
                  title="Reset camera overview"
                  aria-label="Reset camera overview"
                  className="grid size-9 place-items-center rounded-full border border-[#C5A059]/30 bg-[#261110]/95 text-[#FFF8EB] shadow-xl backdrop-blur-md transition-colors hover:bg-[#C5A059] hover:text-[#261110] sm:size-10"
                >
                  <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                    <path d="M3 3v5h5" />
                  </svg>
                </button>

                <button
                  type="button"
                  onClick={handleStyleToggle}
                  aria-pressed={mapStyleMode === 'hybrid'}
                  title={mapStyleMode === 'architectural' ? 'Switch to Hybrid Satellite' : 'Switch to Monochrome Architectural'}
                  aria-label={mapStyleMode === 'architectural' ? 'Switch to Hybrid Satellite' : 'Switch to Monochrome Architectural'}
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

                <button
                  type="button"
                  onClick={handleShare}
                  title="Share neighbourhood map"
                  aria-label="Share neighbourhood map"
                  className="grid size-9 place-items-center rounded-full border border-[#C5A059]/30 bg-[#261110]/95 text-[#FFF8EB] shadow-xl backdrop-blur-md transition-colors hover:bg-[#C5A059] hover:text-[#261110] sm:size-10"
                >
                  <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="18" cy="5" r="3" />
                    <circle cx="6" cy="12" r="3" />
                    <circle cx="18" cy="19" r="3" />
                    <path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98" />
                  </svg>
                </button>

                <a
                  href={activeDirectionsHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={selectedLandmark ? `Get directions to ${selectedLandmark.name}` : 'Get directions to Subham Ashok Heights'}
                  aria-label={selectedLandmark ? `Get directions to ${selectedLandmark.name}` : 'Get directions to Subham Ashok Heights'}
                  className="grid size-9 place-items-center rounded-full border border-[#C5A059]/30 bg-[#261110]/95 text-[#C5A059] shadow-xl backdrop-blur-md transition-colors hover:bg-[#C5A059] hover:text-[#261110] sm:size-10"
                >
                  <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polygon points="3 11 22 2 13 21 11 13 3 11" />
                  </svg>
                </a>
              </div>
            </div>

            {/* Share copied feedback toast */}
            <AnimatePresence>
              {copiedToast && (
                <motion.div
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="pointer-events-none absolute right-6 top-[74px] z-40 rounded-full border border-[#C5A059]/40 bg-[#261110]/95 px-3.5 py-1.5 text-xs font-semibold text-[#FFF8EB] shadow-xl backdrop-blur-md"
                >
                  Map link copied
                </motion.div>
              )}
            </AnimatePresence>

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
