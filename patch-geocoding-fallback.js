// patch-geocoding-fallback.js
// Reescreve getCoordinatesFromAddress com fallback em cascata.
//
// Problema: ruas do interior (ex: Maracai-SP) muitas vezes nao estao
// mapeadas no OpenStreetMap, entao a busca pelo endereco completo
// retorna [] (vazio) e o estabelecimento nao aparece no mapa.
//
// Solucao: tentar varias versoes do endereco, do mais especifico ao
// mais generico, parando na primeira que retornar resultado:
//   1) endereco completo (como veio)
//   2) sem o numero (rua + bairro + cidade + estado)
//   3) so cidade + estado (ultimo trecho apos a ultima virgula / hifen)
// Assim o pin cai pelo menos na cidade certa.
//
// Uso: node patch-geocoding-fallback.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/services/maps.ts');
let content = fs.readFileSync(FILE, 'utf8');
const original = content;
fs.writeFileSync(FILE + '.bak-fallback-' + Date.now(), original, 'utf8');

const eol = content.includes('\r\n') ? '\r\n' : '\n';
const cr = eol === '\r\n' ? '\r' : '';

if (content.includes('// fallback em cascata')) {
  console.log('Ja reescrita (fallback presente). Nada a fazer.');
  process.exit(0);
}

const lines = content.split('\n');

// Localizar inicio: linha com "export const getCoordinatesFromAddress = async ("
let startIdx = -1;
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('export const getCoordinatesFromAddress = async')) {
    startIdx = i;
    break;
  }
}
if (startIdx === -1) {
  console.error('ERRO: getCoordinatesFromAddress nao encontrada');
  process.exit(1);
}

// Voltar 2 linhas para incluir os comentarios acima (opcional/seguro):
// nao mexemos nos comentarios; comecamos no export.

// Localizar fim: primeiro "};" standalone apos startIdx
let endIdx = -1;
for (let i = startIdx; i < lines.length; i++) {
  if (lines[i].replace(/\r$/, '').trim() === '};') {
    endIdx = i;
    break;
  }
}
if (endIdx === -1) {
  console.error('ERRO: fim da funcao nao encontrado');
  process.exit(1);
}

console.log('getCoordinatesFromAddress: linhas', startIdx + 1, 'a', endIdx + 1);

const newFunc = [
  'export const getCoordinatesFromAddress = async (',
  '  address: string,',
  '  _apiKey?: string,',
  '): Promise<LocationData | null> => {',
  '  if (!address || !address.trim()) {',
  '    return null;',
  '  }',
  '',
  '  // Faz UMA consulta ao Nominatim para a query informada.',
  '  const tryQuery = async (queryStr: string): Promise<LocationData | null> => {',
  '    const trimmed = (queryStr || "").trim();',
  '    if (!trimmed) { return null; }',
  '    try {',
  '      const q = encodeURIComponent(trimmed);',
  '      const url = `https://nominatim.openstreetmap.org/search?q=${q}&format=json&limit=1&countrycodes=br&accept-language=pt-BR`;',
  '      console.log("[Nominatim search] tentando:", trimmed);',
  '      const response = await fetch(url, {',
  '        headers: { "User-Agent": NOMINATIM_USER_AGENT },',
  '      });',
  '      if (!response.ok) {',
  '        console.warn("[Nominatim search] HTTP", response.status);',
  '        return null;',
  '      }',
  '      const data = await response.json();',
  '      if (!Array.isArray(data) || data.length === 0) {',
  '        return null;',
  '      }',
  '      const first = data[0];',
  '      return {',
  '        latitude: parseFloat(first.lat),',
  '        longitude: parseFloat(first.lon),',
  '        address: first.display_name || trimmed,',
  '      };',
  '    } catch (error) {',
  '      console.warn("[Nominatim search] erro:", error);',
  '      return null;',
  '    }',
  '  };',
  '',
  '  // fallback em cascata: monta variacoes do endereco, do mais',
  '  // especifico ao mais generico, e usa a primeira que achar.',
  '  const full = address.trim();',
  '  const candidates: string[] = [full];',
  '',
  '  // Variacao sem numero: remove sequencias ", 123" (numero isolado)',
  '  const semNumero = full.replace(/,\\s*\\d+\\s*(?=,|$)/, "");',
  '  if (semNumero !== full) { candidates.push(semNumero); }',
  '',
  '  // Variacao so cidade + estado: pega o trecho final.',
  '  // O endereco estruturado termina em "... , Cidade - UF".',
  '  const hifenMatch = full.match(/([^,]+)\\s*-\\s*([A-Za-z]{2})\\s*$/);',
  '  if (hifenMatch) {',
  '    const cidade = hifenMatch[1].trim();',
  '    const uf = hifenMatch[2].trim();',
  '    candidates.push(`${cidade} - ${uf}`);',
  '  } else {',
  '    // sem hifen: usa os 2 ultimos trechos separados por virgula',
  '    const partes = full.split(",").map((p) => p.trim()).filter(Boolean);',
  '    if (partes.length >= 2) {',
  '      candidates.push(partes.slice(-2).join(", "));',
  '    } else if (partes.length === 1) {',
  '      candidates.push(partes[0]);',
  '    }',
  '  }',
  '',
  '  // remove duplicados mantendo a ordem',
  '  const seen = new Set<string>();',
  '  const uniqueCandidates = candidates.filter((c) => {',
  '    const key = c.toLowerCase();',
  '    if (seen.has(key)) { return false; }',
  '    seen.add(key);',
  '    return true;',
  '  });',
  '',
  '  for (const candidate of uniqueCandidates) {',
  '    const result = await tryQuery(candidate);',
  '    if (result) {',
  '      console.log("[Nominatim search] achou com:", candidate, "->", result.latitude, result.longitude);',
  '      return result;',
  '    }',
  '  }',
  '',
  '  console.warn("[Nominatim search] nenhuma variacao encontrou:", full);',
  '  return null;',
  '};',
].map(l => l + cr);

lines.splice(startIdx, endIdx - startIdx + 1, ...newFunc);

const newContent = lines.join('\n');
if (newContent === original) {
  console.log('Nenhuma mudanca.');
  process.exit(1);
}
fs.writeFileSync(FILE, newContent, 'utf8');
console.log('OK: getCoordinatesFromAddress reescrita com fallback em cascata.');
console.log('  Tentativas: 1) completo  2) sem numero  3) cidade + estado');
