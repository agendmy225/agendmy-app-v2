// patch-map-fixes-2.js
// Resolve mais 4 issues:
//   1) Logo nao atualiza: ordena arquivos por nome desc + cache-bust na URL
//   2) Algumas logos somem: conserta o onerror referenciando m.name fora de escopo
//   3) Owner nao ve outros estabelecimentos: usar allBusinessesLoaded (sem filtro de cidade)
//   4) Estrela de avaliacao no marker (badge "⭐ 3.1")
//
// Uso: node patch-map-fixes-2.js

const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();

function backup(file) {
  const c = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file + '.bak2-' + Date.now(), c, 'utf8');
  return c;
}

// ============================================================
// 1) useMarkerImage.ts - ordenar arquivos por nome desc
// ============================================================
{
  const file = path.join(ROOT, 'src/hooks/useMarkerImage.ts');
  let content = backup(file);
  const original = content;
  console.log('--- useMarkerImage.ts ---');

  // Substitui as duas ocorrencias do find('logo_') por uma versao ordenada
  // Nome do arquivo no Storage e tipo "logo_<timestamp>.<ext>" — ordenacao
  // alfabetica desc do nome equivale a "mais recente primeiro".
  const oldPattern = /const logoFile = files\.items\.find\(item => item\.name\.startsWith\('logo_'\)\);/g;
  const newSnippet =
    "const logoFile = files.items\n              .filter(item => item.name.startsWith('logo_'))\n              .sort((a, b) => b.name.localeCompare(a.name))[0];";
  const before = content.match(oldPattern)?.length || 0;
  content = content.replace(oldPattern, newSnippet);
  const after = content.match(oldPattern)?.length || 0;
  if (before > 0 && after === 0) {
    console.log(`  ~ ${before} ocorrencia(s) de find('logo_') substituidas por sort desc`);
  } else {
    console.warn('  AVISO: padrao do find(logo_) nao encontrado ou ja modificado');
  }

  if (content !== original) fs.writeFileSync(file, content, 'utf8');
}

// ============================================================
// 2) LeafletMap.tsx - 4 mudancas no HTML do Leaflet
// ============================================================
{
  const file = path.join(ROOT, 'src/components/map/LeafletMap.tsx');
  let content = backup(file);
  const original = content;
  console.log('\n--- LeafletMap.tsx ---');

  // 2a) Adicionar `rating` na interface LeafletMarker
  if (!/rating\?:\s*number/.test(content)) {
    content = content.replace(
      'category?: string;',
      "category?: string;\n  rating?: number;"
    );
    console.log('  + LeafletMarker.rating?: number');
  }

  // 2b) Substituir todo o bloco markers.forEach (e o CSS) por versao corrigida
  //
  // O CSS atual tem .business-marker e .business-marker-fallback.
  // Vamos: (i) embrulhar em wrapper para acomodar badge,
  //         (ii) adicionar .business-rating-badge,
  //         (iii) corrigir o forEach (initial pre-calculada + cache-bust + badge).

  // 2b.i) Adicionar CSS do wrapper e badge logo apos .business-marker-fallback
  if (!content.includes('.business-marker-wrapper')) {
    const cssAnchor = `.business-marker-fallback {
    background: #d31027; color: #fff;
    font-weight: bold; font-size: 14px;
    width: 100%; height: 100%;
    display: flex; align-items: center; justify-content: center;
  }`;
    const cssAdd = `
  .business-marker-wrapper {
    position: relative;
    width: 44px; height: 60px;
  }
  .business-rating-badge {
    position: absolute;
    top: 40px; left: 50%;
    transform: translateX(-50%);
    background: #fff;
    color: #d31027;
    font-size: 10px;
    font-weight: bold;
    padding: 1px 6px;
    border-radius: 10px;
    box-shadow: 0 1px 3px rgba(0,0,0,0.3);
    white-space: nowrap;
    line-height: 14px;
  }`;
    if (content.includes(cssAnchor)) {
      content = content.replace(cssAnchor, cssAnchor + cssAdd);
      console.log('  + CSS .business-marker-wrapper e .business-rating-badge');
    } else {
      console.warn('  AVISO: CSS .business-marker-fallback nao encontrado');
    }
  }

  // 2b.ii) Substituir o forEach inteiro
  const oldForEach = /markers\.forEach\(function\(m\) \{[\s\S]*?marker\.bindPopup\([^)]*\);\s*\}\);/;
  const newForEach = `markers.forEach(function(m) {
    var initial = (m.name ? m.name.charAt(0).toUpperCase() : '?');
    var fallbackHtml = '<div class="business-marker-fallback">' + initial + '</div>';
    var inner;
    if (m.logoUrl) {
      var safeUrl = String(m.logoUrl).replace(/"/g, '&quot;');
      var sep = safeUrl.indexOf('?') >= 0 ? '&' : '?';
      var bustedUrl = safeUrl + sep + 't=' + Date.now();
      var safeFallback = fallbackHtml.replace(/'/g, "\\\\'");
      inner = '<div class="business-marker">'
        + '<img src="' + bustedUrl + '" '
        +     'onerror="this.parentElement.innerHTML=\\'' + safeFallback + '\\'" '
        +     '/>'
        + '</div>';
    } else {
      inner = '<div class="business-marker">' + fallbackHtml + '</div>';
    }
    var ratingBadge = '';
    if (typeof m.rating === 'number' && m.rating > 0) {
      ratingBadge = '<div class="business-rating-badge">' + '\\u2B50\\u00A0' + m.rating.toFixed(1) + '</div>';
    }
    var html = '<div class="business-marker-wrapper">' + inner + ratingBadge + '</div>';
    var icon = L.divIcon({
      html: html,
      className: '',
      iconSize: [44, 60],
      iconAnchor: [22, 22]
    });
    var marker = L.marker([m.latitude, m.longitude], { icon: icon }).addTo(map);
    marker.on('click', function() {
      postMsg('marker_press', m);
    });
    marker.bindPopup('<b>' + (m.name || '') + '</b>' + (m.category ? '<br/>' + m.category : ''));
  });`;

  if (oldForEach.test(content)) {
    content = content.replace(oldForEach, newForEach);
    console.log('  ~ markers.forEach reescrito (initial pre-calc + cache-bust + badge rating)');
  } else {
    console.warn('  AVISO: bloco markers.forEach nao encontrado');
  }

  if (content !== original) fs.writeFileSync(file, content, 'utf8');
}

// ============================================================
// 3) useBusinessMarkers.ts - incluir rating
// ============================================================
{
  const file = path.join(ROOT, 'src/hooks/useBusinessMarkers.ts');
  let content = backup(file);
  const original = content;
  console.log('\n--- useBusinessMarkers.ts ---');

  if (!content.includes('rating: b.rating')) {
    content = content.replace(
      'category: b.category,',
      "category: b.category,\n        rating: b.rating,"
    );
    console.log('  + rating: b.rating no marker');
  }

  if (content !== original) fs.writeFileSync(file, content, 'utf8');
}

// ============================================================
// 4) OwnerHomeScreen.tsx - usar allBusinessesLoaded no mapa
// ============================================================
{
  const file = path.join(ROOT, 'src/screens/OwnerHomeScreen.tsx');
  let content = backup(file);
  const original = content;
  console.log('\n--- OwnerHomeScreen.tsx ---');

  // Trocar APENAS a chamada do useBusinessMarkers (nao mexer em outros usos
  // de businessesForMap, que continuam servindo a lista lateral).
  if (!content.includes('useBusinessMarkers(allBusinessesLoaded')) {
    content = content.replace(
      'const leafletMarkers = useBusinessMarkers(businessesForMap, markersRefreshKey);',
      'const leafletMarkers = useBusinessMarkers(allBusinessesLoaded, markersRefreshKey);'
    );
    console.log('  ~ useBusinessMarkers agora usa allBusinessesLoaded (sem filtro de cidade)');
  } else {
    console.log('  (ja estava usando allBusinessesLoaded)');
  }

  if (content !== original) fs.writeFileSync(file, content, 'utf8');
}

console.log('\n=== PRONTO ===');
