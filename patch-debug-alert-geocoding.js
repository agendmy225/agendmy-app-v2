// patch-debug-alert-geocoding.js
// Adiciona um Alert TEMPORARIO de diagnostico no BusinessSettingsScreen,
// que mostra o resultado do geocoding Nominatim ao salvar o endereco.
//
// Como console.log eh removido em builds release, usamos Alert (visivel)
// para descobrir se o Nominatim retorna coordenadas ou nao.
//
// IMPORTANTE: isto eh TEMPORARIO, so para debug. Removeremos depois.
//
// Uso: node patch-debug-alert-geocoding.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/features/business/BusinessSettingsScreen.tsx');
let content = fs.readFileSync(FILE, 'utf8');
const original = content;

fs.writeFileSync(FILE + '.bak-dbgalert-' + Date.now(), original, 'utf8');

const eol = content.includes('\r\n') ? '\r\n' : '\n';

if (content.includes('DEBUG Geocoding')) {
  console.log('Alert de debug ja presente.');
  process.exit(0);
}

// Ancora: a linha de log das coordenadas recebidas (adicionada no patch anterior)
const anchor = `console.log('[BusinessSettings] coordinates recebidas:', coordinates);`;

const alertLine = `console.log('[BusinessSettings] coordinates recebidas:', coordinates);
          Alert.alert('DEBUG Geocoding', 'Endereco enviado:\\n' + fullAddress + '\\n\\nResultado do Nominatim:\\n' + (coordinates ? ('lat ' + coordinates.latitude + '\\nlon ' + coordinates.longitude) : 'NULO - nao retornou coordenadas'));`;

if (content.includes(anchor)) {
  content = content.replace(anchor, alertLine.replace(/\n/g, eol));
  fs.writeFileSync(FILE, content, 'utf8');
  console.log('OK: Alert de debug adicionado apos a chamada de geocoding.');
} else {
  console.warn('AVISO: anchor do log nao encontrado. Tentando fallback...');
  // Fallback: inserir apos a linha da chamada getCoordinatesFromAddress
  const anchor2 = `const coordinates = await getCoordinatesFromAddress(fullAddress);`;
  const alertLine2 = `const coordinates = await getCoordinatesFromAddress(fullAddress);
          Alert.alert('DEBUG Geocoding', 'Endereco enviado:\\n' + fullAddress + '\\n\\nResultado do Nominatim:\\n' + (coordinates ? ('lat ' + coordinates.latitude + '\\nlon ' + coordinates.longitude) : 'NULO - nao retornou coordenadas'));`;
  if (content.includes(anchor2)) {
    content = content.replace(anchor2, alertLine2.replace(/\n/g, eol));
    fs.writeFileSync(FILE, content, 'utf8');
    console.log('OK (fallback): Alert de debug adicionado apos getCoordinatesFromAddress.');
  } else {
    console.error('ERRO: nao encontrei onde inserir o Alert. Cole as linhas ~330-340 do arquivo.');
    process.exit(1);
  }
}
