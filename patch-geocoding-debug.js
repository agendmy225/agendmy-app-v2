// patch-geocoding-debug.js
// Adiciona logs de debug nas funcoes Nominatim do maps.ts para descobrir
// por que business.location nao esta sendo salvo (estabelecimentos novos /
// endereco editado nao aparecem no mapa).
//
// Tambem limpa a chamada no BusinessSettingsScreen para nao depender mais
// de Config.GOOGLE_MAPS_API_KEY (passa string vazia, que a funcao ignora).
//
// Uso: node patch-geocoding-debug.js

const fs = require('fs');
const path = require('path');

// ============================================================
// 1) maps.ts - adicionar logs no getCoordinatesFromAddress
// ============================================================
{
  const FILE = path.resolve('src/services/maps.ts');
  let content = fs.readFileSync(FILE, 'utf8');
  const original = content;
  fs.writeFileSync(FILE + '.bak-debug-' + Date.now(), original, 'utf8');

  const eol = content.includes('\r\n') ? '\r\n' : '\n';

  // Adicionar log logo apos a construcao da URL no search (forward)
  const searchAnchor = `    const url = \`https://nominatim.openstreetmap.org/search?q=\${q}&format=json&limit=1&countrycodes=br&accept-language=pt-BR\`;`;
  const searchLog = searchAnchor + eol + `    console.log('[Nominatim search] buscando:', address, '->', url);`;
  if (content.includes(searchAnchor) && !content.includes("[Nominatim search] buscando:")) {
    content = content.replace(searchAnchor, searchLog);
    console.log('maps.ts: + log na URL do search');
  }

  // Adicionar log do resultado antes do return no search
  const resultAnchor = `    const first = data[0];`;
  const resultLog = resultAnchor + eol + `    console.log('[Nominatim search] resultado lat/lon:', first?.lat, first?.lon);`;
  if (content.includes(resultAnchor) && !content.includes("[Nominatim search] resultado lat/lon:")) {
    content = content.replace(resultAnchor, resultLog);
    console.log('maps.ts: + log do resultado lat/lon');
  }

  if (content !== original) {
    fs.writeFileSync(FILE, content, 'utf8');
    console.log('maps.ts salvo.');
  } else {
    console.log('maps.ts: nenhuma mudanca (logs ja presentes?)');
  }
}

// ============================================================
// 2) BusinessSettingsScreen.tsx - limpar chamada do geocoding
// ============================================================
{
  const FILE = path.resolve('src/features/business/BusinessSettingsScreen.tsx');
  let content = fs.readFileSync(FILE, 'utf8');
  const original = content;
  fs.writeFileSync(FILE + '.bak-debug-' + Date.now(), original, 'utf8');

  const eol = content.includes('\r\n') ? '\r\n' : '\n';

  // Trocar a chamada que usa Config.GOOGLE_MAPS_API_KEY por chamada limpa + log
  const oldCall = `          const coordinates = await getCoordinatesFromAddress(fullAddress, Config.GOOGLE_MAPS_API_KEY || '');`;
  const newCall = `          console.log('[BusinessSettings] geocoding endereco:', fullAddress);
          const coordinates = await getCoordinatesFromAddress(fullAddress);
          console.log('[BusinessSettings] coordinates recebidas:', coordinates);`;

  if (content.includes("[BusinessSettings] geocoding endereco:")) {
    console.log('BusinessSettingsScreen: ja patchado');
  } else if (content.includes(oldCall)) {
    content = content.replace(oldCall, newCall.replace(/\n/g, eol));
    console.log('BusinessSettingsScreen: + chamada limpa e logs');
  } else {
    console.warn('BusinessSettingsScreen: AVISO anchor da chamada nao bateu (talvez espacamento diferente)');
    // Fallback flexivel: procurar por getCoordinatesFromAddress(fullAddress
    const re = /const coordinates = await getCoordinatesFromAddress\(fullAddress[^;]*\);/;
    if (re.test(content)) {
      content = content.replace(re, `console.log('[BusinessSettings] geocoding endereco:', fullAddress);${eol}          const coordinates = await getCoordinatesFromAddress(fullAddress);${eol}          console.log('[BusinessSettings] coordinates recebidas:', coordinates);`);
      console.log('BusinessSettingsScreen: + chamada limpa (via regex)');
    } else {
      console.error('BusinessSettingsScreen: ERRO nao encontrei a chamada getCoordinatesFromAddress(fullAddress...)');
    }
  }

  if (content !== original) {
    fs.writeFileSync(FILE, content, 'utf8');
    console.log('BusinessSettingsScreen salvo.');
  }
}

console.log('\nPRONTO. Build, instale, edite um endereco e capture o log com:');
console.log("  Select-String '[Nominatim' e '[BusinessSettings'");
