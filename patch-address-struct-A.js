// patch-address-struct-A.js
// FASE 2 - Etapa A (logica): prepara o BusinessSettingsScreen para endereco estruturado.
//   1) Interface BusinessSettings: + zipCode, neighborhood, city, state
//   2) State inicial: + os 4 campos
//   3) Carregamento (businessData -> settings): + os 4 campos
//   4) Import do servico ViaCEP
//   5) Geocoding: monta fullAddress com bairro + cidade + estado (sem o
//      complemento, que atrapalha o Nominatim) para achar coordenadas.
//
// A UI (inputs CEP/cidade/estado/bairro) vem no patch B.
//
// Uso: node patch-address-struct-A.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/features/business/BusinessSettingsScreen.tsx');
let content = fs.readFileSync(FILE, 'utf8');
const original = content;
fs.writeFileSync(FILE + '.bak-structA-' + Date.now(), original, 'utf8');

const eol = content.includes('\r\n') ? '\r\n' : '\n';
let changes = [];

// ---------------------------------------------
// 1) Interface: adicionar campos apos "addressComplement?: string;"
//    (primeira ocorrencia = dentro da interface BusinessSettings)
// ---------------------------------------------
{
  const anchor = `  address: string;${eol}  addressNumber: string;${eol}  addressComplement?: string;`;
  const replacement = `  address: string;${eol}  addressNumber: string;${eol}  addressComplement?: string;${eol}  zipCode?: string;${eol}  neighborhood?: string;${eol}  city?: string;${eol}  state?: string;`;
  if (content.includes('zipCode?: string;')) {
    console.log('  (interface ja tem zipCode)');
  } else if (content.includes(anchor)) {
    content = content.replace(anchor, replacement);
    changes.push('interface: +zipCode, neighborhood, city, state');
  } else {
    console.warn('  AVISO: anchor da interface nao bateu');
  }
}

// ---------------------------------------------
// 2) State inicial: apos "addressComplement: ''," (primeira ocorrencia)
// ---------------------------------------------
{
  const anchor = `    address: '',${eol}    addressNumber: '',${eol}    addressComplement: '',`;
  const replacement = `    address: '',${eol}    addressNumber: '',${eol}    addressComplement: '',${eol}    zipCode: '',${eol}    neighborhood: '',${eol}    city: '',${eol}    state: '',`;
  if (content.includes("zipCode: '',")) {
    console.log('  (state inicial ja tem zipCode)');
  } else if (content.includes(anchor)) {
    content = content.replace(anchor, replacement);
    changes.push('state inicial: +zipCode, neighborhood, city, state');
  } else {
    console.warn('  AVISO: anchor do state inicial nao bateu');
  }
}

// ---------------------------------------------
// 3) Carregamento: apos a linha addressComplement do businessData
// ---------------------------------------------
{
  const anchor = `          addressComplement: businessData.addressComplement || prevSettings.addressComplement,`;
  const replacement = anchor +
    `${eol}          zipCode: businessData.zipCode || prevSettings.zipCode || '',` +
    `${eol}          neighborhood: businessData.neighborhood || prevSettings.neighborhood || '',` +
    `${eol}          city: businessData.city || prevSettings.city || '',` +
    `${eol}          state: businessData.state || prevSettings.state || '',`;
  if (content.includes('zipCode: businessData.zipCode')) {
    console.log('  (carregamento ja tem zipCode)');
  } else if (content.includes(anchor)) {
    content = content.replace(anchor, replacement);
    changes.push('carregamento: +zipCode, neighborhood, city, state');
  } else {
    console.warn('  AVISO: anchor do carregamento nao bateu');
  }
}

// ---------------------------------------------
// 4) Import do servico ViaCEP
// ---------------------------------------------
{
  const anchor = `import { getCoordinatesFromAddress } from '../../services/maps';`;
  const replacement = anchor + `${eol}import { getAddressFromCep, formatCep } from '../../services/cep';`;
  if (content.includes("from '../../services/cep'")) {
    console.log('  (import cep ja presente)');
  } else if (content.includes(anchor)) {
    content = content.replace(anchor, replacement);
    changes.push('import do servico cep (ViaCEP)');
  } else {
    console.warn('  AVISO: anchor do import nao bateu');
  }
}

// ---------------------------------------------
// 5) Geocoding: montar fullAddress com bairro + cidade + estado
//    Substitui o bloco que so usava address + number + complement.
// ---------------------------------------------
{
  const anchor = `          let fullAddress = settings.address.trim();${eol}          if (settings.addressNumber && settings.addressNumber.trim()) {${eol}            fullAddress += \`, \${settings.addressNumber.trim()}\`;${eol}          }${eol}          if (settings.addressComplement && settings.addressComplement.trim()) {${eol}            fullAddress += \`, \${settings.addressComplement.trim()}\`;${eol}          }`;

  const replacement = `          let fullAddress = settings.address.trim();${eol}          if (settings.addressNumber && settings.addressNumber.trim()) {${eol}            fullAddress += \`, \${settings.addressNumber.trim()}\`;${eol}          }${eol}          if (settings.neighborhood && settings.neighborhood.trim()) {${eol}            fullAddress += \`, \${settings.neighborhood.trim()}\`;${eol}          }${eol}          if (settings.city && settings.city.trim()) {${eol}            fullAddress += \`, \${settings.city.trim()}\`;${eol}          }${eol}          if (settings.state && settings.state.trim()) {${eol}            fullAddress += \` - \${settings.state.trim()}\`;${eol}          }`;

  if (content.includes('settings.neighborhood && settings.neighborhood.trim()')) {
    console.log('  (geocoding ja monta com cidade/estado)');
  } else if (content.includes(anchor)) {
    content = content.replace(anchor, replacement);
    changes.push('geocoding: fullAddress com bairro + cidade + estado');
  } else {
    console.warn('  AVISO: anchor do geocoding nao bateu (verificar manualmente)');
  }
}

// SALVAR
if (content === original) {
  console.log('\nNenhuma mudanca aplicada.');
  process.exit(1);
}
fs.writeFileSync(FILE, content, 'utf8');
console.log('\n=== MUDANCAS (Patch A) ===');
changes.forEach(c => console.log('  + ' + c));
console.log('\nSalvo. Rode npx tsc --noEmit para validar.');
