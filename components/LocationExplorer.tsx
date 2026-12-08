'use client';

import { useEffect, useRef, useState } from 'react';
import type { Map as MapInstance, Marker as MapMarker, StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { ArrowUpRight, PinIcon } from './icons';

type Place = { name: string; category: string; coordinates: [number, number]; distance?: string };

const places: Place[] = [
  { name: 'Subham Ashok Heights', category: 'Project', coordinates: [91.7727819, 26.1094815] },
  { name: 'International School Guwahati', category: 'Education', coordinates: [91.7647842, 26.1130477], distance: '1.1 km' },
  { name: 'Tayabullah Hockey Stadium', category: 'Sports', coordinates: [91.769111, 26.118333], distance: '1.3 km' },
  { name: 'Indira Gandhi Athletic Stadium', category: 'Sports', coordinates: [91.76028, 26.11556], distance: '2.1 km' },
  { name: 'Sarusajai Sports Complex', category: 'Sports', coordinates: [91.7587134, 26.115631], distance: '2.1 km' },
  { name: 'Health City Hospital', category: 'Healthcare', coordinates: [91.815292, 26.117117], distance: '5.1 km' },
  { name: 'ISBT Betkuchi', category: 'Transport', coordinates: [91.72202, 26.11636], distance: '5.4 km' },
  { name: 'Delhi Public School, Guwahati', category: 'Education', coordinates: [91.7219003, 26.1092428], distance: '6.3 km' },
  { name: 'Excelcare Hospitals', category: 'Healthcare', coordinates: [91.6808967, 26.1266413], distance: '9.9 km' },
];

const project = places[0];
const categories = ['All', ...new Set(places.slice(1).map(({ category }) => category))];
const styleUrl = 'https://tiles.openfreemap.org/styles/liberty';
const terrain = { source: 'guwahati-elevation', exaggeration: 1.15 };
const neighbourhood: [number, number] = [91.767, 26.112];

function cameraFor(place: (typeof places)[number], tilted: boolean) {
  return {
    center: place.coordinates,
    zoom: place === project ? 17.3 : 16.5,
    pitch: tilted ? 60 : 0,
    bearing: tilted ? 18 : 0,
  };
}

function styleNeighbourhood(style: StyleSpecification): StyleSpecification {
  return {
    ...style,
    layers: style.layers.map((layer) => {
      if (layer.type === 'background') {
        return { ...layer, paint: { ...layer.paint, 'background-color': '#e7dfcc' } };
      }
      if (layer.type === 'fill-extrusion') {
        return { ...layer, paint: { ...layer.paint, 'fill-extrusion-color': '#c8ae90' } };
      }
      if (layer.type !== 'fill') return layer;
      const colors: Record<string, string> = {
        water: '#82adb0',
        landcover: '#a8b99b',
        park: '#a1ba91',
        building: '#d3bd9f',
      };
      const color = colors[layer['source-layer'] ?? ''];
      return color ? { ...layer, paint: { ...layer.paint, 'fill-color': color } } : layer;
    }),
  };
}

export function LocationExplorer() {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapInstance | null>(null);
  const markers = useRef<MapMarker[]>([]);
  const timeout = useRef<number | undefined>(undefined);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [started, setStarted] = useState(false);
  const [tilted, setTilted] = useState(true);
  const [selected, setSelected] = useState(0);
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  const active = places[selected];
  const visiblePlaces = places
    .map((place, index) => ({ ...place, index }))
    .filter((place) => (category === 'All' || place.category === category) && place.name.toLowerCase().includes(query.trim().toLowerCase()));
  const directions = new URLSearchParams({
    api: '1',
    destination: active.name + ', Guwahati, Assam',
  });
  if (selected > 0) directions.set('origin', project.name + ', Guwahati, Assam');

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setStarted(true);
      observer.disconnect();
    }, { rootMargin: '300px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!started) return;
    let cancelled = false;
    let instance: MapInstance | undefined;
    const pins: MapMarker[] = [];
    markers.current = pins;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const selectMarker = (index: number) => {
      const current = instance;
      if (!current) return;
      setSelected(index);
      current.flyTo({
        center: places[index].coordinates,
        zoom: index === 0 ? 17.3 : 16.5,
        duration: reduceMotion.matches ? 0 : 1550,
      });
    };

    timeout.current = window.setTimeout(() => setStatus('error'), 25000);
    void import('maplibre-gl').then(({ Map, Marker, Popup, ScaleControl, setWorkerUrl }) => {
      if (cancelled || !container.current) return;
      setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href);
      const current = new Map({
        container: container.current,
        style: styleUrl,
        center: project.coordinates,
        zoom: 13.5,
        maxZoom: 20,
        maxPitch: 65,
        cooperativeGestures: true,
        transformStyle: (_previous, next) => styleNeighbourhood(next),
      });
      instance = current;
      map.current = current;
      current.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left');
      const popup = new Popup({ maxWidth: '260px' });
      current.on('click', ({ point, lngLat }) => {
        const feature = current.queryRenderedFeatures(point).find((item) =>
          item.layer.type === 'symbol' && ['poi', 'transportation_name'].includes(item.sourceLayer ?? '') &&
          typeof item.properties.name === 'string',
        );
        if (!feature) return;
        const details = document.createElement('div');
        const name = document.createElement('strong');
        name.textContent = feature.properties.name;
        const link = document.createElement('a');
        link.textContent = 'Get directions';
        link.href = `https://www.google.com/maps/dir/?api=1&destination=${lngLat.lat},${lngLat.lng}`;
        link.className = 'mt-1 block underline';
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        details.append(name, link);
        popup.setLngLat(lngLat).setDOMContent(details).addTo(current);
      });
      current.once('load', () => {
        window.clearTimeout(timeout.current);
        current.addSource(terrain.source, {
          type: 'raster-dem',
          tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
          tileSize: 256,
          maxzoom: 13,
          encoding: 'terrarium',
          attribution: 'Elevation: <a href="https://registry.opendata.aws/terrain-tiles/">AWS Open Data</a>',
        });
        current.setTerrain(terrain);
        places.forEach(({ name, coordinates }, index) => {
          const element = document.createElement('button');
          element.type = 'button';
          element.title = name;
          element.setAttribute('aria-label', name);
          element.className = 'group cursor-pointer';
          const label = document.createElement('span');
          label.textContent = index === 0 ? name : String(index);
          label.className = index === 0
            ? 'relative block whitespace-nowrap rounded-xl border-2 border-white bg-deep px-3.5 py-2.5 text-xs font-bold text-white shadow-lg after:absolute after:-bottom-[6px] after:left-1/2 after:size-2.5 after:-translate-x-1/2 after:rotate-45 after:border-b-2 after:border-r-2 after:border-white after:bg-deep after:content-[""] group-hover:bg-brand'
            : 'grid size-8 place-items-center rounded-full border-2 border-white bg-deep text-xs font-bold text-white shadow group-hover:bg-brand group-aria-pressed:bg-gold group-aria-pressed:text-deep';
          element.append(label);
          element.addEventListener('click', (event) => {
            event.stopPropagation();
            selectMarker(index);
          });
          pins.push(new Marker({ element, anchor: 'bottom', offset: index === 0 ? [0, -5] : [0, 0], subpixelPositioning: true }).setLngLat(coordinates).addTo(current));
        });
        setStatus('ready');
        current.flyTo({
          ...cameraFor(project, true),
          center: neighbourhood,
          zoom: current.getContainer().clientWidth < 600 ? 14.2 : 15,
          duration: reduceMotion.matches ? 0 : 2200,
        });
      });
      current.on('error', () => {
        if (!current.isStyleLoaded() && !current.loaded() && !current.getStyle()) {
          window.clearTimeout(timeout.current);
          setStatus('error');
        }
      });
    }).catch(() => {
      window.clearTimeout(timeout.current);
      if (!cancelled) setStatus('error');
    });

    return () => {
      cancelled = true;
      window.clearTimeout(timeout.current);
      for (const marker of pins) marker.remove();
      markers.current = [];
      instance?.remove();
      map.current = null;
    };
  }, [started]);

  useEffect(() => {
    if (status !== 'ready') return;
    markers.current.forEach((marker, index) => {
      const element = marker.getElement();
      const visible = index === 0 || visiblePlaces.some((place) => place.index === index);
      element.style.display = visible ? '' : 'none';
      element.style.zIndex = index === selected || index === 0 ? '1' : '';
      element.setAttribute('aria-pressed', String(index === selected));
    });
  }, [selected, status, visiblePlaces]);

  function flyTo(index: number) {
    setSelected(index);
    map.current?.flyTo({
      ...cameraFor(places[index], tilted),
      duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1550,
    });
  }

  function changeView(next: boolean) {
    setTilted(next);
    map.current?.setTerrain(next ? terrain : null);
    map.current?.easeTo({
      pitch: next ? 60 : 0,
      bearing: next ? 18 : 0,
      duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 650,
    });
  }

  function showOverview() {
    map.current?.fitBounds([[91.675, 26.101], [91.822, 26.134]], {
      padding: 50,
      pitch: tilted ? 55 : 0,
      bearing: tilted ? 18 : 0,
      duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1300,
    });
  }

  return (
    <section id="location-explorer" aria-labelledby="location-explorer-title" className="section scroll-mt-24 bg-deep text-white on-dark" data-track-section="location_explorer">
      <div className="w-full px-4 sm:px-6 lg:px-8">
        <p className="kicker !text-gold"><PinIcon className="size-3.5" /> Beharbari, Guwahati</p>
        <h2 id="location-explorer-title" className="h2 mt-4 !text-white">Explore the Neighbourhood</h2>
        <p className="mt-3 text-white/75">Explore the streets around Subham Ashok Heights and find nearby landmarks.</p>
        <div className="mt-7 overflow-hidden rounded-[2rem] border border-white/15 bg-cream text-deep lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] xl:grid-cols-[17rem_minmax(0,1fr)]">
          <div className="relative isolate order-2 h-[clamp(460px,70svh,940px)] bg-[#e3eae1] lg:h-[clamp(660px,78svh,940px)]">
            <div className="absolute inset-0">
              <div ref={container} className="h-full w-full" aria-label="Interactive street map of Guwahati" />
            </div>
            {status === 'ready' && (
              <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex items-start justify-between gap-2 text-xs font-semibold sm:inset-x-5 sm:top-5">
                <div className="pointer-events-auto flex flex-wrap gap-1 rounded-2xl bg-white p-1 shadow">
                  <button type="button" aria-pressed={!tilted} onClick={() => changeView(false)} className={`min-h-10 rounded-xl px-3 ${!tilted ? 'bg-deep text-white' : 'hover:bg-cream'}`}>2D</button>
                  <button type="button" aria-pressed={tilted} onClick={() => changeView(true)} className={`min-h-10 rounded-xl px-3 ${tilted ? 'bg-deep text-white' : 'hover:bg-cream'}`}>3D</button>
                  <button type="button" onClick={showOverview} className="min-h-10 rounded-xl px-3 hover:bg-cream">Overview</button>
                  <button type="button" onClick={() => flyTo(0)} className="min-h-10 rounded-xl px-3 hover:bg-cream">Find project</button>
                </div>
                <div className="pointer-events-auto grid shrink-0 divide-y divide-deep/15 overflow-hidden rounded-xl bg-white shadow">
                  <button type="button" aria-label="Zoom in" onClick={() => map.current?.zoomIn()} className="size-11 text-xl hover:bg-cream">+</button>
                  <button type="button" aria-label="Zoom out" onClick={() => map.current?.zoomOut()} className="size-11 text-xl hover:bg-cream">−</button>
                  <button type="button" aria-label="Reset north" onClick={() => map.current?.rotateTo(0)} className="size-11 hover:bg-cream">N</button>
                </div>
              </div>
            )}
            {status !== 'ready' && (
              <div className="absolute inset-0 grid place-items-center bg-[#e3eae1] p-6 text-center text-deep">
                {status === 'loading' && <p role="status">Loading the Guwahati street map…</p>}
                {status === 'error' && (
                  <div>
                    <p role="status">The interactive map couldn’t load.</p>
                    <a href={`https://www.google.com/maps/dir/?${directions}`} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center gap-2 font-semibold underline">Open directions in Google Maps <ArrowUpRight className="size-4" /></a>
                  </div>
                )}
              </div>
            )}
          </div>
          <aside className="order-1 flex flex-col gap-4 bg-[#f8f3eb] p-5 lg:max-h-[clamp(660px,78svh,940px)] lg:overflow-y-auto">
            {status === 'ready' ? (
              <>
                <label className="text-sm font-bold">Find a landmark
                  <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search featured places" className="mt-2 block w-full rounded-xl border border-deep/15 bg-white px-3 py-2.5 font-normal" />
                </label>
                <div className="flex flex-wrap gap-1" role="group" aria-label="Landmark categories">
                  {categories.map((item) => (
                    <button key={item} type="button" aria-pressed={category === item} onClick={() => setCategory(item)} className={`min-h-9 rounded-full border border-deep/15 px-2.5 text-xs font-semibold ${category === item ? 'bg-deep text-white' : 'bg-white'}`}>{item}</button>
                  ))}
                </div>
                <ul className="grid gap-1 lg:min-h-0 lg:overflow-y-auto">
                  {visiblePlaces.map(({ name, distance, index }) => (
                    <li key={name}>
                      <button type="button" aria-pressed={selected === index} onClick={() => flyTo(index)} className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold ${selected === index ? 'bg-white shadow-sm' : 'hover:bg-white/60'}`}>
                        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-deep text-xs text-white">{index > 0 ? index : <PinIcon className="size-4" />}</span>
                        <span className="leading-snug">{name}{distance && <span className="mt-0.5 block text-xs font-normal text-deep/65">{distance}</span>}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                {visiblePlaces.length === 0 && <p role="status" className="text-sm">No featured landmarks match your search.</p>}
              </>
            ) : (
              <div className="flex items-center gap-2 text-sm font-semibold"><PinIcon className="size-5" /> Sonkuchi Path, Lalmati</div>
            )}
            <div className="mt-auto shrink-0 rounded-2xl bg-deep p-3.5 text-white">
              <p aria-live="polite" className="text-sm font-bold">{active.name}</p>
              <a href={`https://www.google.com/maps/dir/?${directions}`} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex min-h-9 items-center gap-2 text-sm font-semibold text-gold underline underline-offset-4">
                {selected === 0 ? 'Get directions' : 'Directions from the project'} <ArrowUpRight className="size-4" />
              </a>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
