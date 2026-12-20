// patch-nominatim-v2.js
// Versao robusta que usa abordagem line-by-line para substituir as funcoes
// de geocoding por Nominatim. Encontra a linha do comentario e substitui
// ate a primeira linha que eh apenas "};".

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/services/maps.ts');
let content = fs.readFileSync(FILE, 'utf8');
const original = content;

// Backup
fs.writeFileSync(FILE + '.bak-v2-' + Date.now(), original, 'utf8');

const eol = content.includes('\r\n') ? '\r\n' : '\n';
const eolCR = eol === '\r\n' ? '\r' : '';

const lines = content.split('\n');

function findFunction(startMarker) {
  let startIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes(startMarker)) {
      startIdx = i;
      break;
    }
  }
  if (startIdx === -1) return null;

  // Achar o "};" final (linha que tem apenas "};")
  let endIdx = -1;
  for (let i = startIdx + 1; i < lines.length; i++) {
    const t = lines[i].replace(/\r$/, '').trim();
    if (t === '};') {
      endIdx = i;
      break;
    }
  }
  return endIdx > -1 ? { startIdx, endIdx } : null;
}

const newReverseLines = [
  '// Obter endereco a partir de coordenadas (Nominatim/OpenStreetMap)',
  '// Segundo parametro mantido por retrocompatibilidade, ignorado.',
  'export const getAddressFromCoordinates = async (',
  '  latitude: number,',
  '  longitude: number,',
  '  _apiKey?: string,',
  '): Promise<string | null> => {',
  '  try {',
  '    const url = `https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json&accept-language=pt-BR`;',
  '    const response = await fetch(url, {',
  '      headers: { \'User-Agent\': NOMINATIM_USER_AGENT },',
  '    });',
  '    if (!response.ok) {',
  '      console.warn(\'[Nominatim reverse] HTTP\', response.status);',
  '      return null;',
  '    }',
  '    const data = await response.json();',
  '    return data?.display_name || null;',
  '  } catch (error) {',
  '    console.warn(\'[Nominatim reverse] erro:\', error);',
  '    return null;',
  '  }',
  '};',
].map(l => l + eolCR);

const newForwardLines = [
  '// Obter coordenadas a partir de um endereco (Nominatim/OpenStreetMap)',
  '// Segundo parametro mantido por retrocompatibilidade, ignorado.',
  'export const getCoordinatesFromAddress = async (',
  '  address: string,',
  '  _apiKey?: string,',
  '): Promise<LocationData | null> => {',
  '  if (!address || !address.trim()) {',
  '    return null;',
  '  }',
  '  try {',
  '    const q = encodeURIComponent(address.trim());',
  '    // countrycodes=br restringe a resultados no Brasil',
  '    const url = `https://nominatim.openstreetmap.org/search?q=${q}&format=json&limit=1&countrycodes=br&accept-language=pt-BR`;',
  '    const response = await fetch(url, {',
  '      headers: { \'User-Agent\': NOMINATIM_USER_AGENT },',
  '    });',
  '    if (!response.ok) {',
  '      console.warn(\'[Nominatim search] HTTP\', response.status);',
  '      return null;',
  '    }',
  '    const data = await response.json();',
  '    if (!Array.isArray(data) || data.length === 0) {',
  '      console.warn(\'[Nominatim search] sem resultados para:\', address);',
  '      return null;',
  '    }',
  '    const first = data[0];',
  '    return {',
  '      latitude: parseFloat(first.lat),',
  '      longitude: parseFloat(first.lon),',
  '      address: first.display_name || address,',
  '    };',
  '  } catch (error) {',
  '    console.warn(\'[Nominatim search] erro:\', error);',
  '    return null;',
  '  }',
  '};',
].map(l => l + eolCR);

// IMPORTANTE: substituir do fim para o inicio para nao bagunca indices
// Vamos achar os 2 ranges primeiro.

// Procurar pelo marcador unico de cada uma:
// getAddressFromCoordinates: "Obter endereço a partir de coordenadas" 
// getCoordinatesFromAddress: "Obter coordenadas a partir de um endereço"

// 1) getAddressFromCoordinates (reverse)
const reverseRange = findFunction('Obter endereço a partir de coordenadas');
// 2) getCoordinatesFromAddress (forward)
const forwardRange = findFunction('Obter coordenadas a partir de um endereço');

console.log('reverseRange:', reverseRange);
console.log('forwardRange:', forwardRange);

if (!reverseRange) console.warn('AVISO: getAddressFromCoordinates nao encontrado');
if (!forwardRange) console.warn('AVISO: getCoordinatesFromAddress nao encontrado');

// Substituir do fim para o inicio
let newLines = [...lines];

// Determinar qual vem primeiro
const ranges = [];
if (reverseRange) ranges.push({ ...reverseRange, replacement: newReverseLines, name: 'reverse' });
if (forwardRange) ranges.push({ ...forwardRange, replacement: newForwardLines, name: 'forward' });

// Ordenar decrescente por startIdx
ranges.sort((a, b) => b.startIdx - a.startIdx);

for (const r of ranges) {
  const removeCount = r.endIdx - r.startIdx + 1;
  newLines.splice(r.startIdx, removeCount, ...r.replacement);
  console.log(`  substituido ${r.name}: linhas ${r.startIdx + 1}..${r.endIdx + 1} (${removeCount} linhas) -> ${r.replacement.length} linhas`);
}

const newContent = newLines.join('\n');

if (newContent === original) {
  console.log('Nenhuma mudanca.');
  process.exit(1);
}

fs.writeFileSync(FILE, newContent, 'utf8');
console.log('\nOK salvo.');
