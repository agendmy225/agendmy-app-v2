import { useState } from 'react';
import { useHome } from '../lib/home';
import type { BusinessFilters } from '../lib/cityLocation';
import { normalizeText } from '../lib/cityLocation';
import { Sheet } from './ui';
import { MI } from './ui';

export const FilterSheet = ({ onClose }: { onClose: () => void }) => {
  const { filters, setFilters, place, geo, locate } = useHome();
  const [f, setF] = useState<BusinessFilters>(filters);
  const hasCoords = typeof place.lat === 'number' && typeof place.lon === 'number';
  const areas: { v: BusinessFilters['scope']; label: string; needs?: boolean }[] = [
    { v: 'city', label: place.city ? `Em ${place.city}` : 'Na minha cidade' },
    { v: 'radius10', label: 'Até 10 km', needs: true },
    { v: 'radius30', label: 'Até 30 km', needs: true },
    { v: 'all', label: 'Todas as cidades' },
  ];
  const ratings = [
    { v: 0, label: 'Qualquer' }, { v: 3, label: '3,0 ou mais' }, { v: 4, label: '4,0 ou mais' }, { v: 4.5, label: '4,5 ou mais' },
  ];
  return (
    <Sheet onClose={onClose} label="Filtros">
      <h2>Filtrar</h2>
      <h3>Onde</h3>
      <div className="opts">
        {areas.map((a) => (
          <button key={a.v} className="chip" aria-pressed={f.scope === a.v} disabled={a.needs && !hasCoords}
            style={a.needs && !hasCoords ? { opacity: 0.4 } : undefined}
            onClick={() => setF({ ...f, scope: a.v })}>{a.label}</button>
        ))}
      </div>
      {!hasCoords ? (
        <p style={{ fontSize: 13, color: 'var(--cafe-2)', marginTop: 8 }}>
          Para buscar por distância, permita a localização.{' '}
          <button className="link-btn" style={{ fontSize: 13 }} onClick={locate}>{geo === 'asking' ? 'Buscando…' : 'Usar minha localização'}</button>
        </p>
      ) : null}
      <h3>Nota mínima</h3>
      <div className="opts">
        {ratings.map((r) => (
          <button key={r.v} className="chip" aria-pressed={f.minRating === r.v} onClick={() => setF({ ...f, minRating: r.v })}>{r.label}</button>
        ))}
      </div>
      <h3>Ofertas</h3>
      <div className="toggle-row">
        <span>Só com promoção</span>
        <button className="switch" role="switch" aria-checked={f.onlyPromotions} aria-label="Só com promoção"
          onClick={() => setF({ ...f, onlyPromotions: !f.onlyPromotions })} />
      </div>
      <div className="actions">
        <button className="btn ghost" onClick={() => setF({ scope: 'city', minRating: 0, onlyPromotions: false })}>Limpar</button>
        <button className="btn" onClick={() => { setFilters(f); onClose(); }}>Mostrar resultados</button>
      </div>
    </Sheet>
  );
};

export const CitySheet = ({ onClose }: { onClose: () => void }) => {
  const { cities, chooseCity, locate, geo, place } = useHome();
  const [q, setQ] = useState('');
  const list = cities.filter((c) => normalizeText(c.city).includes(normalizeText(q)));
  return (
    <Sheet onClose={onClose} label="Escolher cidade">
      <h2>Escolher cidade</h2>
      <button className="btn ghost block" onClick={() => { locate(); onClose(); }}>
        <MI n="my-location" size={18} /> {geo === 'asking' ? 'Buscando sua localização…' : 'Usar minha localização'}
      </button>
      {geo === 'denied' ? (
        <p className="form-error" style={{ marginTop: 10 }}>
          A localização está bloqueada no navegador. Libere nas configurações do site ou escolha a cidade abaixo.
        </p>
      ) : null}
      <label className="field" style={{ marginTop: 16 }}>
        <span>Cidades com estabelecimentos no AgendMy</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Digite o nome da cidade" />
      </label>
      <div className="city-list">
        {list.map((c) => (
          <button key={c.city} onClick={() => { chooseCity(c.city); onClose(); }}
            style={normalizeText(c.city) === normalizeText(place.city) ? { color: 'var(--rubi)', fontWeight: 700 } : undefined}>
            <span>{c.city}</span>
            <small>{c.count} {c.count === 1 ? 'lugar' : 'lugares'}</small>
          </button>
        ))}
        {!list.length ? <p className="empty">Nenhuma cidade encontrada.</p> : null}
      </div>
    </Sheet>
  );
};

/** Botao "Todos" da home: lista com todas as categorias para o cliente escolher. */
export const CategorySheet = ({ onClose, onPick }: { onClose: () => void; onPick: (id: string) => void }) => {
  const { categories } = useHome();
  return (
    <Sheet onClose={onClose} label="Escolher categoria">
      <h2>Escolha uma categoria</h2>
      <div className="cat-list">
        {categories.map((c) => (
          <button key={c.id} onClick={() => { onPick(c.id); onClose(); }}>
            <span className="ic"><MI n={c.icon || 'category'} /></span>
            <span className="nm">{c.name}</span>
            <MI n="chevron-right" size={22} />
          </button>
        ))}
        {!categories.length ? <p className="empty">Nenhuma categoria encontrada.</p> : null}
      </div>
    </Sheet>
  );
};
