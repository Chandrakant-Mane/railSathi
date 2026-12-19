'use client';

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { envConfig } from '@/config/envConfig';
import type { RouteGeometry, SignalMode } from '@/schemas/railSchemas';
import { snapToPolyline } from '@/util/geoSnapUtil';

export interface IndiaRailMapProps {
  geometry: RouteGeometry | null;
  leg2Geometry?: RouteGeometry | null;
  liveGpsCoords?: [number, number] | null;
  preferUserGps?: boolean;
  signalMode?: SignalMode;
  uncertaintyKm?: number;
  highlightStationCode?: string;
  compact?: boolean;
}

type MapStyle = 'street' | 'satellite' | 'terrain';

const TILE_SOURCES: Record<MapStyle, { url: string; attribution: string }> = {
  street: {
    url: envConfig.baseMapTileUrl,
    attribution: envConfig.baseMapAttribution,
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri',
  },
  terrain: {
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenTopoMap',
  },
};

export default function IndiaRailMapLeaflet({
  geometry,
  leg2Geometry = null,
  liveGpsCoords,
  preferUserGps = false,
  signalMode = 'GPS_STRONG',
  uncertaintyKm = 0,
  highlightStationCode,
  compact = false,
}: IndiaRailMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.TileLayer | null>(null);
  const railLayerRef = useRef<L.TileLayer | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const lastFitKeyRef = useRef<string>('');

  const [mapStyle, setMapStyle] = useState<MapStyle>('street');
  const [showRailOverlay, setShowRailOverlay] = useState(true);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter = liveGpsCoords ?? envConfig.mapDefaultCenter;
    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: liveGpsCoords ? 13 : envConfig.mapDefaultZoom,
      zoomControl: false,
      attributionControl: false,
    });

    baseLayerRef.current = L.tileLayer(TILE_SOURCES.street.url, {
      attribution: TILE_SOURCES.street.attribution,
      maxZoom: 18,
    }).addTo(map);

    railLayerRef.current = L.tileLayer(envConfig.railwayTileUrl, {
      attribution: envConfig.railwayAttribution,
      maxZoom: 18,
      opacity: 0.72,
    }).addTo(map);

    overlayGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    setTimeout(() => map.invalidateSize(), 50);

    return () => {
      map.remove();
      mapRef.current = null;
      baseLayerRef.current = null;
      railLayerRef.current = null;
      overlayGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (baseLayerRef.current) {
      map.removeLayer(baseLayerRef.current);
    }
    const cfg = TILE_SOURCES[mapStyle];
    baseLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: 18,
    }).addTo(map);
    baseLayerRef.current.bringToBack();
  }, [mapStyle]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (showRailOverlay && !railLayerRef.current) {
      railLayerRef.current = L.tileLayer(envConfig.railwayTileUrl, {
        attribution: envConfig.railwayAttribution,
        maxZoom: 18,
        opacity: 0.72,
      }).addTo(map);
    } else if (!showRailOverlay && railLayerRef.current) {
      map.removeLayer(railLayerRef.current);
      railLayerRef.current = null;
    }
  }, [showRailOverlay]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = overlayGroupRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    const allCoords: Array<[number, number]> = geometry
      ? [
          ...geometry.completedCoords,
          ...geometry.upcomingCoords,
          ...(geometry.onwardCoords ?? []),
        ]
      : [];

    if (geometry) {
      if (geometry.completedCoords.length >= 2) {
        L.polyline(geometry.completedCoords, {
          color: '#FFFFFF',
          weight: 8,
          opacity: 0.9,
        }).addTo(layer);
        L.polyline(geometry.completedCoords, {
          color: '#5B4FE9',
          weight: 4.5,
        }).addTo(layer);
      }

      if (geometry.upcomingCoords.length >= 2) {
        L.polyline(geometry.upcomingCoords, {
          color: '#FFFFFF',
          weight: 7,
          opacity: 0.85,
        }).addTo(layer);
        L.polyline(geometry.upcomingCoords, {
          color: '#5B4FE9',
          weight: 3.5,
          dashArray: '6 5',
        }).addTo(layer);
      }

      if (geometry.onwardCoords && geometry.onwardCoords.length >= 2) {
        L.polyline(geometry.onwardCoords, {
          color: '#94A3B8',
          weight: 3,
          dashArray: '6 5',
        }).addTo(layer);
      }
    }

    if (leg2Geometry) {
      if (leg2Geometry.completedCoords.length >= 2) {
        L.polyline(leg2Geometry.completedCoords, {
          color: '#FFFFFF',
          weight: 8,
          opacity: 0.9,
        }).addTo(layer);
        L.polyline(leg2Geometry.completedCoords, {
          color: '#059669',
          weight: 4.5,
        }).addTo(layer);
      }
      if (leg2Geometry.upcomingCoords.length >= 2) {
        L.polyline(leg2Geometry.upcomingCoords, {
          color: '#FFFFFF',
          weight: 7,
          opacity: 0.85,
        }).addTo(layer);
        L.polyline(leg2Geometry.upcomingCoords, {
          color: '#059669',
          weight: 3.5,
          dashArray: '6 5',
        }).addTo(layer);
      }
      for (const st of leg2Geometry.stations) {
        const isEnd = st.role === 'ORIGIN' || st.role === 'DESTINATION' || st.role === 'CURRENT';
        const marker = L.circleMarker([st.lat, st.lon], {
          radius: isEnd ? 6.5 : 5,
          color: '#059669',
          weight: 2.5,
          fillColor: st.role === 'DESTINATION' ? '#059669' : '#FFFFFF',
          fillOpacity: 1,
        }).addTo(layer);
        marker.bindTooltip(st.name, {
          permanent: true,
          direction: 'right',
          offset: [8, 0],
          className: `rs-station-label${isEnd ? ' rs-station-label-active' : ''}`,
        });
      }
      if (leg2Geometry.currentPosition) {
        const leg2Icon = L.divIcon({
          className: '',
          iconSize: [24, 24],
          iconAnchor: [12, 12],
          html: `<div style="position:relative;width:24px;height:24px;display:flex;align-items:center;justify-content:center;">
                   <span class="train-pulse" style="position:absolute;inset:0;border-radius:9999px;background:#059669;"></span>
                   <span style="position:relative;width:12px;height:12px;border-radius:9999px;background:#059669;border:3px solid #FFFFFF;box-shadow:0 1px 4px rgba(0,0,0,0.3);"></span>
                 </div>`,
        });
        L.marker(leg2Geometry.currentPosition, { icon: leg2Icon })
          .bindTooltip(`Leg 2: ${leg2Geometry.trainNo}`, {
            permanent: false,
            direction: 'top',
            offset: [0, -12],
            className: 'rs-station-label',
          })
          .addTo(layer);
      }
    }

    if (geometry) {

      for (const st of geometry.stations) {
        const isHighlight =
          highlightStationCode ? st.code === highlightStationCode : st.role === 'CURRENT';
        const isDest = st.role === 'DESTINATION';
        const isJunction = st.role === 'JUNCTION';

        const marker = L.circleMarker([st.lat, st.lon], {
          radius: isHighlight || isJunction ? 7 : 5.5,
          color: isJunction ? '#B45309' : isDest ? '#FFFFFF' : '#5B4FE9',
          weight: 2.5,
          fillColor: isDest ? '#5B4FE9' : '#FFFFFF',
          fillOpacity: 1,
        }).addTo(layer);

        if (!compact || st.role !== 'INTERMEDIATE') {
          marker.bindTooltip(st.name, {
            permanent: true,
            direction: st.role === 'ORIGIN' ? 'top' : 'right',
            offset: [6, 0],
            className: isHighlight
              ? 'rs-station-label rs-station-label-active'
              : isDest
                ? 'rs-station-label rs-station-label-dest'
                : 'rs-station-label',
          });
        }
      }
    }

    const activePos = preferUserGps
      ? liveGpsCoords
        ? allCoords.length >= 2
          ? snapToPolyline(liveGpsCoords, allCoords)
          : liveGpsCoords
        : geometry?.currentPosition ?? null
      : geometry?.currentPosition ??
        (liveGpsCoords
          ? allCoords.length >= 2
            ? snapToPolyline(liveGpsCoords, allCoords)
            : liveGpsCoords
          : null);

    if (activePos) {
      const isDeadReckoning = signalMode === 'DEAD_RECKONING';

      if (isDeadReckoning && uncertaintyKm > 0) {
        L.circle(activePos, {
          radius: uncertaintyKm * 1000,
          color: '#B45309',
          weight: 2,
          dashArray: '5 4',
          fillColor: '#FEF3C7',
          fillOpacity: 0.45,
        }).addTo(layer);
      }

      const pulseIcon = L.divIcon({
        className: '',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        html: isDeadReckoning
          ? `<div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
               <span class="pulse-ring" style="position:absolute;inset:0;border-radius:9999px;background:#FEF3C7;border:2px solid #B45309;"></span>
               <span style="position:relative;width:14px;height:14px;border-radius:9999px;background:#B45309;border:3px solid #FFFFFF;box-shadow:0 1px 4px rgba(0,0,0,0.25);"></span>
             </div>`
          : `<div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
               <span class="train-pulse" style="position:absolute;inset:0;border-radius:9999px;background:#2563EB;"></span>
               <span style="position:relative;width:14px;height:14px;border-radius:9999px;background:#2563EB;border:3px solid #FFFFFF;box-shadow:0 1px 4px rgba(0,0,0,0.3);"></span>
             </div>`,
      });

      const marker = L.marker(activePos, { icon: pulseIcon }).addTo(layer);
      if (isDeadReckoning && uncertaintyKm > 0) {
        marker.bindTooltip(`Est ±${uncertaintyKm} km`, {
          permanent: true,
          direction: 'top',
          offset: [0, -14],
          className: 'rs-station-label',
        });
      } else if (liveGpsCoords && allCoords.length < 2) {
        marker.bindTooltip('Your Live Location', {
          permanent: true,
          direction: 'top',
          offset: [0, -14],
          className: 'rs-station-label rs-station-label-active',
        });
      }
    }

    const combinedCoords: Array<[number, number]> = [
      ...allCoords,
      ...(leg2Geometry
        ? [...leg2Geometry.completedCoords, ...leg2Geometry.upcomingCoords]
        : []),
    ];

    const fitKey = `${geometry?.trainNo ?? ''}|${leg2Geometry?.trainNo ?? ''}|${preferUserGps}`;
    if (lastFitKeyRef.current !== fitKey) {
      if (preferUserGps && liveGpsCoords) {
        map.setView(liveGpsCoords, 14, { animate: true });
        lastFitKeyRef.current = fitKey;
      } else if (combinedCoords.length >= 2 && leg2Geometry) {
        const bounds = L.latLngBounds(combinedCoords);
        map.fitBounds(bounds, { padding: [36, 36], maxZoom: compact ? 10 : 12 });
        lastFitKeyRef.current = fitKey;
      } else if (geometry?.currentPosition) {
        map.setView(geometry.currentPosition, compact ? 10 : 11, { animate: true });
        lastFitKeyRef.current = fitKey;
      } else if (allCoords.length >= 2) {
        const bounds = L.latLngBounds(allCoords);
        map.fitBounds(bounds, { padding: [36, 36], maxZoom: compact ? 8 : 9 });
        lastFitKeyRef.current = fitKey;
      } else if (liveGpsCoords) {
        map.setView(liveGpsCoords, 13);
        lastFitKeyRef.current = fitKey;
      }
    }
  }, [geometry, leg2Geometry, liveGpsCoords, preferUserGps, signalMode, uncertaintyKm, highlightStationCode, compact]);

  const handleRecenter = () => {
    const map = mapRef.current;
    if (!map) return;
    if (preferUserGps && liveGpsCoords) {
      map.setView(liveGpsCoords, 14, { animate: true });
      return;
    }
    if (geometry?.currentPosition) {
      map.setView(geometry.currentPosition, 11, { animate: true });
      return;
    }
    if (liveGpsCoords) {
      map.setView(liveGpsCoords, 14, { animate: true });
    }
  };

  return (
    <div className="absolute inset-0 w-full h-full">
      <div ref={containerRef} className="absolute inset-0 w-full h-full z-0" />

      <div className="absolute bottom-2 left-2 z-20 flex flex-wrap items-center gap-1 bg-light-surface-container-lowest/95 border border-light-outline-variant rounded-md p-1 shadow-sm">
        {(['street', 'satellite', 'terrain'] as const).map((style) => (
          <button
            key={style}
            type="button"
            onClick={() => setMapStyle(style)}
            className={`px-2 py-0.5 rounded font-label text-label-sm capitalize transition-colors ${
              mapStyle === style
                ? 'bg-light-primary text-light-on-primary'
                : 'text-light-on-surface-variant hover:bg-light-surface-container-low'
            }`}
          >
            {style === 'street' ? 'Map' : style}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setShowRailOverlay((v) => !v)}
          className={`px-2 py-0.5 rounded font-label text-label-sm transition-colors ${
            showRailOverlay
              ? 'bg-light-primary-container text-light-on-primary-container'
              : 'text-light-on-surface-variant hover:bg-light-surface-container-low'
          }`}
        >
          Rail
        </button>
      </div>

      <div className="absolute bottom-2 right-2 z-20 flex flex-col gap-1">
        <button
          type="button"
          aria-label="Center on live location"
          onClick={handleRecenter}
          className="w-8 h-8 rounded-md bg-light-surface-container-lowest/95 border border-light-outline-variant text-light-primary flex items-center justify-center shadow-sm hover:bg-light-surface-container-low"
        >
          <span className="material-symbols-outlined text-title-sm">my_location</span>
        </button>
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => mapRef.current?.zoomIn()}
          className="w-8 h-8 rounded-md bg-light-surface-container-lowest/95 border border-light-outline-variant text-light-on-surface flex items-center justify-center shadow-sm hover:bg-light-surface-container-low"
        >
          <span className="material-symbols-outlined text-title-sm">add</span>
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => mapRef.current?.zoomOut()}
          className="w-8 h-8 rounded-md bg-light-surface-container-lowest/95 border border-light-outline-variant text-light-on-surface flex items-center justify-center shadow-sm hover:bg-light-surface-container-low"
        >
          <span className="material-symbols-outlined text-title-sm">remove</span>
        </button>
      </div>
    </div>
  );
}
