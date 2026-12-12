import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';

export interface MapPoint {
  id: string;
  lat: number;
  lng: number;
  label: string;
  kind: 'office' | 'zone' | 'person' | 'me' | 'picked';
  /** Highlighted (a chosen pickup area, for example). */
  active?: boolean;
  /** Small number drawn on the pin (stop order). */
  badge?: string;
}

export interface MapViewProps {
  points: MapPoint[];
  /** Draw a line through the points in order (a ride's route). */
  route?: boolean;
  /** Clicking the map reports the spot (choosing a place's position). */
  onPick?(at: { lat: number; lng: number }): void;
  /** Clicking a pin reports its id (choosing a pickup area). */
  onPointClick?(id: string): void;
  height?: number;
  /** Accessible description of what the map shows; the same information is always also given as text. */
  label: string;
}

/**
 * Tiles come from OpenStreetMap by default (no key). Set VITE_MAP_TILES_URL and VITE_MAP_ATTRIBUTION to use a
 * commercial tile provider in production; the server's Content-Security-Policy must allow its origin (MAP_TILE_ORIGINS).
 */
const TILES = import.meta.env.VITE_MAP_TILES_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION =
  import.meta.env.VITE_MAP_ATTRIBUTION ||
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const INDIA_CENTRE: L.LatLngTuple = [12.9716, 77.5946];

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function icon(p: MapPoint): L.DivIcon {
  const glyph = p.kind === 'office' ? '🏢' : p.kind === 'person' ? '🚗' : p.kind === 'me' ? '•' : (p.badge ?? '');
  return L.divIcon({
    className: '',
    html: `<span class="map-pin map-pin-${p.kind}${p.active ? ' active' : ''}"><b>${escape(glyph)}</b></span>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -14],
  });
}

export default function MapView({ points, route, onPick, onPointClick, height = 260, label }: MapViewProps) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const fitted = useRef('');
  const pick = useRef(onPick);
  const clickPoint = useRef(onPointClick);
  useEffect(() => {
    pick.current = onPick;
    clickPoint.current = onPointClick;
  });

  // Create the map once.
  useEffect(() => {
    if (!box.current) return;
    const m = L.map(box.current, { scrollWheelZoom: false, zoomControl: true, attributionControl: true }).setView(
      INDIA_CENTRE,
      11,
    );
    // Tile servers require a referrer; send only this site's origin, never the page path.
    L.tileLayer(TILES, {
      attribution: ATTRIBUTION,
      maxZoom: 18,
      referrerPolicy: 'strict-origin',
    } as L.TileLayerOptions).addTo(m);
    // Scroll-wheel zoom only after the person clicks into the map, so scrolling the page never gets stuck on it.
    m.on('focus click', () => m.scrollWheelZoom.enable());
    m.on('blur mouseout', () => m.scrollWheelZoom.disable());
    m.on('click', (e: L.LeafletMouseEvent) =>
      pick.current?.({ lat: +e.latlng.lat.toFixed(5), lng: +e.latlng.lng.toFixed(5) }),
    );
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    // The box may get its size after first paint (cards, dialogs): measure again.
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => m.invalidateSize()) : null;
    ro?.observe(box.current);
    return () => {
      ro?.disconnect();
      m.remove();
      map.current = null;
    };
  }, []);

  // Draw the pins and the route when what they show changes (pages re-render often; redrawing would replay the drop-in).
  const signature = JSON.stringify(points);
  const pointsRef = useRef(points);
  pointsRef.current = points;
  useEffect(() => {
    const m = map.current;
    const g = layer.current;
    if (!m || !g) return;
    g.clearLayers();
    const valid = pointsRef.current.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
    if (route && valid.length > 1) {
      L.polyline(
        valid.map((p) => [p.lat, p.lng] as L.LatLngTuple),
        { color: '#0f8a65', weight: 5, opacity: 0.85, dashArray: '1 10', lineCap: 'round', className: 'map-route' },
      ).addTo(g);
    }
    for (const p of valid) {
      const marker = L.marker([p.lat, p.lng], { icon: icon(p), title: p.label, keyboard: true, riseOnHover: true })
        .bindTooltip(escape(p.label), { direction: 'top', offset: [0, -12] })
        .addTo(g);
      marker.on('click', () => clickPoint.current?.(p.id));
    }
    // Fit to the points when the set of places changes (not on every refresh of a moving position).
    const key = valid.map((p) => p.id).join('|');
    if (key && key !== fitted.current) {
      fitted.current = key;
      if (valid.length === 1) m.setView([valid[0].lat, valid[0].lng], Math.max(m.getZoom(), 13));
      else
        m.fitBounds(L.latLngBounds(valid.map((p) => [p.lat, p.lng] as L.LatLngTuple)), {
          padding: [36, 36],
          maxZoom: 14,
        });
    }
  }, [signature, route]);

  return (
    <div
      ref={box}
      className={`map-view${onPick ? ' map-pickable' : ''}`}
      style={{ height }}
      role="region"
      aria-label={label}
    />
  );
}
