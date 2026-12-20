// patch-rewrite-prof-rating.js
// Reescreve updateProfessionalRating para NAO usar collectionGroup.
//
// Problema: collectionGroup('reviews') + where(professionalId) + where(status)
// exige indice composto no Firestore. Sem ele, a query lanca failed-precondition
// e o rating do profissional nunca atualiza.
//
// Solucao: descobrir o businessId do profissional e consultar as reviews
// approved daquele business com 1 filtro (status) - mesma estrategia que ja
// funciona no updateBusinessRating - filtrando o profissional em memoria.
// Tambem troca o `throw error` por `return 0` (nao deve quebrar a aprovacao).
//
// Uso: node patch-rewrite-prof-rating.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/services/reviews.ts');
let content = fs.readFileSync(FILE, 'utf8');
const original = content;

fs.writeFileSync(FILE + '.bak-profrating-' + Date.now(), original, 'utf8');

const eol = content.includes('\r\n') ? '\r\n' : '\n';
const eolCR = eol === '\r\n' ? '\r' : '';

const lines = content.split('\n');

// Localizar inicio: linha "export const updateProfessionalRating = async ("
let startIdx = -1;
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('export const updateProfessionalRating = async (')) {
    startIdx = i;
    break;
  }
}
if (startIdx === -1) {
  console.error('ERRO: updateProfessionalRating nao encontrada');
  process.exit(1);
}

// Incluir o comentario imediatamente acima, se existir
let commentIdx = startIdx;
if (startIdx > 0 && lines[startIdx - 1].includes('// Atualizar média de avaliações do profissional')) {
  commentIdx = startIdx - 1;
}

// Localizar fim: primeiro "};" standalone depois da linha que contem
// "[updateProfessionalRating] code:" (catch final)
let catchLogIdx = -1;
for (let i = startIdx; i < lines.length; i++) {
  if (lines[i].includes('[updateProfessionalRating] code:')) {
    catchLogIdx = i;
    break;
  }
}
if (catchLogIdx === -1) {
  console.error('ERRO: nao achei o catch da funcao (linha com [updateProfessionalRating] code:)');
  process.exit(1);
}

let endIdx = -1;
for (let i = catchLogIdx; i < lines.length; i++) {
  if (lines[i].replace(/\r$/, '').trim() === '};') {
    endIdx = i;
    break;
  }
}
if (endIdx === -1) {
  console.error('ERRO: nao achei o }; final da funcao');
  process.exit(1);
}

console.log('Funcao localizada: linhas', commentIdx + 1, 'a', endIdx + 1);

const newFunc = [
  '// Atualizar média de avaliações do profissional',
  '// Reescrito para NAO usar collectionGroup (evita indice composto no Firestore).',
  '// Descobre o businessId do profissional e consulta as reviews approved daquele',
  '// business com 1 filtro (status), filtrando o profissional em memoria.',
  'export const updateProfessionalRating = async (',
  '  professionalId: string,',
  '): Promise<number> => {',
  '  try {',
  '    // Descobrir o businessId do profissional',
  '    const professionalRef = doc(firebaseDb, \'professionals\', professionalId);',
  '    const professionalSnap = await getDoc(professionalRef);',
  '    if (!professionalSnap.exists()) {',
  '      console.warn(\'[updateProfessionalRating] profissional nao encontrado:\', professionalId);',
  '      return 0;',
  '    }',
  '    const businessId = (professionalSnap.data() as any)?.businessId;',
  '    if (!businessId) {',
  '      console.warn(\'[updateProfessionalRating] profissional sem businessId:\', professionalId);',
  '      return 0;',
  '    }',
  '    // Buscar reviews aprovadas do business (1 filtro: status). Sem collectionGroup.',
  '    const reviewsRef = collection(firebaseDb, \'businesses\', businessId, \'reviews\');',
  '    const q = query(reviewsRef, where(\'status\', \'==\', \'approved\'));',
  '    const reviewsSnapshot = await getDocs(q);',
  '    let totalRating = 0;',
  '    let count = 0;',
  '    reviewsSnapshot.forEach((docSnapshot: FirebaseFirestoreTypes.QueryDocumentSnapshot) => {',
  '      const review = docSnapshot.data() as Review;',
  '      // Apenas reviews deste profissional com nota especifica valida',
  '      if (',
  '        review.professionalId === professionalId &&',
  '        review.professionalRating &&',
  '        review.professionalRating > 0',
  '      ) {',
  '        totalRating += review.professionalRating;',
  '        count++;',
  '      }',
  '    });',
  '    const averageRating = count > 0 ? totalRating / count : 0;',
  '    await updateDoc(professionalRef, {',
  '      rating: averageRating,',
  '      reviewsCount: count,',
  '    });',
  '    return averageRating;',
  '  } catch (error) {',
  '    console.warn(\'[updateProfessionalRating] erro:\', (error as any)?.code, (error as any)?.message);',
  '    return 0; // nao re-lanca: nao deve quebrar a aprovacao',
  '  }',
  '};',
].map(l => l + eolCR);

lines.splice(commentIdx, endIdx - commentIdx + 1, ...newFunc);

const newContent = lines.join('\n');
if (newContent === original) {
  console.log('Nenhuma mudanca.');
  process.exit(1);
}

fs.writeFileSync(FILE, newContent, 'utf8');
console.log('OK: updateProfessionalRating reescrita sem collectionGroup.');
