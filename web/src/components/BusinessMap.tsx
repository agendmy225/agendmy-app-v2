// Mapa (OpenStreetMap via Leaflet) com os estabelecimentos.
import { useEffect, useRef, type ReactNode } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Business } from '../lib/types';
import { resolveImage } from '../lib/images';
import { ratingText } from '../lib/format';
import { initials } from './ui';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

const pinHtml = (b: Business, logoUrl: string | null) => {
  const face = logoUrl ? `<img src="${esc(logoUrl)}" alt="">` : esc(initials(b.name));
  const rate = Number(b.rating) > 0 ? `<span class="pin-rate">${ratingText(b.rating)}</span>` : '';
  return `<div class="pin"><div class="pin-face">${face}</div>${rate}</div>`;
};

interface Props {
  businesses: Business[];
  me?: { lat: number; lon: number } | null;
  onSelect?: (b: Business) => void;
  tall?: boolean;
  zoom?: number;
  interactive?: boolean;
  emptyText?: string;
  children?: ReactNode;
}

export const BusinessMap = ({ businesses, me, onSelect, tall, zoom, interactive = true, emptyText, children }: Props) => {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, {
      zoomControl: interactive,
      attributionControl: true,
      dragging: interactive,
      scrollWheelZoom: false,
      touchZoom: interactive,
      doubleClickZoom: interactive,
      boxZoom: false,
      keyboard: interactive,
    }).setView([-14.235, -51.9253], 4);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      m.remove();
      map.current = null;
    };
  }, [interactive]);

  useEffect(() => {
    const m = map.current;
    const g = layer.current;
    if (!m || !g) return;
    let alive = true;
    g.clearLayers();
    const pts: L.LatLngExpression[] = [];
    const withLoc = businesses.filter((b) => b.location && b.location.latitude && b.location.longitude);
    withLoc.forEach((b) => {
      const ll: L.LatLngExpression = [b.location!.latitude, b.location!.longitude];
      pts.push(ll);
      const icon = L.divIcon({ html: pinHtml(b, null), className: '', iconSize: [44, 44], iconAnchor: [22, 22] });
      const mk = L.marker(ll, { icon, title: b.name, keyboard: interactive }).addTo(g);
      mk.on('click', () => selectRef.current && selectRef.current(b));
      const logo = b.logo || b.imageUrl;
      if (logo) {
        resolveImage(logo).then((url) => {
          if (alive && url) mk.setIcon(L.divIcon({ html: pinHtml(b, url), className: '', iconSize: [44, 44], iconAnchor: [22, 22] }));
        });
      }
    });
    if (me) {
      const ll: L.LatLngExpression = [me.lat, me.lon];
      L.marker(ll, {
        icon: L.divIcon({ html: '<div class="pin me"><div class="pin-face"></div></div>', className: '', iconSize: [44, 44], iconAnchor: [22, 22] }),
        interactive: false,
        zIndexOffset: -100,
      }).addTo(g);
      if (!pts.length) pts.push(ll);
    }
    if (pts.length === 1) m.setView(pts[0], zoom || 15);
    else if (pts.length > 1) m.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 15 });
    return () => {
      alive = false;
    };
  }, [businesses, me, zoom, interactive]);

  const hasPins = businesses.some((b) => b.location && b.location.latitude);
  return (
    <div className={`map-wrap${tall ? ' tall' : ''}`}>
      <div ref={el} className="map" />
      {!hasPins && emptyText ? <div className="map-empty">{emptyText}</div> : null}
      {children}
    </div>
  );
};
