// patch-nominatim-geocoding.js
// FASE 1: substitui Google Maps Geocoding por Nominatim (OpenStreetMap).
//
// Por que:
//   - App ja usa OpenStreetMap via Leaflet
//   - Google Maps Geocoding precisa de API Key (que esta vazia em Config)
//   - Sem chave, getCoordinatesFromAddress retornava null, e o
//     business.location nao era atualizado ao salvar endereco.
//
// O que faz:
//   - Substitui getAddressFromCoordinates (reverso) por Nominatim reverse
//   - Substitui getCoordinatesFromAddress (forward) por Nominatim search
//   - Mantem assinaturas iguais (segundo parametro apiKey eh ignorado)
//   - Adiciona User-Agent (exigencia do Nominatim)
//
// Uso: node patch-nominatim-geocoding.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/services/maps.ts');

if (!fs.existsSync(FILE)) {
  console.error('ERRO: src/services/maps.ts nao encontrado');
  process.exit(1);
}

let content = fs.readFileSync(FILE, 'utf8');
const original = content;

// Backup
fs.writeFileSync(FILE + '.bak-nominatim-' + Date.now(), original, 'utf8');

// Detectar EOL para preservar
const eol = content.includes('\r\n') ? '\r\n' : '\n';
console.log('EOL detectado:', eol === '\r\n' ? 'CRLF' : 'LF');

// ============================================================
// Helpers Nominatim
// ============================================================
// Estrategia: usar regex para encontrar do comentario ate o `};`
// que fecha a funcao. Cada funcao eh um bloco bem delimitado.

const helpersHeader = `// ============================================================
// Geocoding via Nominatim (OpenStreetMap) - gratis, sem chave
// Nominatim exige User-Agent valido. Veja: https://operations.osmfoundation.org/policies/nominatim/
// ============================================================
const NOMINATIM_USER_AGENT = 'AgendMy/1.0';
`;

// Adicionar header se nao existe
if (!content.includes('NOMINATIM_USER_AGENT')) {
  // Inserir logo apos os imports (depois do ultimo import)
  const lastImportIdx = content.lastIndexOf('import ');
  if (lastImportIdx === -1) {
    console.error('ERRO: nenhum import encontrado');
    process.exit(1);
  }
  // Achar fim da linha do ultimo import
  const lineEndIdx = content.indexOf('\n', lastImportIdx);
  if (lineEndIdx === -1) {
    console.error('ERRO: nao achei fim da linha do ultimo import');
    process.exit(1);
  }
  content = content.slice(0, lineEndIdx + 1) + eol + helpersHeader.replace(/\n/g, eol) + content.slice(lineEndIdx + 1);
  console.log('+ Constante NOMINATIM_USER_AGENT adicionada');
}

// ============================================================
// 1) Substituir getAddressFromCoordinates
// ============================================================
const oldReverse = `// Obter endereço a partir de coordenadas (usando Google Geocoding API)
export const getAddressFromCoordinates = async (
  latitude: number,
  longitude: number,
  apiKey: string,
): Promise<string | null> => {
  if (!apiKey) {
    console.warn('Google Maps API Key is missing for geocoding.');
    return null;
  }
  try {
    const url = \`https://maps.googleapis.com/maps/api/geocode/json?latlng=\${latitude},\${longitude}&key=\${apiKey}\`;

    const response = await fetch(url);
    const data = await response.json();

    if (data.status === 'OK' && data.results.length > 0) {
      const address = data.results[0].formatted_address;
      return address;
    }

    return null;
  } catch (error) {
    return null;
  }
};`;

const newReverse = `// Obter endereco a partir de coordenadas (Nominatim/OpenStreetMap)
// Segundo parametro mantido por retrocompatibilidade, ignorado.
export const getAddressFromCoordinates = async (
  latitude: number,
  longitude: number,
  _apiKey?: string,
): Promise<string | null> => {
  try {
    const url = \`https://nominatim.openstreetmap.org/reverse?lat=\${latitude}&lon=\${longitude}&format=json&accept-language=pt-BR\`;
    const response = await fetch(url, {
      headers: { 'User-Agent': NOMINATIM_USER_AGENT },
    });
    if (!response.ok) {
      console.warn('[Nominatim reverse] HTTP', response.status);
      return null;
    }
    const data = await response.json();
    return data?.display_name || null;
  } catch (error) {
    console.warn('[Nominatim reverse] erro:', error);
    return null;
  }
};`;

if (content.includes('// Obter endereco a partir de coordenadas (Nominatim/OpenStreetMap)')) {
  console.log('  (getAddressFromCoordinates ja em Nominatim)');
} else if (content.includes(oldReverse)) {
  content = content.replace(oldReverse, newReverse.replace(/\n/g, eol));
  console.log('+ getAddressFromCoordinates migrado para Nominatim');
} else {
  console.warn('AVISO: bloco antigo de getAddressFromCoordinates nao bateu');
}

// ============================================================
// 2) Substituir getCoordinatesFromAddress
// ============================================================
const oldForward = `// Obter coordenadas a partir de um endereço (usando Google Geocoding API)
export const getCoordinatesFromAddress = async (
  address: string,
  apiKey: string,
): Promise<LocationData | null> => {
  if (!apiKey) {
    console.warn('Google Maps API Key is missing for geocoding.');
    return null;
  }
  try {
    const encodedAddress = encodeURIComponent(address);
    const url = \`https://maps.googleapis.com/maps/api/geocode/json?address=\${encodedAddress}&key=\${apiKey}\`;

    const response = await fetch(url);
    const data = await response.json();

    if (data.status === 'OK' && data.results.length > 0) {
      const { lat, lng } = data.results[0].geometry.location;
      const locationData = {
        latitude: lat,
        longitude: lng,
        address: data.results[0].formatted_address, // Optionally include formatted address
      };
      return locationData;
    }

    return null;
  } catch (error) {
    return null;
  }
};`;

const newForward = `// Obter coordenadas a partir de um endereco (Nominatim/OpenStreetMap)
// Segundo parametro mantido por retrocompatibilidade, ignorado.
export const getCoordinatesFromAddress = async (
  address: string,
  _apiKey?: string,
): Promise<LocationData | null> => {
  if (!address || !address.trim()) {
    return null;
  }
  try {
    const q = encodeURIComponent(address.trim());
    // countrycodes=br restringe a resultados no Brasil (mais preciso para nosso caso)
    const url = \`https://nominatim.openstreetmap.org/search?q=\${q}&format=json&limit=1&countrycodes=br&accept-language=pt-BR\`;
    const response = await fetch(url, {
      headers: { 'User-Agent': NOMINATIM_USER_AGENT },
    });
    if (!response.ok) {
      console.warn('[Nominatim search] HTTP', response.status);
      return null;
    }
    const data = await response.json();
    if (!Array.isArray(data) || data.length === 0) {
      console.warn('[Nominatim search] sem resultados para:', address);
      return null;
    }
    const first = data[0];
    return {
      latitude: parseFloat(first.lat),
      longitude: parseFloat(first.lon),
      address: first.display_name || address,
    };
  } catch (error) {
    console.warn('[Nominatim search] erro:', error);
    return null;
  }
};`;

if (content.includes('// Obter coordenadas a partir de um endereco (Nominatim/OpenStreetMap)')) {
  console.log('  (getCoordinatesFromAddress ja em Nominatim)');
} else if (content.includes(oldForward)) {
  content = content.replace(oldForward, newForward.replace(/\n/g, eol));
  console.log('+ getCoordinatesFromAddress migrado para Nominatim');
} else {
  console.warn('AVISO: bloco antigo de getCoordinatesFromAddress nao bateu');
}

// ============================================================
// SALVAR
// ============================================================
if (content === original) {
  console.log('\nNenhuma mudanca aplicada.');
  process.exit(1);
}

fs.writeFileSync(FILE, content, 'utf8');
console.log('\nArquivo salvo em UTF-8.');
console.log('\nProximo passo: testar criando/editando um estabelecimento.');
console.log('O endereco vai ser geocoded via Nominatim (gratis, sem chave).');
