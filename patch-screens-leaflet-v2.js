// patch-screens-leaflet-v2.js
// Versao corrigida do patch anterior. Regex agora exige que <MapView seja JSX
// (esta no inicio de uma linha com indentacao), nunca casando com useRef<MapView>.
//
// Uso: node patch-screens-leaflet-v2.js

const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const HOME = path.join(ROOT, 'src/screens/HomeScreen.tsx');
const OWNER = path.join(ROOT, 'src/screens/OwnerHomeScreen.tsx');

function patchScreen({ file, name, indent, navCallback }) {
  if (!fs.existsSync(file)) {
    console.error(`ERRO: ${name} nao encontrado`);
    return false;
  }

  let content = fs.readFileSync(file, 'utf8');
  const original = content;
  fs.writeFileSync(file + '.backup-v2-' + Date.now(), original, 'utf8');

  const changes = [];

  // ---- a) Adicionar imports (idempotente) ----
  if (!content.includes("from '../components/map/LeafletMap'")) {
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
    } else {
      console.error(`AVISO em ${name}: import de MapView nao encontrado`);
    }
  }

  // ---- b) Inserir chamada do hook (idempotente) ----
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
      console.error(`AVISO em ${name}: useRef<MapView> nao encontrado`);
    }
  }

  // ---- c) Substituir <MapView>...</MapView> (REGEX CORRIGIDO) ----
  //
  // Versao antiga: /<MapView[\s\S]*?<\/MapView>/
  //   -> casava com "useRef<MapView>" pq <MapView esta presente.
  //
  // Versao nova: exige que <MapView esteja no inicio de uma linha (indented),
  //   ou seja, e um elemento JSX e nao um type generic.
  //   Captura a indentacao no grupo 1 para preservar quando substituir.
  //
  const mapViewRegex = /^([ \t]+)<MapView\b[\s\S]*?<\/MapView>/m;
  const m = content.match(mapViewRegex);
  if (m) {
    const baseIndent = m[1]; // indentacao real do <MapView no arquivo
    const inner = baseIndent + '  '; // 2 espacos a mais para props
    const replacement =
      `${baseIndent}<LeafletMap\n` +
      `${inner}style={styles.map}\n` +
      `${inner}initialRegion={{\n` +
      `${inner}  latitude: mapRegion.latitude,\n` +
      `${inner}  longitude: mapRegion.longitude,\n` +
      `${inner}  zoom: 13,\n` +
      `${inner}}}\n` +
      `${inner}markers={leafletMarkers}\n` +
      `${inner}showUserLocation\n` +
      `${inner}onMarkerPress={${navCallback}}\n` +
      `${baseIndent}/>`;
    content = content.replace(mapViewRegex, replacement);
    changes.push('~ <MapView>...</MapView> -> <LeafletMap />');
  } else {
    console.error(`AVISO em ${name}: bloco JSX <MapView>...</MapView> nao encontrado`);
  }

  // ---- d) Salvar ----
  if (content === original) {
    console.log(`\n${name}: nenhuma mudanca aplicada.`);
    return false;
  }
  fs.writeFileSync(file, content, 'utf8');
  console.log(`\n=== MUDANCAS em ${name} ===`);
  changes.forEach((c) => console.log('  ' + c));
  return true;
}

// ============================================================
// EXECUTAR
// ============================================================
patchScreen({
  file: HOME,
  name: 'HomeScreen.tsx',
  navCallback:
    "(m) => navigation.navigate('BusinessDetails', { businessId: m.id })",
});

patchScreen({
  file: OWNER,
  name: 'OwnerHomeScreen.tsx',
  navCallback:
    "(m) => navigation.navigate('BusinessDetails', { businessId: m.id })",
});

console.log('\nPronto. Verifique os arquivos antes de commitar.');
