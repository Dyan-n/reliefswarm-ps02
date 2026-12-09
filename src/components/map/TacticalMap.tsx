import 'maplibre-gl/dist/maplibre-gl.css';
import maplibregl from 'maplibre-gl';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { SwarmState } from '../../types/domain';

interface TacticalMapProps {
  state: SwarmState;
  highlightedDecisionId: string | null;
  onSelectDecision?: (id: string) => void;
}

function buildBasinGeoJson(state: SwarmState, highlightedDecisionId: string | null) {
  return {
    flood: {
      type: 'FeatureCollection' as const,
      features: [
        {
          type: 'Feature' as const,
          properties: { label: 'Active Flood Zone' },
          geometry: { type: 'Polygon' as const, coordinates: [state.floodPolygon] },
        },
      ],
    },
    isochrone: {
      type: 'FeatureCollection' as const,
      features: [
        {
          type: 'Feature' as const,
          properties: { label: '15-Min Safe Reach' },
          geometry: { type: 'Polygon' as const, coordinates: [state.isochrone15Min] },
        },
      ],
    },
    edges: {
      type: 'FeatureCollection' as const,
      features: state.edges.map((edge) => ({
        type: 'Feature' as const,
        properties: {
          id: edge.id,
          name: edge.name,
          status: edge.status,
          passability: edge.bayesianPassability,
        },
        geometry: { type: 'LineString' as const, coordinates: edge.coordinates },
      })),
    },
    routes: {
      type: 'FeatureCollection' as const,
      features: state.decisions.map((dec) => ({
        type: 'Feature' as const,
        properties: {
          id: dec.id,
          title: dec.plainTitle,
          highlighted: dec.id === highlightedDecisionId ? 1 : 0,
          approved: dec.status === 'approved' ? 1 : 0,
        },
        geometry: { type: 'LineString' as const, coordinates: dec.routeCoordinates },
      })),
    },
    points: {
      type: 'FeatureCollection' as const,
      features: [
        ...state.depots.map((d) => ({
          type: 'Feature' as const,
          properties: { kind: 'depot', label: d.name },
          geometry: { type: 'Point' as const, coordinates: [d.lng, d.lat] },
        })),
        ...state.shelters.map((s) => ({
          type: 'Feature' as const,
          properties: {
            kind: s.isolatedByRoad ? 'shelter_isolated' : 'shelter',
            label: `${s.name} (${s.population})`,
          },
          geometry: { type: 'Point' as const, coordinates: [s.lng, s.lat] },
        })),
        {
          type: 'Feature' as const,
          properties: { kind: 'staging', label: 'Boat / UAV Pier S2' },
          geometry: { type: 'Point' as const, coordinates: [80.246, 13.058] },
        },
      ],
    },
  };
}

function hasWebGLContext(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const testCanvas = document.createElement('canvas');
    return Boolean(
      testCanvas.getContext('webgl2') || testCanvas.getContext('webgl')
    );
  } catch {
    return false;
  }
}

/**
 * Interactive MapLibre GL JS basin map with zero external tile requirements (offline-safe)
 * and automatic accessible SVG fallback if WebGL is disabled or lost.
 */
export const TacticalMap: React.FC<TacticalMapProps> = ({
  state,
  highlightedDecisionId,
  onSelectDecision,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [webglReady, setWebglReady] = useState<boolean>(() => hasWebGLContext());
  const [showIsochrone, setShowIsochrone] = useState(true);

  const geo = useMemo(
    () => buildBasinGeoJson(state, highlightedDecisionId),
    [state, highlightedDecisionId]
  );
  const latestGeoRef = useRef(geo);
  useEffect(() => {
    latestGeoRef.current = geo;
  }, [geo]);

  // Convert [lng, lat] to SVG viewBox (0..700, 0..340) for non-WebGL fallback
  const toSvgPoint = (lng: number, lat: number): [number, number] => {
    const x = ((lng - 80.165) / (80.285 - 80.165)) * 700;
    const y = (1 - (lat - 12.995) / (13.068 - 12.995)) * 340;
    return [Number(x.toFixed(1)), Number(y.toFixed(1))];
  };

  useEffect(() => {
    if (!webglReady) return;
    const el = containerRef.current;
    if (!el) return;

    let disposed = false;
    const map = new maplibregl.Map({
      container: el,
      center: [80.232, 13.030],
      zoom: 12.1,
      attributionControl: false,
      style: {
        version: 8,
        sources: {},
        layers: [
          {
            id: 'basin-bg',
            type: 'background',
            paint: { 'background-color': '#161e2c' },
          },
        ],
      },
    });

    const canvas = map.getCanvas();
    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      if (!disposed) setWebglReady(false);
    };
    canvas.addEventListener('webglcontextlost', onContextLost);

    map.on('error', (evt) => {
      console.warn('MapLibre fallback triggered:', evt?.error?.message ?? evt);
      if (!disposed) setWebglReady(false);
    });

    map.on('load', () => {
      const currentGeo = latestGeoRef.current;
      map.addSource('isochrone', { type: 'geojson', data: currentGeo.isochrone });
      map.addSource('flood', { type: 'geojson', data: currentGeo.flood });
      map.addSource('edges', { type: 'geojson', data: currentGeo.edges });
      map.addSource('routes', { type: 'geojson', data: currentGeo.routes });
      map.addSource('points', { type: 'geojson', data: currentGeo.points });

      map.addLayer({
        id: 'isochrone-fill',
        type: 'fill',
        source: 'isochrone',
        paint: { 'fill-color': '#38bdf8', 'fill-opacity': 0.08 },
      });
      map.addLayer({
        id: 'isochrone-line',
        type: 'line',
        source: 'isochrone',
        paint: { 'line-color': '#38bdf8', 'line-width': 1.5, 'line-dasharray': [4, 3] },
      });
      map.addLayer({
        id: 'flood-fill',
        type: 'fill',
        source: 'flood',
        paint: { 'fill-color': '#ef4444', 'fill-opacity': 0.22 },
      });
      map.addLayer({
        id: 'flood-line',
        type: 'line',
        source: 'flood',
        paint: { 'line-color': '#f87171', 'line-width': 1.8, 'line-dasharray': [5, 4] },
      });

      map.addLayer({
        id: 'edges-layer',
        type: 'line',
        source: 'edges',
        paint: {
          'line-color': [
            'match',
            ['get', 'status'],
            'closed',
            '#ef4444',
            'degraded',
            '#f59e0b',
            '#10b981',
          ],
          'line-width': 3.5,
          'line-opacity': 0.85,
        },
      });

      map.addLayer({
        id: 'routes-layer',
        type: 'line',
        source: 'routes',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': [
            'case',
            ['==', ['get', 'approved'], 1],
            '#34d399',
            '#38bdf8',
          ],
          'line-width': ['case', ['==', ['get', 'highlighted'], 1], 7, 4],
          'line-opacity': ['case', ['==', ['get', 'highlighted'], 1], 1, 0.82],
        },
      });

      map.addLayer({
        id: 'points-circle',
        type: 'circle',
        source: 'points',
        paint: {
          'circle-radius': 8,
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
          'circle-color': [
            'match',
            ['get', 'kind'],
            'depot',
            '#0ea5e9',
            'staging',
            '#06b6d4',
            'shelter_isolated',
            '#a78bfa',
            '#f59e0b',
          ],
        },
      });
    });

    mapRef.current = map;

    return () => {
      disposed = true;
      canvas.removeEventListener('webglcontextlost', onContextLost);
      map.remove();
      mapRef.current = null;
    };
  }, [webglReady]);

  // Push live state & hover highlights into MapLibre GeoJSON sources cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;

    const setSrc = (id: string, data: unknown) => {
      const src = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
      if (src) src.setData(data as GeoJSON.GeoJSON);
    };

    setSrc('flood', geo.flood);
    setSrc('isochrone', geo.isochrone);
    setSrc('edges', geo.edges);
    setSrc('routes', geo.routes);
    setSrc('points', geo.points);

    if (map.getLayer('isochrone-fill')) {
      map.setLayoutProperty('isochrone-fill', 'visibility', showIsochrone ? 'visible' : 'none');
      map.setLayoutProperty('isochrone-line', 'visibility', showIsochrone ? 'visible' : 'none');
    }
  }, [geo, showIsochrone]);

  return (
    <section
      aria-label="Live road and flood delivery map"
      className="rounded-2xl bg-[#121618] border border-[#242e33] overflow-hidden shadow-inner"
    >
      <div className="px-4 py-2.5 border-b border-[#222a2e] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="font-semibold text-white flex flex-wrap items-center gap-2">
          <span>Basin Tactical Map</span>
          <span className="px-2 py-0.5 rounded-full bg-[#181f22] border border-[#2a353a] text-emerald-300 font-normal">
            {webglReady ? 'MapLibre Offline Vector' : 'Vector Basin View'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-slate-300">
          <button
            type="button"
            onClick={() => setShowIsochrone((v) => !v)}
            aria-pressed={showIsochrone}
            className="smooth-btn px-2.5 py-1 rounded-lg bg-[#181f22] border border-[#2a353a] text-emerald-300 hover:border-emerald-400/50"
          >
            {showIsochrone ? 'Hide 15-Min Reach' : 'Show 15-Min Reach'}
          </button>
          <span className="inline-flex items-center gap-1">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-emerald-400" />
            Safe
          </span>
          <span className="inline-flex items-center gap-1">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-rose-500" />
            Flooded
          </span>
          <span className="inline-flex items-center gap-1">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-sky-400" />
            Route
          </span>
        </div>
      </div>

      <div className="relative p-3">
        {webglReady ? (
          <div
            ref={containerRef}
            className="w-full h-[290px] sm:h-[330px] rounded-xl overflow-hidden border border-[#232b2f]"
          />
        ) : (
          <svg
            viewBox="0 0 700 340"
            role="img"
            aria-label="South Basin Flood Road Network and Relief Routes"
            className="w-full h-auto rounded-xl bg-[#0e1214] border border-[#232b2f]"
          >
            <defs>
              <pattern id="basin-grid" width="35" height="35" patternUnits="userSpaceOnUse">
                <path d="M 35 0 L 0 0 0 35" fill="none" stroke="rgba(148,163,184,0.08)" strokeWidth="1" />
              </pattern>
            </defs>
            <rect width="700" height="340" fill="url(#basin-grid)" />

            {showIsochrone && (
              <polygon
                points={state.isochrone15Min.map(([lng, lat]) => toSvgPoint(lng, lat).join(',')).join(' ')}
                fill="rgba(56, 189, 248, 0.07)"
                stroke="rgba(56, 189, 248, 0.4)"
                strokeDasharray="5 4"
              />
            )}

            <polygon
              points={state.floodPolygon.map(([lng, lat]) => toSvgPoint(lng, lat).join(',')).join(' ')}
              fill="rgba(239, 68, 68, 0.18)"
              stroke="rgba(248, 113, 113, 0.65)"
              strokeDasharray="6 4"
            />
            <text x="330" y="195" textAnchor="middle" fill="#fca5a5" fontSize="12" fontWeight="600">
              FLOOD ZONE
            </text>

            {state.edges.map((edge) => {
              const pts = edge.coordinates.map(([lng, lat]) => toSvgPoint(lng, lat).join(',')).join(' ');
              const color =
                edge.status === 'closed' ? '#ef4444' : edge.status === 'degraded' ? '#f59e0b' : '#10b981';
              return (
                <polyline
                  key={edge.id}
                  points={pts}
                  fill="none"
                  stroke={color}
                  strokeWidth={edge.status === 'closed' ? 3 : 3.5}
                  strokeDasharray={edge.status === 'passable' ? undefined : '6 5'}
                  opacity={0.82}
                />
              );
            })}

            {state.decisions.map((dec) => {
              const pts = dec.routeCoordinates.map(([lng, lat]) => toSvgPoint(lng, lat).join(',')).join(' ');
              const active = dec.id === highlightedDecisionId;
              return (
                <polyline
                  key={dec.id}
                  points={pts}
                  fill="none"
                  stroke={dec.status === 'approved' ? '#34d399' : '#38bdf8'}
                  strokeWidth={active ? 6.5 : 4}
                  strokeLinecap="round"
                  opacity={active ? 1 : 0.85}
                  className="cursor-pointer"
                  onClick={() => onSelectDecision?.(dec.id)}
                />
              );
            })}

            {state.depots.map((d) => {
              const [x, y] = toSvgPoint(d.lng, d.lat);
              return (
                <g key={d.id} transform={`translate(${x},${y})`}>
                  <circle r="10" fill="#0ea5e9" stroke="#ffffff" strokeWidth="2" />
                  <text y="24" textAnchor="middle" fill="#e2e8f0" fontSize="12" fontWeight="600">
                    {d.name.split('(')[0].trim()}
                  </text>
                </g>
              );
            })}

            {state.shelters.map((s) => {
              const [x, y] = toSvgPoint(s.lng, s.lat);
              return (
                <g key={s.id} transform={`translate(${x},${y})`}>
                  <circle
                    r="10"
                    fill={s.isolatedByRoad ? '#8b5cf6' : '#f59e0b'}
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  <text y="-15" textAnchor="middle" fill="#fde68a" fontSize="12" fontWeight="600">
                    {s.name.split(' ')[0]} ({s.population})
                  </text>
                </g>
              );
            })}
          </svg>
        )}

        {/* Accessible Overlay Legend Chips */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 px-1">
          <span>
            Closed Roads:{' '}
            <strong className="text-rose-300">
              {state.edges.filter((e) => e.status === 'closed').map((e) => e.name).join(', ') || 'None'}
            </strong>
          </span>
          <span>
            Active Routes: <strong className="text-sky-300">{state.decisions.length}</strong>
          </span>
        </div>
      </div>
    </section>
  );
};
