import { lazy, Suspense } from 'react';
import type { MapViewProps } from './MapView';
import { Skeleton } from './ui';

export type { MapPoint } from './MapView';

// Leaflet is only downloaded when a page actually shows a map.
const MapView = lazy(() => import('./MapView'));

/** An interactive map (drag, zoom, tap pins). Always paired with the same information as text on the page. */
export function InteractiveMap(props: MapViewProps) {
  // jsdom (tests) has no layout engine for a real map.
  if (import.meta.env.MODE === 'test')
    return <div className="map-view" role="region" aria-label={props.label} style={{ height: props.height ?? 260 }} />;
  return (
    <Suspense fallback={<Skeleton height={props.height ?? 260} style={{ borderRadius: 'var(--radius-md)' }} />}>
      <MapView {...props} />
    </Suspense>
  );
}
