'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { envConfig } from '@/config/envConfig';
import type { RouteGeometry, SignalMode } from '@/schemas/railSchemas';
import { snapToPolyline } from '@/util/geoSnapUtil';

export interface IndiaRailMapProps {
  geometry: RouteGeometry | null;
  liveGpsCoords?: [number, number] | null;
  signalMode?: SignalMode;
  uncertaintyKm?: number;
  highlightStationCode?: string;
  compact?: boolean;
}

export default function IndiaRailMapLeaflet({
  geometry,
  liveGpsCoords,
  signalMode = 'GPS_STRONG',
  uncertaintyKm = 0,
  highlightStationCode,
  compact = false,
}: IndiaRailMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: envConfig.mapDefaultCenter,
      zoom: envConfig.mapDefaultZoom,
      zoomControl: false,
      attributionControl: false,
    });

    L.tileLayer(envConfig.baseMapTileUrl, {
      attribution: envConfig.baseMapAttribution,
      maxZoom: 18,
    }).addTo(map);

    L.tileLayer(envConfig.railwayTileUrl, {
      attribution: envConfig.railwayAttribution,
      maxZoom: 18,
      opacity: 0.72,
    }).addTo(map);

    overlayGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      overlayGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = overlayGroupRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    if (!geometry) return;

    const allCoords: Array<[number, number]> = [
      ...geometry.completedCoords,
      ...geometry.upcomingCoords,
      ...(geometry.onwardCoords ?? []),
    ];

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

    const snappedPos = liveGpsCoords
      ? snapToPolyline(liveGpsCoords, allCoords)
      : geometry.currentPosition;

    const isDeadReckoning = signalMode === 'DEAD_RECKONING';

    if (isDeadReckoning && uncertaintyKm > 0) {
      L.circle(snappedPos, {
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
             <span class="train-pulse" style="position:absolute;inset:0;border-radius:9999px;background:#5B4FE9;"></span>
             <span style="position:relative;width:14px;height:14px;border-radius:9999px;background:#5B4FE9;border:3px solid #FFFFFF;box-shadow:0 1px 4px rgba(0,0,0,0.25);"></span>
           </div>`,
    });

    const trainMarker = L.marker(snappedPos, { icon: pulseIcon }).addTo(layer);
    if (isDeadReckoning && uncertaintyKm > 0) {
      trainMarker.bindTooltip(`Est ±${uncertaintyKm} km`, {
        permanent: true,
        direction: 'top',
        offset: [0, -14],
        className: 'rs-station-label',
      });
    }

    if (allCoords.length >= 2) {
      const bounds = L.latLngBounds(allCoords);
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: compact ? 8 : 9 });
    }
  }, [geometry, liveGpsCoords, signalMode, uncertaintyKm, highlightStationCode, compact]);

  return <div ref={containerRef} className="absolute inset-0 w-full h-full z-0" />;
}
