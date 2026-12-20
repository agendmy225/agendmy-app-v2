// patch-map-fixes.js
// Resolve os 4 issues que sobraram do mapa:
//   1) Scroll vertical: nestedScrollEnabled na WebView
//   2) Logo desatualizada: refreshKey no useMultipleMarkerImages e useBusinessMarkers,
//      disparado por useFocusEffect nos screens
//   3) GPS para rotas: onMarkerPress no BusinessDetailsScreen abre Google Maps
//   4) Pin azul: cria hook useUserLocation e passa nos 3 screens
//
// Uso: node patch-map-fixes.js

const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();

function backup(file) {
  const content = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file + '.backup-' + Date.now(), content, 'utf8');
  return content;
}

function tryReplace(content, pattern, replacement, label, changes) {
  if (typeof pattern === 'string') {
    if (content.includes(pattern)) {
      return { content: content.replace(pattern, replacement), changed: true };
    }
  } else {
    if (pattern.test(content)) {
      return { content: content.replace(pattern, replacement), changed: true };
    }
  }
  console.warn(`  AVISO: nao bateu ${label}`);
  return { content, changed: false };
}

// ============================================================
// 1) LeafletMap.tsx - nestedScrollEnabled
// ============================================================
{
  const file = path.join(ROOT, 'src/components/map/LeafletMap.tsx');
  let content = backup(file);
  const original = content;
  console.log('\n--- LeafletMap.tsx ---');

  if (!content.includes('nestedScrollEnabled')) {
    const r = tryReplace(
      content,
      'androidLayerType="hardware"',
      'androidLayerType="hardware"\n        nestedScrollEnabled',
      'androidLayerType anchor',
      []
    );
    content = r.content;
    if (r.changed) console.log('  + nestedScrollEnabled');
  } else {
    console.log('  (nestedScrollEnabled ja presente)');
  }

  if (content !== original) {
    fs.writeFileSync(file, content, 'utf8');
  }
}

// ============================================================
// 2) useMarkerImage.ts - aceita refreshKey
// ============================================================
{
  const file = path.join(ROOT, 'src/hooks/useMarkerImage.ts');
  let content = backup(file);
  const original = content;
  console.log('\n--- useMarkerImage.ts ---');

  // 2a) Assinatura: useMultipleMarkerImages (businessIds, refreshKey?)
  if (!/useMultipleMarkerImages\s*=\s*\(\s*\n?\s*businessIds:\s*string\[\],?\s*\n?\s*refreshKey/.test(content)) {
    const r = tryReplace(
      content,
      /useMultipleMarkerImages\s*=\s*\(\s*\n?\s*businessIds:\s*string\[\]\s*\n?\s*\)/,
      'useMultipleMarkerImages = (\n  businessIds: string[],\n  refreshKey?: any\n)',
      'assinatura useMultipleMarkerImages',
      []
    );
    content = r.content;
    if (r.changed) console.log('  + parametro refreshKey na assinatura');
  } else {
    console.log('  (refreshKey ja presente na assinatura)');
  }

  // 2b) businessIdsKey inclui refreshKey
  if (!/businessIdsKey\s*=\s*businessIds\.join\(','\)\s*\+\s*':'\s*\+/.test(content)) {
    const r = tryReplace(
      content,
      "const businessIdsKey = businessIds.join(',');",
      "const businessIdsKey = businessIds.join(',') + ':' + (refreshKey ?? '');",
      'businessIdsKey',
      []
    );
    content = r.content;
    if (r.changed) console.log('  ~ businessIdsKey agora inclui refreshKey');
  } else {
    console.log('  (businessIdsKey ja inclui refreshKey)');
  }

  if (content !== original) {
    fs.writeFileSync(file, content, 'utf8');
  }
}

// ============================================================
// 3) useBusinessMarkers.ts - propaga refreshKey
// ============================================================
{
  const file = path.join(ROOT, 'src/hooks/useBusinessMarkers.ts');
  let content = backup(file);
  const original = content;
  console.log('\n--- useBusinessMarkers.ts ---');

  // 3a) Assinatura
  const oldSig = 'export function useBusinessMarkers(\n  businesses?: Business[] | null\n): LeafletMarker[]';
  const newSig = 'export function useBusinessMarkers(\n  businesses?: Business[] | null,\n  refreshKey?: any\n): LeafletMarker[]';
  if (content.includes(oldSig)) {
    content = content.replace(oldSig, newSig);
    console.log('  + parametro refreshKey na assinatura');
  } else if (content.includes('refreshKey?: any')) {
    console.log('  (refreshKey ja presente)');
  } else {
    console.warn('  AVISO: assinatura do useBusinessMarkers nao bateu');
  }

  // 3b) Propaga pro useMultipleMarkerImages
  if (!content.includes('useMultipleMarkerImages(businessIds, refreshKey)')) {
    const r = tryReplace(
      content,
      'const { states } = useMultipleMarkerImages(businessIds);',
      'const { states } = useMultipleMarkerImages(businessIds, refreshKey);',
      'chamada useMultipleMarkerImages',
      []
    );
    content = r.content;
    if (r.changed) console.log('  ~ propaga refreshKey pro useMultipleMarkerImages');
  } else {
    console.log('  (refreshKey ja propagado)');
  }

  if (content !== original) {
    fs.writeFileSync(file, content, 'utf8');
  }
}

// ============================================================
// 4) Cria useUserLocation.ts
// ============================================================
{
  const file = path.join(ROOT, 'src/hooks/useUserLocation.ts');
  console.log('\n--- useUserLocation.ts ---');
  const source = `import { useEffect } from 'react';
import { useRealTimeLocation } from '../features/business/hooks/useRealTimeLocation';

/**
 * Wrapper sobre useRealTimeLocation que automaticamente:
 *  - Pede permissao de localizacao se ainda nao foi concedida.
 *  - Inicia o watching da posicao em tempo real.
 *  - Retorna { latitude, longitude } | null no formato esperado pelo LeafletMap.
 *
 * Idempotente: se ja houver outro lugar do app pedindo permissao ou observando,
 * o useRealTimeLocation tem refs que evitam chamadas duplicadas.
 */
export function useUserLocation(): { latitude: number; longitude: number } | null {
  const { location, hasPermission, requestPermission, startWatching } =
    useRealTimeLocation();

  useEffect(() => {
    let mounted = true;
    if (!hasPermission) {
      requestPermission().then((granted) => {
        if (granted && mounted) startWatching();
      });
    } else {
      startWatching();
    }
    return () => {
      mounted = false;
    };
  }, [hasPermission, requestPermission, startWatching]);

  if (!location) return null;
  return { latitude: location.latitude, longitude: location.longitude };
}

export default useUserLocation;
`;
  fs.writeFileSync(file, source, 'utf8');
  console.log('  + criado src/hooks/useUserLocation.ts');
}

// ============================================================
// 5) Patch HomeScreen.tsx e OwnerHomeScreen.tsx
// ============================================================
function patchScreen(file, name, indent) {
  console.log(`\n--- ${name} ---`);
  let content = backup(file);
  const original = content;

  // 5a) Garantir import de useFocusEffect e useCallback
  if (!content.includes("import { useFocusEffect } from '@react-navigation/native'") &&
      !content.includes('useFocusEffect')) {
    // Tenta achar import existente do @react-navigation/native
    const navImportMatch = content.match(/import\s*\{([^}]+)\}\s*from\s*'@react-navigation\/native';/);
    if (navImportMatch) {
      const inner = navImportMatch[1];
      if (!inner.includes('useFocusEffect')) {
        const newInner = inner.trim() + ', useFocusEffect';
        content = content.replace(
          navImportMatch[0],
          `import { ${newInner} } from '@react-navigation/native';`
        );
        console.log('  + useFocusEffect (em import existente)');
      }
    } else {
      // Adiciona import novo apos LeafletMap
      content = content.replace(
        "import LeafletMap from '../components/map/LeafletMap';",
        "import LeafletMap from '../components/map/LeafletMap';\nimport { useFocusEffect } from '@react-navigation/native';"
      );
      console.log('  + import useFocusEffect');
    }
  }

  // useCallback: provavelmente ja importado, mas garantir
  if (!/import\s*\{[^}]*useCallback[^}]*\}\s*from\s*'react'/.test(content)) {
    const reactImportMatch = content.match(/import\s+React,\s*\{([^}]+)\}\s*from\s*'react';/);
    if (reactImportMatch) {
      const inner = reactImportMatch[1];
      if (!inner.includes('useCallback')) {
        const newInner = inner.trim() + ', useCallback';
        content = content.replace(
          reactImportMatch[0],
          `import React, { ${newInner} } from 'react';`
        );
        console.log('  + useCallback (em import React existente)');
      }
    }
  }

  // Import useUserLocation
  if (!content.includes("from '../hooks/useUserLocation'")) {
    content = content.replace(
      "import { useBusinessMarkers } from '../hooks/useBusinessMarkers';",
      "import { useBusinessMarkers } from '../hooks/useBusinessMarkers';\nimport { useUserLocation } from '../hooks/useUserLocation';"
    );
    console.log('  + import useUserLocation');
  }

  // 5b) Adicionar userLocation, refreshKey e useFocusEffect ANTES do leafletMarkers
  if (!content.includes('const userLocation = useUserLocation()')) {
    content = content.replace(
      'const leafletMarkers = useBusinessMarkers(businessesForMap);',
      `const userLocation = useUserLocation();
  const [markersRefreshKey, setMarkersRefreshKey] = useState(0);
  useFocusEffect(
    useCallback(() => {
      setMarkersRefreshKey((k) => k + 1);
    }, [])
  );
  const leafletMarkers = useBusinessMarkers(businessesForMap, markersRefreshKey);`
    );
    console.log('  + userLocation, markersRefreshKey, useFocusEffect');
    console.log('  ~ leafletMarkers agora recebe markersRefreshKey');
  }

  // 5c) Adicionar prop userLocation no LeafletMap
  if (!/<LeafletMap[\s\S]*?userLocation=\{userLocation\}/.test(content)) {
    content = content.replace(
      /(<LeafletMap[\s\S]*?showUserLocation\s*\n)/,
      `$1${indent}userLocation={userLocation}\n`
    );
    console.log('  + prop userLocation={userLocation}');
  }

  if (content !== original) {
    fs.writeFileSync(file, content, 'utf8');
  } else {
    console.log('  (nada a mudar)');
  }
}

patchScreen(
  path.join(ROOT, 'src/screens/HomeScreen.tsx'),
  'HomeScreen.tsx',
  '                      '
);

patchScreen(
  path.join(ROOT, 'src/screens/OwnerHomeScreen.tsx'),
  'OwnerHomeScreen.tsx',
  '                  '
);

// ============================================================
// 6) Patch BusinessDetailsScreen.tsx (issues 3 e 4)
// ============================================================
{
  const file = path.join(ROOT, 'src/features/business/BusinessDetailsScreen.tsx');
  let content = backup(file);
  const original = content;
  console.log('\n--- BusinessDetailsScreen.tsx ---');

  // 6a) Import useUserLocation
  if (!content.includes("from '../../hooks/useUserLocation'")) {
    content = content.replace(
      "import LeafletMap from '../../components/map/LeafletMap';",
      "import LeafletMap from '../../components/map/LeafletMap';\nimport { useUserLocation } from '../../hooks/useUserLocation';"
    );
    console.log('  + import useUserLocation');
  }

  // 6b) Adicionar const userLocation logo apos resolvedLogoUrl
  if (!content.includes('const userLocation = useUserLocation()')) {
    content = content.replace(
      'const resolvedLogoUrl = useResolvedFirebaseUrl(business?.logo || business?.coverImage);',
      'const resolvedLogoUrl = useResolvedFirebaseUrl(business?.logo || business?.coverImage);\n  const userLocation = useUserLocation();'
    );
    console.log('  + const userLocation = useUserLocation()');
  }

  // 6c) Adicionar userLocation prop e onMarkerPress no LeafletMap
  if (!/userLocation=\{userLocation\}/.test(content)) {
    content = content.replace(
      'showUserLocation={true}',
      `userLocation={userLocation}
                    showUserLocation={true}
                    onMarkerPress={(m) =>
                      Linking.openURL(
                        \`https://www.google.com/maps/dir/?api=1&destination=\${m.latitude},\${m.longitude}\`
                      )
                    }`
    );
    console.log('  + userLocation + onMarkerPress (abre Google Maps com rotas)');
  }

  if (content !== original) {
    fs.writeFileSync(file, content, 'utf8');
  } else {
    console.log('  (nada a mudar)');
  }
}

console.log('\n=== PRONTO ===');
console.log('Verifique os arquivos antes de commitar.');
