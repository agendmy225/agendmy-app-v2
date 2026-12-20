// patch-screens-leaflet.js
// Substitui <MapView> por <LeafletMap> no HomeScreen e OwnerHomeScreen.
//
// O que faz:
//   1) Cria src/hooks/useBusinessMarkers.ts (hook que mapeia Business[] -> LeafletMarker[]
//      com logos ja resolvidas via useMultipleMarkerImages)
//   2) Patcha HomeScreen.tsx
//   3) Patcha OwnerHomeScreen.tsx
//
// Uso: node patch-screens-leaflet.js

const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const HOOK_FILE = path.join(ROOT, 'src/hooks/useBusinessMarkers.ts');
const HOME = path.join(ROOT, 'src/screens/HomeScreen.tsx');
const OWNER = path.join(ROOT, 'src/screens/OwnerHomeScreen.tsx');

// ============================================================
// 1) CRIAR O HOOK useBusinessMarkers
// ============================================================
const hookSource = `import { useMemo } from 'react';
import { Business } from '../services/businesses';
import { useMultipleMarkerImages } from './useMarkerImage';
import type { LeafletMarker } from '../components/map/LeafletMap';

/**
 * Recebe uma lista de Business e devolve LeafletMarker[]
 * com logos ja resolvidas (URL HTTPS direta, via useMultipleMarkerImages).
 *
 * - Filtra businesses sem location/lat/lng.
 * - Quando a logo ainda nao foi resolvida, logoUrl fica undefined
 *   e o LeafletMap mostra o fallback (inicial do nome em vermelho).
 */
export function useBusinessMarkers(
  businesses?: Business[] | null
): LeafletMarker[] {
  const businessIds = useMemo(() => {
    if (!businesses) return [];
    return businesses
      .filter(
        (b) => b?.id && b?.location?.latitude && b?.location?.longitude
      )
      .map((b) => b.id);
  }, [businesses]);

  const { states } = useMultipleMarkerImages(businessIds);

  return useMemo(() => {
    if (!businesses) return [];
    return businesses
      .filter(
        (b) => b?.location?.latitude && b?.location?.longitude
      )
      .map((b) => ({
        id: b.id,
        latitude: b.location!.latitude,
        longitude: b.location!.longitude,
        logoUrl: states.get(b.id)?.uri,
        name: b.name,
        category: b.category,
      }));
  }, [businesses, states]);
}

export default useBusinessMarkers;
`;

fs.writeFileSync(HOOK_FILE, hookSource, 'utf8');
console.log('OK criado: src/hooks/useBusinessMarkers.ts');

// ============================================================
// FUNCOES AUXILIARES
// ============================================================
function patchScreen({ file, name, indent, navCallback }) {
  if (!fs.existsSync(file)) {
    console.error(`ERRO: ${name} nao encontrado`);
    return false;
  }

  let content = fs.readFileSync(file, 'utf8');
  const original = content;
  fs.writeFileSync(file + '.backup-' + Date.now(), original, 'utf8');

  const changes = [];

  // ---- a) Adicionar imports ----
  if (!content.includes("import LeafletMap from")) {
    // Procura por qualquer import de '../components/...' como ancora,
    // ou cai no import do react-native-maps.
    const anchor = "import MapView, { PROVIDER_GOOGLE";
    if (content.includes(anchor)) {
      const importLine = content
        .split('\n')
        .find((l) => l.includes(anchor));
      if (importLine) {
        const replacement =
          importLine +
          "\nimport LeafletMap from '../components/map/LeafletMap';" +
          "\nimport { useBusinessMarkers } from '../hooks/useBusinessMarkers';";
        content = content.replace(importLine, replacement);
        changes.push('+ import LeafletMap, useBusinessMarkers');
      }
    }
  }

  // ---- b) Inserir chamada do hook ----
  // Inserir logo antes do useRef do MapView (posicao segura, perto dos outros hooks)
  if (!content.includes('const leafletMarkers')) {
    const refPatterns = [
      /(\s+const mapViewRef = useRef<MapView>\(null\);)/,
      /(\s+const mapRef = useRef<MapView>\(null\);)/,
    ];
    let inserted = false;
    for (const pat of refPatterns) {
      const m = content.match(pat);
      if (m) {
        content = content.replace(
          m[1],
          `\n  const leafletMarkers = useBusinessMarkers(businessesForMap);` +
            m[1]
        );
        changes.push('+ const leafletMarkers = useBusinessMarkers(...)');
        inserted = true;
        break;
      }
    }
    if (!inserted) {
      console.error(
        `AVISO em ${name}: nao achei useRef<MapView>. Adicione manualmente:`
      );
      console.error(
        '  const leafletMarkers = useBusinessMarkers(businessesForMap);'
      );
    }
  }

  // ---- c) Substituir <MapView>...</MapView> ----
  const mapViewRegex = /<MapView[\s\S]*?<\/MapView>/;
  if (mapViewRegex.test(content)) {
    const replacement =
      `<LeafletMap\n` +
      `${indent}style={styles.map}\n` +
      `${indent}initialRegion={{\n` +
      `${indent}  latitude: mapRegion.latitude,\n` +
      `${indent}  longitude: mapRegion.longitude,\n` +
      `${indent}  zoom: 13,\n` +
      `${indent}}}\n` +
      `${indent}markers={leafletMarkers}\n` +
      `${indent}showUserLocation\n` +
      `${indent}onMarkerPress={${navCallback}}\n` +
      `${indent.slice(2)}/>`;
    content = content.replace(mapViewRegex, replacement);
    changes.push('~ <MapView>...</MapView> -> <LeafletMap />');
  } else {
    console.error(`AVISO em ${name}: nao achei <MapView>...</MapView>`);
  }

  // ---- d) Salvar ----
  if (content === original) {
    console.log(`\n${name}: nenhuma mudanca.`);
    return false;
  }
  fs.writeFileSync(file, content, 'utf8');
  console.log(`\n=== MUDANCAS em ${name} ===`);
  changes.forEach((c) => console.log('  ' + c));
  return true;
}

// ============================================================
// 2) PATCH HomeScreen
// ============================================================
patchScreen({
  file: HOME,
  name: 'HomeScreen.tsx',
  indent: '                        ',
  navCallback:
    "(m) => navigation.navigate('BusinessDetails', { businessId: m.id })",
});

// ============================================================
// 3) PATCH OwnerHomeScreen
// ============================================================
patchScreen({
  file: OWNER,
  name: 'OwnerHomeScreen.tsx',
  indent: '                  ',
  navCallback:
    "(m) => navigation.navigate('BusinessDetails', { businessId: m.id })",
});

console.log('\nPronto! Verifique manualmente os arquivos antes de commitar.');
console.log(
  'Notas: imports antigos (MapView/PROVIDER_GOOGLE/BusinessMarker) ficarao'
);
console.log(
  'como "unused" mas nao quebram. mapViewRef/mapRef tambem viram unused;'
);
console.log(
  'no OwnerHomeScreen as 3 chamadas mapRef.current?.animateToRegion()'
);
console.log(
  'viram noop silencioso (ja usavam optional chaining). Limparemos depois.'
);
