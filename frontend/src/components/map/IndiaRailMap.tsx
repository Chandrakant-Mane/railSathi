'use client';

import dynamic from 'next/dynamic';
import type { IndiaRailMapProps } from './IndiaRailMapLeaflet';

const DynamicLeafletMap = dynamic(() => import('./IndiaRailMapLeaflet'), {
  ssr: false,
  loading: () => (
    <div className="absolute inset-0 w-full h-full bg-light-surface-container-low flex items-center justify-center">
      <span className="font-label text-label-sm text-light-on-surface-variant">
        Loading India Rail Map…
      </span>
    </div>
  ),
});

export function IndiaRailMap(props: IndiaRailMapProps) {
  return <DynamicLeafletMap {...props} />;
}
