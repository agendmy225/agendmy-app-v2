// patch-admin-getallbusinesses.js
// Adiciona getAllBusinessesAdmin() em businesses.ts: retorna TODOS os
// estabelecimentos (ativos E inativos), ordenados por nome em memoria.
// As demais funcoes filtram active==true; o admin precisa ver todos,
// inclusive os desativados, para poder reativa-los.
//
// Uso: node patch-admin-getallbusinesses.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/services/businesses.ts');
let content = fs.readFileSync(FILE, 'utf8');
const original = content;
fs.writeFileSync(FILE + '.bak-adminall-' + Date.now(), original, 'utf8');

const eol = content.includes('\r\n') ? '\r\n' : '\n';

if (content.includes('getAllBusinessesAdmin')) {
  console.log('getAllBusinessesAdmin ja existe. Nada a fazer.');
  process.exit(0);
}

// Inserir a nova funcao logo antes de "export const updateBusiness"
const anchor = `export const updateBusiness = async (id: string, data: Partial<Business>): Promise<Business> => {`;

const newFunc = [
  '// ADMIN: retorna TODOS os estabelecimentos (ativos e inativos),',
  '// ordenados por nome. Nao filtra por active, ao contrario das demais.',
  'export const getAllBusinessesAdmin = async (): Promise<Business[]> => {',
  '  try {',
  "    const businessesCollectionRef = collection(firebaseDb, COLLECTION_NAME);",
  '    const querySnapshot = await getDocs(businessesCollectionRef);',
  '    const businesses = querySnapshot.docs.map(mapDocumentToBusiness);',
  '    businesses.sort((a: Business, b: Business) =>',
  "      (a.name || '').localeCompare(b.name || '')",
  '    );',
  '    return businesses;',
  '  } catch (error) {',
  "    console.warn('[getAllBusinessesAdmin] erro:', error);",
  '    return [];',
  '  }',
  '};',
  '',
  '',
].join(eol);

if (content.includes(anchor)) {
  content = content.replace(anchor, newFunc + anchor);
  fs.writeFileSync(FILE, content, 'utf8');
  console.log('OK: getAllBusinessesAdmin adicionada antes de updateBusiness.');
} else {
  console.error('ERRO: anchor (updateBusiness) nao encontrado.');
  process.exit(1);
}
