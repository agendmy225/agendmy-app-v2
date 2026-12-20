// patch-cliente-lote-d.js
// Pente fino da area do cliente - Lote D (inicio, busca e mapa)
// - inicio mostra so os estabelecimentos da cidade do cliente (pelo GPS); outras cidades pelos filtros
// - filtros: minha cidade, 10 km, 30 km, todas, outra cidade, nota minima, so promocao
// - "Ver todos" reescrito (nao fecha mais o app) e respeita a cidade/filtros
// - botao no mapa para centralizar na sua localizacao
// Uso: node patch-cliente-lote-d.js  (na pasta do projeto)
const fs = require('fs');
const path = require('path');

const P = (...p) => path.join('src', ...p);
const FILES = {
  home: P('screens', 'HomeScreen.tsx'),
  map: P('components', 'map', 'LeafletMap.tsx'),
  types: P('types', 'types.ts'),
};
const CITY = P('services', 'cityLocation.ts');
const ALL = P('features', 'business', 'AllBusinessesScreen.tsx');
const CITY_SRC = "// src/services/cityLocation.ts\n// Cidade do cliente a partir das coordenadas (Nominatim/OpenStreetMap) e filtros\n// de estabelecimentos por cidade, distancia, nota e promocao.\nimport { Business } from './businesses';\n\nexport type Scope = 'city' | 'radius10' | 'radius30' | 'all';\n\nexport interface PlaceInfo {\n  city: string;\n  state?: string;\n}\n\nexport interface BusinessFilters {\n  scope: Scope;\n  minRating: number;\n  onlyPromotions: boolean;\n}\n\nexport const DEFAULT_FILTERS: BusinessFilters = { scope: 'city', minRating: 0, onlyPromotions: false };\n\nconst placeCache = new Map<string, PlaceInfo | null>();\n\nexport const normalizeText = (s?: string | null): string =>\n  String(s || '')\n    .normalize('NFD')\n    .replace(/[\\u0300-\\u036f]/g, '')\n    .toLowerCase()\n    .trim();\n\n/** Cidade e estado de um ponto (com cache por regiao de ~1 km). */\nexport const getCityFromCoordinates = async (lat: number, lon: number): Promise<PlaceInfo | null> => {\n  const key = lat.toFixed(2) + ',' + lon.toFixed(2);\n  if (placeCache.has(key)) {\n    return placeCache.get(key) || null;\n  }\n  try {\n    const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json&addressdetails=1&zoom=10&accept-language=pt-BR`;\n    const res = await fetch(url, { headers: { 'User-Agent': 'AgendMy/1.0 (agendmy@gmail.com)' } });\n    if (!res.ok) {\n      return null;\n    }\n    const data = await res.json();\n    const a = (data && data.address) || {};\n    const city = a.city || a.town || a.village || a.municipality || a.city_district || '';\n    const info: PlaceInfo | null = city ? { city: String(city), state: a.state ? String(a.state) : undefined } : null;\n    placeCache.set(key, info);\n    return info;\n  } catch {\n    return null;\n  }\n};\n\nexport const distanceKm = (lat1: number, lon1: number, lat2: number, lon2: number): number => {\n  const R = 6371;\n  const dLat = ((lat2 - lat1) * Math.PI) / 180;\n  const dLon = ((lon2 - lon1) * Math.PI) / 180;\n  const a =\n    Math.sin(dLat / 2) * Math.sin(dLat / 2) +\n    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) *\n    Math.sin(dLon / 2) * Math.sin(dLon / 2);\n  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));\n};\n\nconst businessCity = (b: Business): string => (b && (b.city || (b.location && b.location.city))) || '';\n\nconst kmFrom = (b: Business, lat?: number, lon?: number): number | null => {\n  const blat = b && b.location && b.location.latitude;\n  const blon = b && b.location && b.location.longitude;\n  if (typeof lat !== 'number' || typeof lon !== 'number' || !blat || !blon) {\n    return null;\n  }\n  return distanceKm(lat, lon, blat, blon);\n};\n\n/** O estabelecimento fica nessa cidade? (pela cidade cadastrada, pelo endereco ou, sem dados, por ate 15 km) */\nexport const isInCity = (b: Business, city: string, lat?: number, lon?: number): boolean => {\n  const target = normalizeText(city);\n  if (!target) {\n    return false;\n  }\n  const c = normalizeText(businessCity(b));\n  if (c) {\n    return c === target;\n  }\n  const addr = normalizeText([b.address, b.location && b.location.address].filter(Boolean).join(' '));\n  if (addr && addr.includes(target)) {\n    return true;\n  }\n  const km = kmFrom(b, lat, lon);\n  return km !== null && km <= 15;\n};\n\n/** Filtra pela area escolhida: cidade, 10 km, 30 km ou todas. */\nexport const filterByScope = (\n  list: Business[],\n  scope: Scope,\n  place: { city?: string; lat?: number; lon?: number },\n): Business[] => {\n  const safe = (list || []).filter((b) => !!b && !!b.id);\n  if (scope === 'all') {\n    return safe;\n  }\n  let effective: Scope = scope;\n  if (scope === 'city') {\n    if (place.city) {\n      return safe.filter((b) => isInCity(b, place.city as string, place.lat, place.lon));\n    }\n    effective = 'radius30'; // cidade ainda desconhecida: usa 30 km\n  }\n  if (typeof place.lat !== 'number' || typeof place.lon !== 'number') {\n    return safe;\n  }\n  const r = effective === 'radius10' ? 10 : 30;\n  return safe.filter((b) => {\n    const km = kmFrom(b, place.lat, place.lon);\n    return km !== null && km <= r;\n  });\n};\n\n/** Nota minima e \"so com promocao\". */\nexport const applyExtraFilters = (list: Business[], f: { minRating: number; onlyPromotions: boolean }): Business[] =>\n  list.filter((b) =>\n    (!f.minRating || (Number(b.rating) || 0) >= f.minRating) &&\n    (!f.onlyPromotions || b.hasActivePromotions === true));\n\nconst toMillis = (v: any): number => {\n  if (!v) {\n    return 0;\n  }\n  if (typeof v.toMillis === 'function') {\n    return v.toMillis();\n  }\n  if (v instanceof Date) {\n    return v.getTime();\n  }\n  const n = Date.parse(String(v));\n  return isNaN(n) ? 0 : n;\n};\n\nexport const sortRecent = (list: Business[]): Business[] =>\n  [...list].sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));\n\nexport const sortTopRated = (list: Business[]): Business[] =>\n  [...list]\n    .filter((b) => (Number(b.rating) || 0) > 0)\n    .sort((a, b) =>\n      ((Number(b.rating) || 0) - (Number(a.rating) || 0)) ||\n      ((Number(b.reviewCount) || 0) - (Number(a.reviewCount) || 0)));\n\nexport const scopeLabel = (f: BusinessFilters, city?: string): string => {\n  const parts: string[] = [];\n  if (f.scope === 'city') {\n    parts.push(city ? `Em ${city}` : 'Na sua regi\u00e3o');\n  } else if (f.scope === 'radius10') {\n    parts.push('At\u00e9 10 km de voc\u00ea');\n  } else if (f.scope === 'radius30') {\n    parts.push('At\u00e9 30 km de voc\u00ea');\n  } else {\n    parts.push('Todas as cidades');\n  }\n  if (f.minRating) {\n    parts.push(`nota ${String(f.minRating).replace('.', ',')}+`);\n  }\n  if (f.onlyPromotions) {\n    parts.push('s\u00f3 promo\u00e7\u00f5es');\n  }\n  return parts.join(' \u00b7 ');\n};\n";
const ALL_SRC = "// src/features/business/AllBusinessesScreen.tsx\n// \"Ver todos\" da tela inicial: recentes, mais avaliados, promocoes ou todos,\n// filtrados pela cidade do cliente (ou distancia / todas as cidades).\nimport React, { useCallback, useEffect, useMemo, useState } from 'react';\nimport {\n  ActivityIndicator,\n  FlatList,\n  RefreshControl,\n  StyleSheet,\n  Text,\n  TouchableOpacity,\n  View,\n} from 'react-native';\nimport { useNavigation, useRoute } from '@react-navigation/native';\nimport Icon from 'react-native-vector-icons/MaterialIcons';\nimport { colors } from '../../constants/colors';\nimport { Business, getAllActiveBusinesses } from '../../services/businesses';\nimport { getCategoryById } from '../../services/categories';\nimport { useUserLocation } from '../../hooks/useUserLocation';\nimport {\n  applyExtraFilters,\n  BusinessFilters,\n  DEFAULT_FILTERS,\n  filterByScope,\n  getCityFromCoordinates,\n  scopeLabel,\n  Scope,\n  sortRecent,\n  sortTopRated,\n} from '../../services/cityLocation';\nimport CachedImage from '../../components/common/CachedImage';\n\ntype ListType = 'recent' | 'topRated' | 'promotions' | 'all';\n\nconst defaultPlaceholderImage = require('../../assets/images/banner-home.png');\n\nconst TITLES: Record<ListType, string> = {\n  recent: 'Estabelecimentos recentes',\n  topRated: 'Mais bem avaliados',\n  promotions: 'Promo\u00e7\u00f5es',\n  all: 'Todos os estabelecimentos',\n};\n\nconst SCOPES: { key: Scope; label: string }[] = [\n  { key: 'city', label: 'Minha cidade' },\n  { key: 'radius30', label: 'At\u00e9 30 km' },\n  { key: 'all', label: 'Todas' },\n];\n\nconst AllBusinessesScreen: React.FC = () => {\n  const navigation = useNavigation<any>();\n  const route = useRoute<any>();\n  const params = route.params || {};\n  const listType: ListType = (['recent', 'topRated', 'promotions', 'all'].includes(params.listType)\n    ? params.listType : 'all') as ListType;\n\n  const userLocation = useUserLocation();\n  const [businesses, setBusinesses] = useState<Business[]>([]);\n  const [loading, setLoading] = useState(true);\n  const [refreshing, setRefreshing] = useState(false);\n  const [error, setError] = useState(false);\n  const [city, setCity] = useState<string | undefined>(\n    typeof params.city === 'string' && params.city ? params.city : undefined,\n  );\n  const [filters, setFilters] = useState<BusinessFilters>({\n    scope: (['city', 'radius10', 'radius30', 'all'].includes(params.scope) ? params.scope : DEFAULT_FILTERS.scope) as Scope,\n    minRating: Number(params.minRating) || 0,\n    onlyPromotions: params.onlyPromotions === true,\n  });\n\n  const load = useCallback(async () => {\n    try {\n      setError(false);\n      const data = await getAllActiveBusinesses(200);\n      setBusinesses(Array.isArray(data) ? data : []);\n    } catch {\n      setError(true);\n      setBusinesses([]);\n    } finally {\n      setLoading(false);\n      setRefreshing(false);\n    }\n  }, []);\n\n  useEffect(() => {\n    load();\n  }, [load]);\n\n  // cidade do cliente (quando nao veio da tela inicial)\n  const lat = userLocation ? userLocation.latitude : undefined;\n  const lon = userLocation ? userLocation.longitude : undefined;\n  useEffect(() => {\n    if (city || typeof lat !== 'number' || typeof lon !== 'number') {\n      return;\n    }\n    let active = true;\n    getCityFromCoordinates(lat, lon).then((p) => {\n      if (active && p && p.city) {\n        setCity(p.city);\n      }\n    });\n    return () => {\n      active = false;\n    };\n  }, [city, lat, lon]);\n\n  const list = useMemo(() => {\n    let out = filterByScope(businesses, filters.scope, { city, lat, lon });\n    out = applyExtraFilters(out, filters);\n    if (listType === 'promotions') {\n      out = out.filter((b) => b.hasActivePromotions === true);\n    }\n    if (listType === 'recent') {\n      return sortRecent(out);\n    }\n    if (listType === 'topRated') {\n      return sortTopRated(out);\n    }\n    return [...out].sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0));\n  }, [businesses, filters, city, lat, lon, listType]);\n\n  const renderItem = ({ item }: { item: Business }) => {\n    const category = getCategoryById(item.category);\n    const address = [item.address, item.addressNumber].filter(Boolean).join(', ');\n    const place = [item.neighborhood, item.city].filter(Boolean).join(' - ');\n    const rating = Number(item.rating) || 0;\n    const reviews = Number(item.reviewCount) || 0;\n    return (\n      <TouchableOpacity\n        style={styles.card}\n        activeOpacity={0.8}\n        onPress={() => navigation.navigate('BusinessDetails', { businessId: item.id })}\n      >\n        <CachedImage\n          storagePath={item.coverImage || item.logo || item.imageUrl || null}\n          style={styles.image}\n          defaultSource={defaultPlaceholderImage}\n        />\n        <View style={styles.info}>\n          <Text style={styles.name} numberOfLines={1}>{item.name || 'Estabelecimento'}</Text>\n          <Text style={styles.category} numberOfLines={1}>{(category && category.name) || 'Servi\u00e7os'}</Text>\n          {address || place ? (\n            <View style={styles.addressRow}>\n              <Icon name=\"location-on\" size={14} color={colors.lightText} />\n              <Text style={styles.address} numberOfLines={2}>{[address, place].filter(Boolean).join(' \u00b7 ')}</Text>\n            </View>\n          ) : null}\n          {rating > 0 ? (\n            <View style={styles.ratingRow}>\n              <Icon name=\"star\" size={16} color=\"#FFD700\" />\n              <Text style={styles.ratingText}>\n                {rating.toFixed(1).replace('.', ',')}{reviews > 0 ? ` (${reviews} avalia\u00e7\u00f5es)` : ''}\n              </Text>\n            </View>\n          ) : null}\n          {item.hasActivePromotions ? (\n            <View style={styles.promoBadge}>\n              <Text style={styles.promoText}>PROMO\u00c7\u00c3O</Text>\n            </View>\n          ) : null}\n        </View>\n      </TouchableOpacity>\n    );\n  };\n\n  const setScope = (scope: Scope) => setFilters((f) => ({ ...f, scope }));\n\n  return (\n    <View style={styles.container}>\n      <View style={styles.header}>\n        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>\n          <Icon name=\"arrow-back\" size={24} color={colors.text} />\n        </TouchableOpacity>\n        <Text style={styles.headerTitle}>{TITLES[listType]}</Text>\n      </View>\n\n      <View style={styles.filterBar}>\n        <View style={styles.chipsRow}>\n          {SCOPES.map((s) => (\n            <TouchableOpacity\n              key={s.key}\n              style={[styles.chip, filters.scope === s.key && styles.chipActive]}\n              onPress={() => setScope(s.key)}\n            >\n              <Text style={[styles.chipText, filters.scope === s.key && styles.chipTextActive]}>{s.label}</Text>\n            </TouchableOpacity>\n          ))}\n          <TouchableOpacity\n            style={[styles.chip, filters.minRating >= 4 && styles.chipActive]}\n            onPress={() => setFilters((f) => ({ ...f, minRating: f.minRating >= 4 ? 0 : 4 }))}\n          >\n            <Text style={[styles.chipText, filters.minRating >= 4 && styles.chipTextActive]}>Nota 4+</Text>\n          </TouchableOpacity>\n        </View>\n        <Text style={styles.scopeText}>{scopeLabel(filters, city)}</Text>\n      </View>\n\n      {loading ? (\n        <View style={styles.center}>\n          <ActivityIndicator size=\"large\" color={colors.primary} />\n          <Text style={styles.loadingText}>Carregando estabelecimentos...</Text>\n        </View>\n      ) : (\n        <FlatList\n          data={list}\n          renderItem={renderItem}\n          keyExtractor={(item) => item.id}\n          contentContainerStyle={styles.listContent}\n          showsVerticalScrollIndicator={false}\n          refreshControl={\n            <RefreshControl\n              refreshing={refreshing}\n              onRefresh={() => {\n                setRefreshing(true);\n                load();\n              }}\n              colors={[colors.primary]}\n            />\n          }\n          ListEmptyComponent={\n            <View style={styles.empty}>\n              <Icon name={error ? 'cloud-off' : 'storefront'} size={56} color={colors.lightText} />\n              <Text style={styles.emptyTitle}>\n                {error\n                  ? 'N\u00e3o foi poss\u00edvel carregar os estabelecimentos.'\n                  : filters.scope === 'city' && city\n                    ? `Nenhum estabelecimento encontrado em ${city}.`\n                    : 'Nenhum estabelecimento encontrado.'}\n              </Text>\n              {!error && filters.scope !== 'all' ? (\n                <TouchableOpacity style={styles.emptyButton} onPress={() => setScope('all')}>\n                  <Text style={styles.emptyButtonText}>Ver de todas as cidades</Text>\n                </TouchableOpacity>\n              ) : null}\n              {error ? (\n                <TouchableOpacity style={styles.emptyButton} onPress={load}>\n                  <Text style={styles.emptyButtonText}>Tentar novamente</Text>\n                </TouchableOpacity>\n              ) : null}\n            </View>\n          }\n        />\n      )}\n    </View>\n  );\n};\n\nconst styles = StyleSheet.create({\n  container: { flex: 1, backgroundColor: colors.background },\n  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, backgroundColor: colors.white, borderBottomWidth: 1, borderBottomColor: colors.lightGray },\n  backButton: { marginRight: 14 },\n  headerTitle: { fontSize: 18, fontWeight: 'bold', color: colors.text },\n  filterBar: { backgroundColor: colors.white, paddingHorizontal: 12, paddingBottom: 10, paddingTop: 8, borderBottomWidth: 1, borderBottomColor: colors.lightGray },\n  chipsRow: { flexDirection: 'row', flexWrap: 'wrap' },\n  chip: { borderWidth: 1, borderColor: colors.primary, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6, marginRight: 8, marginBottom: 6 },\n  chipActive: { backgroundColor: colors.primary },\n  chipText: { fontSize: 13, color: colors.primary, fontWeight: '600' },\n  chipTextActive: { color: colors.white },\n  scopeText: { fontSize: 12, color: colors.lightText, marginTop: 2 },\n  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },\n  loadingText: { marginTop: 10, fontSize: 15, color: colors.text },\n  listContent: { padding: 16, flexGrow: 1 },\n  card: { flexDirection: 'row', backgroundColor: colors.white, borderRadius: 12, marginBottom: 12, overflow: 'hidden', elevation: 3, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 3 },\n  image: { width: 100, height: 100 },\n  info: { flex: 1, padding: 12 },\n  name: { fontSize: 16, fontWeight: 'bold', color: colors.text, marginBottom: 2, marginRight: 70 },\n  category: { fontSize: 13, color: colors.lightText, marginBottom: 4 },\n  addressRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 4 },\n  address: { flex: 1, fontSize: 12, color: colors.lightText, marginLeft: 4 },\n  ratingRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },\n  ratingText: { fontSize: 13, color: colors.text, marginLeft: 4 },\n  promoBadge: { position: 'absolute', top: 10, right: 10, backgroundColor: colors.error, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },\n  promoText: { color: colors.white, fontSize: 11, fontWeight: 'bold' },\n  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 60, paddingHorizontal: 30 },\n  emptyTitle: { fontSize: 16, fontWeight: 'bold', color: colors.text, marginTop: 14, textAlign: 'center' },\n  emptyButton: { marginTop: 16, borderWidth: 1, borderColor: colors.primary, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 10 },\n  emptyButtonText: { color: colors.primary, fontWeight: 'bold' },\n});\n\nexport default AllBusinessesScreen;\n";

for (const f of Object.values(FILES).concat([ALL])) {
  if (!fs.existsSync(f)) {
    console.error('ERRO: arquivo nao encontrado: ' + f + '  (rode na pasta C:\\agendmy\\agendmy-app-v2)');
    process.exit(1);
  }
}
const src = {};
for (const [k, f] of Object.entries(FILES)) {
  src[k] = fs.readFileSync(f, 'utf8');
}
if (src.home.includes('cityLocation') && fs.existsSync(CITY)) {
  console.log('Lote D ja aplicado, nada a fazer.');
  process.exit(0);
}

const errors = [];
const apply = (key, steps) => {
  let s = src[key];
  const eol = s.includes('\r\n') ? '\r\n' : '\n';
  const L = (...lines) => lines.join(eol);
  for (const st of steps) {
    const want = st.count || 1;
    const all = s.match(new RegExp(st.re.source, 'g'));
    const n = all ? all.length : 0;
    if (n !== want) {
      errors.push('[' + FILES[key] + '] ' + st.name + ': trecho encontrado ' + n + ' vez(es)');
      continue;
    }
    const re = want > 1 ? new RegExp(st.re.source, 'g') : st.re;
    s = s.replace(re, (...m) => st.to(L, eol, ...m));
  }
  src[key] = s;
};

// ---------------------------------------------------------------- HomeScreen.tsx
apply('home', [
  {
    name: 'import useMemo',
    re: /import React, \{ useCallback, useEffect, useRef, useState \} from 'react';/,
    to: () => "import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';",
  },
  {
    name: 'import cidade e filtros',
    re: /(import CachedImage from '\.\.\/components\/common\/CachedImage';)/,
    to: (L, eol, m, a) => L(
      a,
      'import {',
      '  applyExtraFilters,',
      '  BusinessFilters,',
      '  DEFAULT_FILTERS,',
      '  filterByScope,',
      '  getCityFromCoordinates,',
      '  PlaceInfo,',
      '  Scope,',
      '  scopeLabel,',
      '  sortRecent,',
      '  sortTopRated,',
      "} from '../services/cityLocation';",
    ),
  },
  {
    name: 'manter estabelecimentos sem localizacao (filtro por cidade)',
    count: 3,
    re: /\.filter\(\(b: Business\) => b\.location\?\.latitude && b\.location\?\.longitude\)/,
    to: () => '.filter((b: Business) => !!b && !!b.id)',
  },
  {
    name: 'centro do mapa so com quem tem localizacao',
    re: /if \(biz\.length > 0\) \{(\r?\n\s*)const lats = biz\.map\(b => b\.location!\.latitude\);(\r?\n\s*)const lons = biz\.map\(b => b\.location!\.longitude\);/,
    to: (L, eol, m, a, b) =>
      'const geo = biz.filter((x: Business) => x.location?.latitude && x.location?.longitude);' + a +
      'if (geo.length > 0) {' + a +
      'const lats = geo.map(b => b.location!.latitude);' + b +
      'const lons = geo.map(b => b.location!.longitude);',
  },
  {
    name: 'cidade do cliente e filtros',
    re: /(\r?\n)(  const leafletMarkers = )useBusinessMarkers\(allBusinessesLoaded, markersRefreshKey\);/,
    to: (L, eol, m, nl, a) => nl + L(
      '  // ---------- cidade do cliente e filtros ----------',
      '  const [filters, setFilters] = useState<BusinessFilters>(DEFAULT_FILTERS);',
      '  const [draftFilters, setDraftFilters] = useState<BusinessFilters>(DEFAULT_FILTERS);',
      "  const [draftCity, setDraftCity] = useState('');",
      '  const [place, setPlace] = useState<PlaceInfo | null>(null);',
      '  const manualLocationRef = useRef(false);',
      '  const placeLat = userCoords ? Math.round(userCoords.lat * 100) / 100 : null;',
      '  const placeLon = userCoords ? Math.round(userCoords.lon * 100) / 100 : null;',
      '  useEffect(() => {',
      '    if (placeLat === null || placeLon === null || !userCoords) {',
      '      return;',
      '    }',
      '    let active = true;',
      '    getCityFromCoordinates(userCoords.lat, userCoords.lon).then((p) => {',
      '      if (active) {',
      '        setPlace(p);',
      '      }',
      '    });',
      '    return () => {',
      '      active = false;',
      '    };',
      '    // eslint-disable-next-line react-hooks/exhaustive-deps',
      '  }, [placeLat, placeLon]);',
      '  const placeQuery = { city: place?.city, lat: userCoords?.lat, lon: userCoords?.lon };',
      '  const scopedBusinesses = useMemo(',
      '    () => applyExtraFilters(filterByScope(allBusinessesLoaded, filters.scope, placeQuery), filters),',
      '    // eslint-disable-next-line react-hooks/exhaustive-deps',
      '    [allBusinessesLoaded, filters, place?.city, userCoords?.lat, userCoords?.lon],',
      '  );',
      '  const cityRecent = useMemo(() => sortRecent(scopedBusinesses).slice(0, 20), [scopedBusinesses]);',
      '  const cityTop = useMemo(() => sortTopRated(scopedBusinesses).slice(0, 10), [scopedBusinesses]);',
      '  const cityPromotions = useMemo(',
      '    () => scopedBusinesses.filter((b: Business) => b.hasActivePromotions === true).slice(0, 10),',
      '    [scopedBusinesses],',
      '  );',
      '  const filteredSearchResults = useMemo(',
      '    () => applyExtraFilters(filterByScope(searchResults, filters.scope, placeQuery), filters),',
      '    // eslint-disable-next-line react-hooks/exhaustive-deps',
      '    [searchResults, filters, place?.city, userCoords?.lat, userCoords?.lon],',
      '  );',
      '  const allListParams = {',
      '    scope: filters.scope,',
      '    city: place?.city,',
      '    minRating: filters.minRating,',
      '    onlyPromotions: filters.onlyPromotions,',
      '  };',
      '  const openFilters = () => {',
      '    setDraftFilters(filters);',
      "    setDraftCity('');",
      '    setIsFilterModalVisible(true);',
      '  };',
      '  const applyFilters = async () => {',
      '    const typed = draftCity.trim();',
      '    if (typed) {',
      '      try {',
      '        const coords = await getCoordinatesFromAddress(typed, GOOGLE_MAPS_API_KEY);',
      '        if (!coords) {',
      "          Alert.alert('Cidade não encontrada', 'Confira o nome da cidade e tente de novo.');",
      '          return;',
      '        }',
      '        manualLocationRef.current = true;',
      '        updateLocationStates(coords.latitude, coords.longitude, typed);',
      '      } catch {',
      "        Alert.alert('Erro', 'Não foi possível buscar essa cidade.');",
      '        return;',
      '      }',
      '    }',
      "    setFilters(typed ? { ...draftFilters, scope: 'city' } : draftFilters);",
      '    setIsFilterModalVisible(false);',
      '  };',
      '  const switchToGps = () => {',
      '    manualLocationRef.current = false;',
      '    if (realTimeLocation) {',
      '      updateLocationStates(realTimeLocation.latitude, realTimeLocation.longitude);',
      '    }',
      '    setIsFilterModalVisible(false);',
      '  };',
      '',
      a + 'useBusinessMarkers(scopedBusinesses, markersRefreshKey);',
    ),
  },
  {
    name: 'GPS nao sobrescreve a cidade escolhida',
    count: 2,
    re: /if \(realTimeLocation\) \{(\r?\n\s*applyLocationAndFilter\(realTimeLocation\.latitude, realTimeLocation\.longitude\);)/,
    to: (L, eol, m, a) => 'if (realTimeLocation && !manualLocationRef.current) {' + a,
  },
  {
    name: 'localizacao manual (ALTERAR)',
    re: /(updateLocationStates\(coords\.latitude, coords\.longitude, newAddress\.trim\(\)\);)/,
    to: (L, eol, m, a) => 'manualLocationRef.current = true;' + eol + '        ' + a,
  },
  {
    name: 'janela de filtros',
    re: /<Modal animationType="slide" transparent=\{true\} visible=\{isFilterModalVisible\}[\s\S]*?<\/Modal>/,
    to: (L) => L(
      '<Modal animationType="slide" transparent={true} visible={isFilterModalVisible} onRequestClose={() => setIsFilterModalVisible(false)}>',
      '          <View style={styles.modalCenteredView}>',
      '            <View style={[styles.modalView, filterStyles.box]}>',
      '              <Text style={styles.modalText}>Filtros</Text>',
      '              <Text style={filterStyles.label}>Onde procurar</Text>',
      '              <View style={filterStyles.chips}>',
      '                {([',
      "                  ['city', place?.city ? `Em ${place.city}` : 'Minha cidade'],",
      "                  ['radius10', 'Até 10 km'],",
      "                  ['radius30', 'Até 30 km'],",
      "                  ['all', 'Todas as cidades'],",
      '                ] as [Scope, string][]).map(([key, label]) => (',
      '                  <TouchableOpacity key={key} style={[filterStyles.chip, draftFilters.scope === key && filterStyles.chipActive]}',
      '                    onPress={() => setDraftFilters((f) => ({ ...f, scope: key }))}>',
      '                    <Text style={[filterStyles.chipText, draftFilters.scope === key && filterStyles.chipTextActive]}>{label}</Text>',
      '                  </TouchableOpacity>',
      '                ))}',
      '              </View>',
      '              <Text style={filterStyles.label}>Procurar em outra cidade</Text>',
      '              <TextInput style={styles.modalInput} placeholder="Ex: Bauru, SP" placeholderTextColor={colors.lightText}',
      '                value={draftCity} onChangeText={setDraftCity} />',
      '              <TouchableOpacity onPress={switchToGps} style={filterStyles.gpsButton}>',
      '                <Icon name="my-location" size={16} color={colors.primary} />',
      '                <Text style={filterStyles.gpsText}>Usar minha localização atual</Text>',
      '              </TouchableOpacity>',
      '              <Text style={filterStyles.label}>Avaliação mínima</Text>',
      '              <View style={filterStyles.chips}>',
      '                {[0, 3, 4, 4.5].map((r) => (',
      '                  <TouchableOpacity key={String(r)} style={[filterStyles.chip, draftFilters.minRating === r && filterStyles.chipActive]}',
      '                    onPress={() => setDraftFilters((f) => ({ ...f, minRating: r }))}>',
      '                    <Text style={[filterStyles.chipText, draftFilters.minRating === r && filterStyles.chipTextActive]}>',
      "                      {r ? `${String(r).replace('.', ',')}+` : 'Qualquer'}",
      '                    </Text>',
      '                  </TouchableOpacity>',
      '                ))}',
      '              </View>',
      '              <TouchableOpacity style={filterStyles.toggleRow}',
      '                onPress={() => setDraftFilters((f) => ({ ...f, onlyPromotions: !f.onlyPromotions }))}>',
      "                <Icon name={draftFilters.onlyPromotions ? 'check-box' : 'check-box-outline-blank'} size={22} color={colors.primary} />",
      '                <Text style={filterStyles.toggleText}>Só estabelecimentos com promoção</Text>',
      '              </TouchableOpacity>',
      '              <View style={styles.modalButtonContainer}>',
      '                <Button title="Limpar" onPress={() => { setFilters(DEFAULT_FILTERS); setIsFilterModalVisible(false); }} color={colors.lightText} />',
      '                <Button title="Aplicar" onPress={applyFilters} />',
      '              </View>',
      '            </View>',
      '          </View>',
      '        </Modal>',
    ),
  },
  {
    name: 'botao de filtro',
    re: /onPress=\{\(\) => setIsFilterModalVisible\(true\)\} style=\{styles\.filterIconContainer\}/,
    to: () => 'onPress={openFilters} style={styles.filterIconContainer}',
  },
  {
    name: 'barra de cidade e destaques da cidade',
    re: /(\r?\n)([ \t]*)\{!searchQuery\.trim\(\) && !selectedCategoryFilter && promotions\.length > 0 && \(/,
    to: (L, eol, m, nl, ind) => nl + L(
      ind + '<TouchableOpacity style={filterStyles.scopeBar} onPress={openFilters} activeOpacity={0.7}>',
      ind + '  <Icon name="place" size={16} color={colors.primary} />',
      ind + '  <Text style={filterStyles.scopeText} numberOfLines={1}>{scopeLabel(filters, place?.city)}</Text>',
      ind + '  <Text style={filterStyles.scopeLink}>Alterar</Text>',
      ind + '</TouchableOpacity>',
      '',
      ind + '{!searchQuery.trim() && !selectedCategoryFilter && cityPromotions.length > 0 && (',
    ),
  },
  {
    name: 'banner de destaques',
    re: /\{promotions\.map\(\(item\) => \(/,
    to: () => '{cityPromotions.map((item) => (',
  },
  { name: 'lista de recentes', re: /data=\{mostRecent\}/, to: () => 'data={cityRecent}' },
  { name: 'lista de mais avaliados', re: /data=\{topRated\}/, to: () => 'data={cityTop}' },
  { name: 'lista de promocoes', re: /data=\{promotions\}/, to: () => 'data={cityPromotions}' },
  { name: 'resultados da busca', re: /data=\{searchResults\}/, to: () => 'data={filteredSearchResults}' },
  { name: 'contagem da busca', count: 4, re: /searchResults\.length/, to: () => 'filteredSearchResults.length' },
  {
    name: 'ver todos com a cidade',
    count: 3,
    re: /navigation\.navigate\('AllBusinesses', \{ listType: '(\w+)', userCity: userCoords \? `\$\{userCoords\.lat\},\$\{userCoords\.lon\}` : undefined \}\)/,
    to: (L, eol, m, t) => "navigation.navigate('AllBusinesses', { listType: '" + t + "', ...allListParams })",
  },
  {
    name: 'estilos dos filtros',
    re: /(\r?\nexport default HomeScreen;)/,
    to: (L, eol, m, a) => eol + L(
      'const filterStyles = StyleSheet.create({',
      "  box: { width: '90%', maxWidth: 480, alignItems: 'stretch' },",
      "  label: { fontSize: 13, fontWeight: 'bold', color: colors.text, marginTop: 10, marginBottom: 6 },",
      "  chips: { flexDirection: 'row', flexWrap: 'wrap' },",
      '  chip: { borderWidth: 1, borderColor: colors.primary, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6, marginRight: 8, marginBottom: 8 },',
      '  chipActive: { backgroundColor: colors.primary },',
      "  chipText: { fontSize: 13, color: colors.primary, fontWeight: '600' },",
      '  chipTextActive: { color: colors.white },',
      "  gpsButton: { flexDirection: 'row', alignItems: 'center', marginTop: -10, marginBottom: 4 },",
      "  gpsText: { color: colors.primary, fontWeight: '600', marginLeft: 6 },",
      "  toggleRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, marginBottom: 16 },",
      '  toggleText: { fontSize: 14, color: colors.text, marginLeft: 8 },',
      "  scopeBar: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 4, marginBottom: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.lightGray },",
      '  scopeText: { flex: 1, fontSize: 13, color: colors.text, marginLeft: 6 },',
      "  scopeLink: { fontSize: 13, color: colors.primary, fontWeight: 'bold' },",
      '});',
    ) + a,
  },
]);

// ---------------------------------------------------------------- LeafletMap.tsx
apply('map', [
  {
    name: 'imports',
    re: /import \{ StyleSheet, View, ViewStyle \} from 'react-native';/,
    to: (L) => L(
      "import { StyleSheet, TouchableOpacity, View, ViewStyle } from 'react-native';",
      "import Icon from 'react-native-vector-icons/MaterialIcons';",
    ),
  },
  {
    name: 'centralizar no usuario (mapa)',
    re: /(  window\.__setView = function\(lat, lng, z\) \{\r?\n    map\.setView\(\[lat, lng\], z \|\| map\.getZoom\(\)\);\r?\n  \};)/,
    to: (L, eol, m, a) => L(
      a,
      '  window.__centerUser = function() {',
      '    if (userMarker) { map.setView(userMarker.getLatLng(), Math.max(map.getZoom(), 15)); }',
      '  };',
    ),
  },
  {
    name: 'botao centralizar',
    re: /(        nestedScrollEnabled\r?\n      \/>)(\r?\n    <\/View>\r?\n  \);)/,
    to: (L, eol, m, a, b) => a + eol + L(
      '      {showUserLocation && userLocation ? (',
      '        <TouchableOpacity',
      '          style={styles.centerButton}',
      "          onPress={() => inject('window.__centerUser && window.__centerUser()')}",
      '          activeOpacity={0.8}',
      '        >',
      '          <Icon name="my-location" size={22} color="#d31027" />',
      '        </TouchableOpacity>',
      '      ) : null}',
    ) + b,
  },
  {
    name: 'estilo do botao',
    re: /(  webview: \{)/,
    to: (L, eol, m, a) => L(
      '  centerButton: {',
      "    position: 'absolute',",
      '    top: 10,',
      '    right: 10,',
      '    width: 42,',
      '    height: 42,',
      '    borderRadius: 21,',
      "    backgroundColor: '#fff',",
      "    alignItems: 'center',",
      "    justifyContent: 'center',",
      '    elevation: 4,',
      "    shadowColor: '#000',",
      '    shadowOffset: { width: 0, height: 1 },',
      '    shadowOpacity: 0.25,',
      '    shadowRadius: 2,',
      '  },',
      a,
    ),
  },
]);

// ---------------------------------------------------------------- types.ts
apply('types', [
  {
    name: 'parametros do Ver todos',
    re: /(    listType: 'recent' \| 'topRated' \| 'promotions' \| 'all';\r?\n    userCity\?: string;)/,
    to: (L, eol, m, a) => L(
      a,
      "    scope?: 'city' | 'radius10' | 'radius30' | 'all';",
      '    city?: string;',
      '    minRating?: number;',
      '    onlyPromotions?: boolean;',
    ),
  },
]);

if (errors.length) {
  console.error('Nada foi alterado. Trechos nao encontrados:');
  errors.forEach((e) => console.error('  - ' + e));
  process.exit(1);
}
const stamp = Date.now();
for (const [k, f] of Object.entries(FILES)) {
  fs.copyFileSync(f, f + '.bak-loted-' + stamp);
  fs.writeFileSync(f, src[k], 'utf8');
  console.log('[' + f + '] OK');
}
for (const [f, content] of [[CITY, CITY_SRC], [ALL, ALL_SRC]]) {
  if (fs.existsSync(f)) {
    fs.copyFileSync(f, f + '.bak-loted-' + stamp);
  }
  fs.writeFileSync(f, content.replace(/\n/g, '\r\n'), 'utf8');
  console.log('[' + f + '] OK (arquivo novo)');
}
console.log('');
console.log('Concluido sem erros. Rode npx tsc --noEmit para validar.');
