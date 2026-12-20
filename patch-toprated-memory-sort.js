// patch-toprated-memory-sort.js
// Reescreve getTopRatedBusinesses para ordenar em memoria, evitando o
// indice composto (active + rating + reviewCount) que provavelmente nao
// existe no Firestore, fazendo a query falhar e o card "Mais bem
// avaliados" ficar vazio.
//
// Nova estrategia: busca ativos (where simples, indice automatico) e
// ordena por rating (desc) e reviewCount (desc) em memoria.
//
// Uso: node patch-toprated-memory-sort.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/services/businesses.ts');
let content = fs.readFileSync(FILE, 'utf8');
const original = content;
fs.writeFileSync(FILE + '.bak-toprated-' + Date.now(), original, 'utf8');

const eol = content.includes('\r\n') ? '\r\n' : '\n';
const cr = eol === '\r\n' ? '\r' : '';

const lines = content.split('\n');

// Localizar inicio da funcao
let startIdx = -1;
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('export const getTopRatedBusinesses = async')) {
    startIdx = i;
    break;
  }
}
if (startIdx === -1) {
  console.error('ERRO: getTopRatedBusinesses nao encontrada');
  process.exit(1);
}

// Verificar se ja foi reescrita
if (content.includes('// ordena por rating em memoria')) {
  console.log('Ja reescrita. Nada a fazer.');
  process.exit(0);
}

// Localizar o fim (primeiro }; standalone apos o inicio)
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

console.log('getTopRatedBusinesses: linhas', startIdx + 1, 'a', endIdx + 1);

const newFunc = [
  'export const getTopRatedBusinesses = async (limitNum: number = 10): Promise<Business[]> => {',
  '  try {',
  "    const businessesCollectionRef = collection(firebaseDb, 'businesses');",
  '    // Evita indice composto (active + rating + reviewCount): busca ativos',
  '    // e ordena por rating em memoria.',
  '    const q = query(',
  '      businessesCollectionRef,',
  "      where('active', '==', true),",
  '      limit(50),',
  '    );',
  '    const querySnapshot = await getDocs(q);',
  '    const businesses = querySnapshot.docs.map(mapDocumentToBusiness);',
  '    businesses.sort((a, b) =>',
  '      ((b.rating || 0) - (a.rating || 0)) ||',
  '      ((b.reviewCount || 0) - (a.reviewCount || 0))',
  '    );',
  '    return businesses.slice(0, limitNum);',
  '  } catch (error) {',
  '    throw error;',
  '  }',
  '};',
].map(l => l + cr);

lines.splice(startIdx, endIdx - startIdx + 1, ...newFunc);

const newContent = lines.join('\n');
if (newContent === original) {
  console.log('Nenhuma mudanca.');
  process.exit(1);
}
fs.writeFileSync(FILE, newContent, 'utf8');
console.log('OK: getTopRatedBusinesses reescrita para ordenar em memoria.');
