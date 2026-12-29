// Estado da tela inicial: estabelecimentos, cidade do cliente e filtros.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Business, Category } from './types';
import { activeSubs, specialties } from './subcategories';
import { requestedArea, withOther } from './categoryRequest';
import { getServiceNames, watchActiveBusinesses, watchCategories } from './data';
import {
  DEFAULT_FILTERS, applyExtraFilters, filterByScope, getCityFromCoordinates, normalizeText, type BusinessFilters,
} from './cityLocation';

export interface Place { city?: string; state?: string; lat?: number; lon?: number; manual?: boolean; addr?: string }

/** Endereco da rua (igual ao topo do app: "SUA LOCALIZACAO"). */
const streetLabel = async (lat: number, lon: number): Promise<string | undefined> => {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json&addressdetails=1&zoom=18&accept-language=pt-BR`);
    const d = await r.json();
    const a = d.address || {};
    const parts = [a.road, a.suburb || a.neighbourhood || a.quarter, a.city || a.town || a.village].filter(Boolean);
    return parts.length ? parts.join(', ') : d.display_name;
  } catch {
    return undefined;
  }
};
type GeoState = 'idle' | 'asking' | 'ok' | 'denied' | 'unsupported';

interface HomeValue {
  businesses: Business[];
  loading: boolean;
  error: string | null;
  categories: Category[];
  place: Place;
  geo: GeoState;
  filters: BusinessFilters;
  setFilters: (f: BusinessFilters) => void;
  locate: () => void;
  chooseCity: (city: string) => void;
  cities: { city: string; count: number }[];
  reload: () => void;
  search: string;
  setSearch: (s: string) => void;
  category: string | null;
  setCategory: (c: string | null) => void;
  /** subcategoria escolhida dentro da categoria */
  sub: string | null;
  setSub: (s: string | null) => void;
}

const Ctx = createContext<HomeValue | null>(null);

const read = <T,>(k: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
};
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* sem armazenamento */
  }
};

const cityOf = (b: Business) => (b.city || b.location?.city || '').trim();

/** Cadastros antigos guardam o nome da categoria ("Barbearias") em vez do codigo ("barbearias"). */
const withCategoryId = (list: Business[], categories: Category[]) => {
  const ids = new Set(categories.map((c) => c.id));
  const byName = new Map(categories.map((c) => [normalizeText(c.name), c.id]));
  return list.map((b) => {
    if (!b.category || ids.has(b.category)) return b;
    const id = byName.get(normalizeText(b.category));
    return id ? { ...b, category: id } : b;
  });
};

export const HomeProvider = ({ children }: { children: ReactNode }) => {
  const [rawBusinesses, setBusinesses] = useState<Business[]>(() => read<Business[]>('agendmy.cache.biz', []));
  const [loading, setLoading] = useState(() => read<Business[]>('agendmy.cache.biz', []).length === 0);
  const [error, setError] = useState<string | null>(null);
  const [rawCategories, setCategories] = useState<Category[]>(() => read<Category[]>('agendmy.cache.cat', []));
  const businesses = useMemo(() => withCategoryId(rawBusinesses, rawCategories), [rawBusinesses, rawCategories]);
  const categories = useMemo(() => withOther(rawCategories, businesses), [rawCategories, businesses]);
  const [place, setPlace] = useState<Place>(() => read<Place>('agendmy.place', {}));
  const [geo, setGeo] = useState<GeoState>('idle');
  const [search, setSearch] = useState('');
  const [category, pickCategory] = useState<string | null>(null);
  const [subPick, setSub] = useState<string | null>(null);
  const setCategory = useCallback((c: string | null) => {
    pickCategory(c);
    setSub(null);
  }, []);
  // o Admin pode desligar a subcategoria com a tela aberta
  const sub = activeSubs(categories.find((c) => c.id === category)).some((s) => s.id === subPick) ? subPick : null;
  const [filters, setFiltersState] = useState<BusinessFilters>(() => read('agendmy.filters', DEFAULT_FILTERS));

  // em tempo real: estabelecimento, foto, nota ou promocao nova aparece sem recarregar
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  useEffect(() => {
    setError(null);
    const saved = () => read<Business[]>('agendmy.cache.biz', []).length > 0;
    const fail = () => {
      if (!saved()) setError('Não foi possível carregar os estabelecimentos. Verifique a internet e tente de novo.');
      setLoading(false);
    };
    const stopBiz = watchActiveBusinesses(500, (l, fromCache) => {
      // sem internet: fica a ultima lista completa que este aparelho viu
      if (fromCache && (saved() || !l.length)) return fail();
      setBusinesses(l);
      setError(null);
      setLoading(false);
      if (!fromCache) write('agendmy.cache.biz', l);
    }, fail);
    const stopCats = watchCategories((c) => {
      setCategories(c);
      write('agendmy.cache.cat', c);
    });
    return () => {
      stopBiz();
      stopCats();
    };
  }, [attempt]);

  const savePlace = (p: Place) => {
    setPlace(p);
    write('agendmy.place', p);
  };

  const locate = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setGeo('unsupported');
      return;
    }
    setGeo('asking');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        setGeo('ok');
        const info = await getCityFromCoordinates(lat, lon);
        savePlace({ lat, lon, city: info?.city, state: info?.state, manual: false });
        const addr = await streetLabel(lat, lon);
        if (addr) savePlace({ lat, lon, city: info?.city, state: info?.state, manual: false, addr });
      },
      () => setGeo('denied'),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 10 * 60 * 1000 },
    );
  }, []);

  // Pede a localizacao ao abrir, a menos que o cliente tenha escolhido a cidade na mao
  useEffect(() => {
    if (!place.manual) locate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cities = useMemo(() => {
    const map = new Map<string, { city: string; count: number }>();
    businesses.forEach((b) => {
      const c = cityOf(b);
      if (!c) return;
      const k = normalizeText(c);
      const cur = map.get(k);
      if (cur) cur.count += 1;
      else map.set(k, { city: c, count: 1 });
    });
    return [...map.values()].sort((a, b) => b.count - a.count || a.city.localeCompare(b.city));
  }, [businesses]);

  const chooseCity = (city: string) => {
    const inCity = businesses.filter((b) => normalizeText(cityOf(b)) === normalizeText(city) && b.location);
    const lat = inCity.length ? inCity.reduce((s, b) => s + b.location!.latitude, 0) / inCity.length : undefined;
    const lon = inCity.length ? inCity.reduce((s, b) => s + b.location!.longitude, 0) / inCity.length : undefined;
    savePlace({ city, lat, lon, manual: true });
    const f = { ...filters, scope: 'city' as const };
    setFiltersState(f);
    write('agendmy.filters', f);
  };

  const setFilters = (f: BusinessFilters) => {
    setFiltersState(f);
    write('agendmy.filters', f);
  };

  const value: HomeValue = {
    businesses, loading, error, categories, place, geo, filters, setFilters, locate, chooseCity, cities, reload,
    search, setSearch, category, setCategory, sub, setSub,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
};

export const useHome = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('HomeProvider ausente');
  return v;
};

// cadastros sem serviceNames (o dono ainda nao mexeu nos servicos): busca uma vez por visita
const namesCache = new Map<string, string[]>();
const useServiceNames = (list: Business[], on: boolean) => {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!on) return undefined;
    let alive = true;
    const t = setTimeout(async () => {
      const missing = list.filter((b) => !b.serviceNames && !namesCache.has(b.id));
      if (!missing.length) return;
      await Promise.all(missing.map((b) => getServiceNames(b.id).then((n) => namesCache.set(b.id, n)).catch(() => undefined)));
      if (alive) setVersion((v) => v + 1);
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [list, on]);
  return version;
};

/** Lista final: area + nota/promocao + categoria + busca. A subcategoria e aplicada na tela inicial. */
export const useFiltered = () => {
  const { businesses, categories, filters, place, search, category } = useHome();
  const base = useMemo(() => {
    const list = applyExtraFilters(filterByScope(businesses, filters.scope, place), filters);
    return category ? list.filter((b) => b.category === category) : list;
  }, [businesses, filters, place, category]);
  const q = normalizeText(search);
  const names = useServiceNames(base, q.length > 1);
  return useMemo(() => {
    let list = base;
    if (q) {
      list = list.filter((b) => normalizeText([b.name, b.description, ...(b.serviceNames || namesCache.get(b.id) || []), requestedArea(b), ...specialties(b, categories), b.neighborhood, b.city, b.address].filter(Boolean).join(' ')).includes(q));
    }
    return list;
    // names muda quando chegam nomes de servicos
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, categories, q, names]);
};

export const activeFilterCount = (f: BusinessFilters) =>
  (f.scope !== 'city' ? 1 : 0) + (f.minRating ? 1 : 0) + (f.onlyPromotions ? 1 : 0);
