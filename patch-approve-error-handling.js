// patch-approve-error-handling.js
// Resolve o sintoma "dono aprova -> da erro mas a aprovacao salva":
//
// approveReview chama updateBusinessRating e updateProfessionalRating.
// Uma delas (provavelmente updateProfessionalRating) re-lanca um erro
// (collectionGroup precisa de indice, ou regra de seguranca do
// Firestore bloqueia escrita em professionals/{id}).
// O try/catch externo da approveReview propaga -> Alert "Erro".
//
// Fix:
//   1) Envolver as 2 chamadas em try/catch interno em approveReview
//   2) Envolver as 2 chamadas em try/catch interno em rejectReview
//   3) Melhorar logging do updateProfessionalRating para capturar o
//      erro real no proximo logcat (codigo + mensagem).
//
// Como resultado:
//   - Dono nao ve mais o "Erro"
//   - Aprovacao salva normal
//   - Rating do BUSINESS atualiza (se essa funcionar)
//   - Rating do PROFISSIONAL pode ainda nao acumular (depende do erro
//     real, que vai sair claro no console.warn agora)
//
// Uso: node patch-approve-error-handling.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/services/reviews.ts');
let content = fs.readFileSync(FILE, 'utf8');
const original = content;

fs.writeFileSync(FILE + '.bak-approve-' + Date.now(), original, 'utf8');

const eol = content.includes('\r\n') ? '\r\n' : '\n';
const eolCR = eol === '\r\n' ? '\r' : '';

const lines = content.split('\n');

function findLine(predicate, fromIdx) {
  for (let i = (fromIdx || 0); i < lines.length; i++) {
    const t = lines[i].replace(/\r$/, '').trim();
    if (predicate(t)) return i;
  }
  return -1;
}

let changes = [];

// ============================================================
// 1) APPROVEREVIEW: envolver chamadas com try/catch interno
// ============================================================
const approveStart = findLine(t => t === 'export const approveReview = async (', 0);
if (approveStart === -1) {
  console.error('ERRO: approveReview nao encontrada');
  process.exit(1);
}

const approveBizCall = findLine(t => t === 'await updateBusinessRating(reviewData.businessId);', approveStart);
const approveProfCall = findLine(t => t === 'await updateProfessionalRating(reviewData.professionalId);', approveStart);

console.log('approveReview inicio:', approveStart + 1);
console.log('  await updateBusinessRating na linha:', approveBizCall + 1);
console.log('  await updateProfessionalRating na linha:', approveProfCall + 1);

if (approveBizCall !== -1 && !lines[approveBizCall].includes('TRY_WRAPPED')) {
  // Substituir a linha por try/catch
  const indent = lines[approveBizCall].match(/^(\s*)/)[0];
  const newLines = [
    indent + '// TRY_WRAPPED' + eolCR,
    indent + 'try {' + eolCR,
    indent + '  await updateBusinessRating(reviewData.businessId);' + eolCR,
    indent + '} catch (innerErr) {' + eolCR,
    indent + '  console.warn(\'[approveReview] updateBusinessRating falhou:\', innerErr);' + eolCR,
    indent + '}' + eolCR,
  ];
  // Remove a linha atual e a linha de comentario acima (se for comentario)
  let removeFrom = approveBizCall;
  // Verifica se linha anterior eh um comentario "// Atualizar"
  if (approveBizCall > 0 && lines[approveBizCall - 1].includes('// Atualizar')) {
    removeFrom = approveBizCall - 1;
  }
  lines.splice(removeFrom, approveBizCall - removeFrom + 1, ...newLines);
  changes.push('+ try/catch interno em updateBusinessRating dentro de approveReview');
}

// Re-encontrar depois da insercao
const approveProfCall2 = findLine(t => t === 'await updateProfessionalRating(reviewData.professionalId);', approveStart);
if (approveProfCall2 !== -1 && !lines[approveProfCall2].includes('TRY_WRAPPED')) {
  const indent = lines[approveProfCall2].match(/^(\s*)/)[0];
  const newLines = [
    indent + '// TRY_WRAPPED' + eolCR,
    indent + 'try {' + eolCR,
    indent + '  await updateProfessionalRating(reviewData.professionalId);' + eolCR,
    indent + '} catch (innerErr) {' + eolCR,
    indent + '  console.warn(\'[approveReview] updateProfessionalRating falhou:\', innerErr);' + eolCR,
    indent + '}' + eolCR,
  ];
  let removeFrom = approveProfCall2;
  if (approveProfCall2 > 0 && lines[approveProfCall2 - 1].includes('// Atualizar')) {
    removeFrom = approveProfCall2 - 1;
  }
  lines.splice(removeFrom, approveProfCall2 - removeFrom + 1, ...newLines);
  changes.push('+ try/catch interno em updateProfessionalRating dentro de approveReview');
}

// ============================================================
// 2) REJECTREVIEW: mesmo tratamento
// ============================================================
const rejectStart = findLine(t => t === 'export const rejectReview = async (', 0);
if (rejectStart !== -1) {
  const rejectBizCall = findLine(t => t === 'await updateBusinessRating(reviewData.businessId);', rejectStart);
  if (rejectBizCall !== -1 && !lines[rejectBizCall].includes('TRY_WRAPPED')) {
    const indent = lines[rejectBizCall].match(/^(\s*)/)[0];
    const newLines = [
      indent + '// TRY_WRAPPED' + eolCR,
      indent + 'try {' + eolCR,
      indent + '  await updateBusinessRating(reviewData.businessId);' + eolCR,
      indent + '} catch (innerErr) {' + eolCR,
      indent + '  console.warn(\'[rejectReview] updateBusinessRating falhou:\', innerErr);' + eolCR,
      indent + '}' + eolCR,
    ];
    lines.splice(rejectBizCall, 1, ...newLines);
    changes.push('+ try/catch interno em updateBusinessRating dentro de rejectReview');
  }

  const rejectProfCall2 = findLine(t => t === 'await updateProfessionalRating(reviewData.professionalId);', rejectStart);
  if (rejectProfCall2 !== -1 && !lines[rejectProfCall2].includes('TRY_WRAPPED')) {
    const indent = lines[rejectProfCall2].match(/^(\s*)/)[0];
    const newLines = [
      indent + '// TRY_WRAPPED' + eolCR,
      indent + 'try {' + eolCR,
      indent + '  await updateProfessionalRating(reviewData.professionalId);' + eolCR,
      indent + '} catch (innerErr) {' + eolCR,
      indent + '  console.warn(\'[rejectReview] updateProfessionalRating falhou:\', innerErr);' + eolCR,
      indent + '}' + eolCR,
    ];
    lines.splice(rejectProfCall2, 1, ...newLines);
    changes.push('+ try/catch interno em updateProfessionalRating dentro de rejectReview');
  }
}

// ============================================================
// 3) updateProfessionalRating: melhorar logging
// ============================================================
const updateProfStart = findLine(t => t === 'export const updateProfessionalRating = async (', 0);
if (updateProfStart !== -1) {
  // Procurar a linha "console.error('Erro ao atualizar rating do profissional:', error);"
  const errorLogIdx = findLine(
    t => t.includes("console.error('Erro ao atualizar rating do profissional:'"),
    updateProfStart,
  );
  if (errorLogIdx !== -1 && !lines[errorLogIdx + 1]?.includes('DETAILED_LOG_ADDED')) {
    const indent = lines[errorLogIdx].match(/^(\s*)/)[0];
    const detailedLines = [
      lines[errorLogIdx],
      indent + '// DETAILED_LOG_ADDED' + eolCR,
      indent + 'console.warn(\'[updateProfessionalRating] code:\', (error as any)?.code, \'message:\', (error as any)?.message);' + eolCR,
    ];
    lines.splice(errorLogIdx, 1, ...detailedLines);
    changes.push('+ console.warn detalhado em updateProfessionalRating (code/message)');
  }
}

// ============================================================
// SALVAR
// ============================================================
const newContent = lines.join('\n');
if (newContent === original) {
  console.log('Nenhuma mudanca aplicada.');
  process.exit(1);
}
fs.writeFileSync(FILE, newContent, 'utf8');

console.log('\n=== MUDANCAS ===');
changes.forEach(c => console.log('  ' + c));
console.log('\nArquivo salvo em UTF-8.');
