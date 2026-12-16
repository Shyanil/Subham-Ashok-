import type { FeatureCollection, LineString } from 'geojson';
import type { LayerSpecification, Map as MapInstance, StyleSpecification } from 'maplibre-gl';
import {
  NH27_CORRIDOR_GEOJSON,
  PROJECT_BOUNDARY_GEOJSON,
  PROJECT_ORIGIN,
  type LandmarkItem,
  type LngLatTuple,
} from '@/content/landmarksData';

export type MapStyleMode = 'architectural' | 'hybrid';

export const ARCHITECTURAL_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
export const TERRAIN_SOURCE_ID = 'guwahati-elevation';

const TERRAIN_CONFIG = {
  source: TERRAIN_SOURCE_ID,
  exaggeration: 1.15,
};

export const MASTERPLAN_PERSPECTIVE = { pitch: 45, bearing: -10 };

type RouteProperties = { kind: 'road' | 'connector' };

export function buildRouteData(
  landmark: LandmarkItem | null,
  road: LngLatTuple[] = landmark?.routeCoordinates ?? [],
): FeatureCollection<LineString, RouteProperties> {
  const data: FeatureCollection<LineString, RouteProperties> = { type: 'FeatureCollection', features: [] };
  if (!landmark || road.length < 2) return data;

  data.features.push({
    type: 'Feature',
    properties: { kind: 'road' },
    geometry: { type: 'LineString', coordinates: road },
  });

  function addConnector(from: LngLatTuple, to: LngLatTuple) {
    if (from[0] === to[0] && from[1] === to[1]) return;
    data.features.push({
      type: 'Feature',
      properties: { kind: 'connector' },
      geometry: { type: 'LineString', coordinates: [from, to] },
    });
  }

  // The stored road geometry starts and ends at road access points.
  addConnector(PROJECT_ORIGIN.coordinates, road[0]);
  if (road === landmark.routeCoordinates) {
    addConnector(road[road.length - 1], landmark.coordinates);
  }
  return data;
}

const WORLD_DIM_GEOJSON = {
  type: 'FeatureCollection' as const,
  features: [
    {
      type: 'Feature' as const,
      properties: {},
      geometry: {
        type: 'Polygon' as const,
        coordinates: [
          [
            [-180, -85],
            [180, -85],
            [180, 85],
            [-180, 85],
            [-180, -85],
          ],
        ],
      },
    },
  ],
};

function hasSourceLayer(layer: LayerSpecification): layer is LayerSpecification & { 'source-layer'?: string } {
  return 'source-layer' in layer;
}

/**
 * Transforms the OpenFreeMap Liberty style into a muted, low-saturation architectural masterplan theme.
 */
export function buildArchitecturalStyle(style: StyleSpecification): StyleSpecification {
  const transformed: LayerSpecification[] = [];
  let hasExtrusion = false;

  for (const layer of style.layers) {
    const sourceLayer = hasSourceLayer(layer) ? layer['source-layer'] : undefined;

    if (layer.type === 'background') {
      transformed.push({
        ...layer,
        paint: { ...layer.paint, 'background-color': '#EFECE6' },
      });
      continue;
    }

    if (layer.type === 'fill-extrusion') {
      hasExtrusion = true;
      transformed.push({
        ...layer,
        minzoom: 13.5,
        paint: {
          ...layer.paint,
          'fill-extrusion-color': '#DCD8D0',
          'fill-extrusion-opacity': 0.88,
        },
      });
      continue;
    }

    if (layer.type === 'fill') {
      const fillBySource: Record<string, string> = {
        water: '#B8C9CC',
        park: '#E2E6DF',
        landcover: '#E5E7EB',
        landuse: '#E8E6E0',
        aeroway: '#E3E5E0',
        building: '#DCD8D0',
      };
      const color = sourceLayer ? fillBySource[sourceLayer] : undefined;
      if (color) {
        transformed.push({
          ...layer,
          paint: {
            ...layer.paint,
            'fill-color': color,
            ...(sourceLayer === 'building' ? { 'fill-outline-color': '#CFCAC0' } : {}),
          },
        });
        continue;
      }
    }

    if (layer.type === 'line') {
      if (sourceLayer === 'waterway') {
        transformed.push({
          ...layer,
          paint: { ...layer.paint, 'line-color': '#B8C9CC' },
        });
        continue;
      }

      if (sourceLayer === 'transportation') {
        const id = layer.id.toLowerCase();
        const isCasing = id.includes('casing');
        const isRail = id.includes('rail');
        const isMajor = id.includes('motorway') || id.includes('trunk') || id.includes('primary') || id.includes('secondary');
        const lineColor = isCasing
          ? '#D1D5DB'
          : isRail
            ? '#CBD5E1'
            : isMajor
              ? '#F7F6F2'
              : '#FFFFFF';

        transformed.push({
          ...layer,
          paint: {
            ...layer.paint,
            'line-color': lineColor,
          },
        });
        continue;
      }

      if (sourceLayer === 'boundary') {
        transformed.push({
          ...layer,
          paint: { ...layer.paint, 'line-color': '#CBD5E1', 'line-opacity': 0.4 },
        });
        continue;
      }
    }

    if (layer.type === 'symbol') {
      if (sourceLayer === 'poi' || sourceLayer === 'aerodrome_label' || layer.id.includes('shield')) {
        transformed.push({
          ...layer,
          layout: { ...layer.layout, visibility: 'none' },
        });
        continue;
      }

      transformed.push({
        ...layer,
        layout: {
          ...layer.layout,
          'text-transform': 'uppercase',
          'text-letter-spacing': 0.08,
        },
        paint: {
          ...layer.paint,
          'text-color': '#6B7280',
          'text-halo-color': '#EFECE6',
          'text-halo-width': 1.6,
          'text-opacity': 0.82,
        },
      });
      continue;
    }

    transformed.push(layer);
  }

  if (!hasExtrusion && style.sources.openmaptiles) {
    transformed.push({
      id: 'architectural-buildings-3d',
      type: 'fill-extrusion',
      source: 'openmaptiles',
      'source-layer': 'building',
      minzoom: 13.5,
      paint: {
        'fill-extrusion-color': '#DCD8D0',
        'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 11],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        'fill-extrusion-opacity': 0.85,
      },
    });
  }

  return {
    ...style,
    layers: transformed,
  };
}

/**
 * Transforms the base style into a Hybrid Satellite layer with subtle architectural roads and crisp white labels.
 */
export function buildHybridSatelliteStyle(style: StyleSpecification): StyleSpecification {
  const layers: LayerSpecification[] = [];
  let imageryInserted = false;

  const imageryLayer: LayerSpecification = {
    id: 'hybrid-satellite-imagery',
    type: 'raster',
    source: 'esri-world-imagery',
    paint: {
      'raster-saturation': -0.25,
      'raster-contrast': 0.08,
      'raster-brightness-max': 0.92,
    },
  };

  for (const layer of style.layers) {
    const sourceLayer = hasSourceLayer(layer) ? layer['source-layer'] : undefined;

    if (layer.type === 'background') {
      layers.push({ ...layer, paint: { ...layer.paint, 'background-color': '#0F172A' } });
      layers.push(imageryLayer);
      imageryInserted = true;
      continue;
    }

    if (layer.type === 'fill' || layer.type === 'fill-extrusion') {
      if (sourceLayer === 'building' && layer.type === 'fill-extrusion') {
        layers.push({
          ...layer,
          minzoom: 14,
          paint: {
            ...layer.paint,
            'fill-extrusion-color': '#E2E8F0',
            'fill-extrusion-opacity': 0.25,
          },
        });
      }
      continue;
    }

    if (layer.type === 'line') {
      if (sourceLayer === 'transportation' && !layer.id.toLowerCase().includes('casing')) {
        layers.push({
          ...layer,
          paint: {
            ...layer.paint,
            'line-color': 'rgba(255, 255, 255, 0.28)',
          },
        });
      }
      continue;
    }

    if (layer.type === 'symbol') {
      if (sourceLayer === 'poi' || sourceLayer === 'aerodrome_label' || layer.id.includes('shield')) {
        continue;
      }
      layers.push({
        ...layer,
        layout: {
          ...layer.layout,
          'text-transform': 'uppercase',
          'text-letter-spacing': 0.08,
        },
        paint: {
          ...layer.paint,
          'text-color': '#F8FAFC',
          'text-halo-color': 'rgba(15, 23, 42, 0.85)',
          'text-halo-width': 1.8,
        },
      });
    }
  }

  if (!imageryInserted) {
    layers.unshift(imageryLayer);
  }

  return {
    ...style,
    sources: {
      ...style.sources,
      'esri-world-imagery': {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        maxzoom: 18,
        attribution: 'Imagery © Esri',
      },
    },
    layers,
  };
}

/**
 * Ensures terrain, NH-27 corridor, focus dimming backdrop, teal project plot polygon,
 * and glowing white route layers exist in strict visual order.
 */
export function ensureCustomLayers(
  map: MapInstance,
  options: { focusActive: boolean; routeData: ReturnType<typeof buildRouteData> },
) {
  if (!map.getSource(TERRAIN_SOURCE_ID)) {
    map.addSource(TERRAIN_SOURCE_ID, {
      type: 'raster-dem',
      tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 13,
      encoding: 'terrarium',
    });
  }
  map.setTerrain(TERRAIN_CONFIG);

  if (!map.getSource('nh27-corridor')) {
    map.addSource('nh27-corridor', {
      type: 'geojson',
      data: NH27_CORRIDOR_GEOJSON,
    });
  }
  if (!map.getLayer('nh27-corridor-line')) {
    map.addLayer({
      id: 'nh27-corridor-line',
      type: 'line',
      source: 'nh27-corridor',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#C5A059',
        'line-width': 2.5,
        'line-opacity': 0.78,
      },
    });
  }

  if (!map.getSource('focus-dim-source')) {
    map.addSource('focus-dim-source', {
      type: 'geojson',
      data: WORLD_DIM_GEOJSON,
    });
  }
  if (!map.getLayer('focus-dim-layer')) {
    map.addLayer({
      id: 'focus-dim-layer',
      type: 'fill',
      source: 'focus-dim-source',
      paint: {
        'fill-color': '#180B0A',
        'fill-opacity': options.focusActive ? 0.58 : 0,
        'fill-opacity-transition': { duration: 400, delay: 0 },
      },
    });
  }

  if (!map.getSource('project-boundary')) {
    map.addSource('project-boundary', {
      type: 'geojson',
      data: PROJECT_BOUNDARY_GEOJSON,
    });
  }
  if (!map.getLayer('project-boundary-fill')) {
    map.addLayer({
      id: 'project-boundary-fill',
      type: 'fill',
      source: 'project-boundary',
      paint: {
        'fill-color': '#6B2D2B',
        'fill-opacity': 0.45,
      },
    });
  }
  if (!map.getLayer('project-boundary-outline')) {
    map.addLayer({
      id: 'project-boundary-outline',
      type: 'line',
      source: 'project-boundary',
      paint: {
        'line-color': '#C5A059',
        'line-width': 2.5,
      },
    });
  }

  if (!map.getSource('route-source')) {
    map.addSource('route-source', {
      type: 'geojson',
      data: options.routeData,
    });
  }
  if (!map.getLayer('route-glow')) {
    map.addLayer({
      id: 'route-glow',
      type: 'line',
      source: 'route-source',
      filter: ['==', ['get', 'kind'], 'road'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#C5A059',
        'line-width': 11,
        'line-blur': 4,
        'line-opacity': 0.65,
      },
    });
  }
  if (!map.getLayer('route-line')) {
    map.addLayer({
      id: 'route-line',
      type: 'line',
      source: 'route-source',
      filter: ['==', ['get', 'kind'], 'road'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#FFF8EB',
        'line-width': 4,
        'line-opacity': 1,
      },
    });
  }
  if (!map.getLayer('route-connector')) {
    map.addLayer({
      id: 'route-connector',
      type: 'line',
      source: 'route-source',
      filter: ['==', ['get', 'kind'], 'connector'],
      layout: { 'line-cap': 'round' },
      paint: {
        'line-color': '#FFF8EB',
        'line-width': 3,
        'line-dasharray': [1.5, 1.5],
      },
    });
  }
}

/**
 * Slices a GeoJSON polyline smoothly along its cumulative arc length for animated drawing.
 */
export function slicePolylineByProgress(coords: LngLatTuple[], progress: number): LngLatTuple[] {
  if (coords.length < 2 || progress <= 0) return [];
  if (progress >= 1) return coords;

  const lengths: number[] = [0];
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const dx = coords[i][0] - coords[i - 1][0];
    const dy = coords[i][1] - coords[i - 1][1];
    total += Math.hypot(dx, dy);
    lengths.push(total);
  }
  if (total === 0) return coords;

  const target = total * progress;
  const result: LngLatTuple[] = [coords[0]];
  for (let i = 1; i < coords.length; i++) {
    if (lengths[i] <= target) {
      result.push(coords[i]);
    } else {
      const segLen = lengths[i] - lengths[i - 1];
      const t = segLen > 0 ? (target - lengths[i - 1]) / segLen : 0;
      result.push([
        coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * t,
        coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * t,
      ]);
      break;
    }
  }
  return result;
}
