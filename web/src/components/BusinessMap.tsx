// Mapa (OpenStreetMap via Leaflet) com os estabelecimentos.
import { useEffect, useRef, type ReactNode } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Business } from '../lib/types';
import { resolveImage } from '../lib/images';
import { ratingText } from '../lib/format';
import { initials, MI } from './ui';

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
  /** Estabelecimentos para enquadrar ao abrir (padrao: todos). Os outros continuam no mapa. */
  focus?: Business[];
  /** Mostra o botao "minha localizacao"; chamado quando ainda nao ha localizacao. */
  onLocate?: () => void;
  locating?: boolean;
}

const hasLoc = (b: Business) => !!(b.location && b.location.latitude && b.location.longitude);

export const BusinessMap = ({ businesses, me, onSelect, tall, zoom, interactive = true, emptyText, children, focus, onLocate, locating }: Props) => {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  // depois que o cliente mexe no mapa, ele nao e mais reenquadrado sozinho
  const touched = useRef(false);
  const wantMe = useRef(false);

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
    m.on('dragstart', () => { touched.current = true; });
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
    businesses.filter(hasLoc).forEach((b) => {
      const ll: L.LatLngExpression = [b.location!.latitude, b.location!.longitude];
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
      L.marker([me.lat, me.lon], {
        icon: L.divIcon({ html: '<div class="pin me"><div class="pin-face"></div></div>', className: '', iconSize: [44, 44], iconAnchor: [22, 22] }),
        interactive: false,
        zIndexOffset: -100,
      }).addTo(g);
    }
    return () => {
      alive = false;
    };
  }, [businesses, me, interactive]);

  // Enquadramento: perto do cliente (quando ha localizacao), senao nos estabelecimentos em foco,
  // senao em todos. Nao mexe mais depois que o cliente arrasta ou da zoom.
  const focusKey = (focus || businesses).filter(hasLoc).map((b) => b.id).join(',');
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (me && wantMe.current) {
      wantMe.current = false;
      m.flyTo([me.lat, me.lon], 15, { duration: 0.8 });
      return;
    }
    if (touched.current) return;
    if (me && focus) {
      m.setView([me.lat, me.lon], 13);
      return;
    }
    const src = (focus || []).filter(hasLoc).length ? focus! : businesses;
    const pts: L.LatLngExpression[] = src.filter(hasLoc).map((b) => [b.location!.latitude, b.location!.longitude] as L.LatLngExpression);
    if (!pts.length && me) pts.push([me.lat, me.lon]);
    if (pts.length === 1) m.setView(pts[0], zoom || 15);
    else if (pts.length > 1) m.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 15 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey, me, zoom]);

  const locateMe = () => {
    const m = map.current;
    touched.current = true;
    if (me && m) m.flyTo([me.lat, me.lon], 15, { duration: 0.8 });
    else if (onLocate) {
      wantMe.current = true;
      onLocate();
    }
  };

  const hasPins = businesses.some((b) => b.location && b.location.latitude);
  return (
    <div className={`map-wrap${tall ? ' tall' : ''}`}>
      <div ref={el} className="map" />
      {!hasPins && emptyText ? <div className="map-empty">{emptyText}</div> : null}
      {onLocate ? (
        <button className="map-locate" aria-label="Centralizar na minha localização" title="Minha localização" onClick={locateMe} disabled={locating}>
          <MI n={locating ? 'hourglass-empty' : 'my-location'} size={22} />
        </button>
      ) : null}
      {children}
    </div>
  );
};
