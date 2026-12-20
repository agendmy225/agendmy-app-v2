// patch-nominatim-debug-status.js
// Substitui o Alert de debug atual por um que faz um fetch de TESTE direto
// ao Nominatim e mostra o STATUS HTTP + a resposta crua. Assim descobrimos
// por que retorna NULO (endereco nao encontrado vs erro de rede vs 403/429).
//
// Uso: node patch-nominatim-debug-status.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/features/business/BusinessSettingsScreen.tsx');
let content = fs.readFileSync(FILE, 'utf8');
const original = content;
fs.writeFileSync(FILE + '.bak-dbgstatus-' + Date.now(), original, 'utf8');

const eol = content.includes('\r\n') ? '\r\n' : '\n';

const lines = content.split('\n');

// Localizar a linha do Alert de debug atual
let alertIdx = -1;
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes("Alert.alert('DEBUG Geocoding'")) {
    alertIdx = i;
    break;
  }
}

if (alertIdx === -1) {
  console.error('ERRO: linha do Alert DEBUG Geocoding nao encontrada');
  process.exit(1);
}

const indent = lines[alertIdx].match(/^(\s*)/)[0];

// Bloco novo: faz fetch de teste e mostra status + resposta
const debugBlock = [
  indent + '// DEBUG: testar Nominatim diretamente e mostrar status + resposta crua',
  indent + 'try {',
  indent + "  const _testUrl = 'https://nominatim.openstreetmap.org/search?q=' + encodeURIComponent(fullAddress) + '&format=json&limit=1&countrycodes=br&accept-language=pt-BR';",
  indent + "  const _testResp = await fetch(_testUrl, { headers: { 'User-Agent': 'AgendMy/1.0' } });",
  indent + '  const _testText = await _testResp.text();',
  indent + "  Alert.alert('DEBUG Nominatim', 'Status HTTP: ' + _testResp.status + '\\n\\nResposta (300 chars):\\n' + _testText.substring(0, 300));",
  indent + '} catch (_e) {',
  indent + "  Alert.alert('DEBUG Nominatim ERRO', 'Excecao de rede:\\n' + String(_e));",
  indent + '}',
];

const eolCR = eol === '\r\n' ? '\r' : '';
const debugBlockEol = debugBlock.map(l => l + eolCR);

lines.splice(alertIdx, 1, ...debugBlockEol);

content = lines.join('\n');
fs.writeFileSync(FILE, content, 'utf8');
console.log('OK: Alert de debug substituido por fetch de teste com status HTTP.');
console.log('Linha modificada:', alertIdx + 1);
