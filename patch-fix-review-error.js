// patch-fix-review-error.js
// Remove as chamadas updateBusinessRating e updateProfessionalRating do addReview.
//
// Justificativas:
//   1) updateProfessionalRating re-lanca erro de permission denied
//      (cliente nao pode escrever em professionals/{id}) -> "Erro ao enviar".
//   2) Ambas as funcoes filtram reviews com status='approved' antes de
//      calcular a media. A review acabou de ser criada como 'pending',
//      entao count=0 -> rating=0. Nao adianta chamar aqui.
//   3) approveReview (executado pelo dono que TEM permissao) ja chama as
//      duas funcoes. O fluxo correto eh: cliente cria review pending ->
//      dono aprova -> rating recalcula.
//
// Uso: node patch-fix-review-error.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/services/reviews.ts');

let content = fs.readFileSync(FILE, 'utf8');
const original = content;

// Backup
fs.writeFileSync(FILE + '.bak-fixerr-' + Date.now(), content, 'utf8');

const eol = content.includes('\r\n') ? '\r\n' : '\n';

// Bloco antigo (com varias variacoes de espaco pra ser robusto):
// As linhas exatas vistas:
//   await updateBusinessRating(review.businessId);
//   if (review.professionalId) {
//     await updateProfessionalRating(review.professionalId);
//   }

const lines = content.split('\n');

// Identifica indices das linhas a remover
let updateBizLine = -1;
let ifStartLine = -1;
let updateProfLine = -1;
let ifEndLine = -1;

for (let i = 0; i < lines.length; i++) {
  const t = lines[i].replace(/\r$/, '').trim();
  if (updateBizLine === -1 && t === 'await updateBusinessRating(review.businessId);') {
    updateBizLine = i;
  }
  if (updateBizLine !== -1 && ifStartLine === -1 && t === 'if (review.professionalId) {') {
    ifStartLine = i;
  }
  if (ifStartLine !== -1 && updateProfLine === -1 && t === 'await updateProfessionalRating(review.professionalId);') {
    updateProfLine = i;
  }
  if (updateProfLine !== -1 && ifEndLine === -1 && t === '}') {
    ifEndLine = i;
    break;
  }
}

console.log('Linhas encontradas:');
console.log('  updateBusinessRating:', updateBizLine + 1);
console.log('  if (review.professionalId) {:', ifStartLine + 1);
console.log('  updateProfessionalRating:', updateProfLine + 1);
console.log('  } de fechamento:', ifEndLine + 1);

if (updateBizLine === -1 || ifStartLine === -1 || updateProfLine === -1 || ifEndLine === -1) {
  console.error('ERRO: nao foi possivel identificar todas as linhas a remover');
  process.exit(1);
}

// Tudo bem proximo? (deve estar entre updateBizLine e ifEndLine, com no max 6 linhas)
if (ifEndLine - updateBizLine > 8) {
  console.error('ERRO: linhas muito distantes umas das outras, abortar por seguranca');
  process.exit(1);
}

// Marcar essas linhas para serem substituidas por um comentario
const newLines = [...lines];
// Manter comentarios anteriores se forem comentarios de "// Atualizar media..."
// Procurar linha anterior que comeca com "// Atualizar"
let firstCommentLine = updateBizLine;
for (let i = updateBizLine - 1; i >= updateBizLine - 2; i--) {
  if (i < 0) break;
  if (lines[i].replace(/\r$/, '').trim().startsWith('// Atualizar')) {
    firstCommentLine = i;
  } else {
    break;
  }
}
// Tambem incluir comentario antes do "if (review.professionalId)"
// (linha entre updateBizLine e ifStartLine)
// Para simplificar, vou apenas remover do firstCommentLine ate ifEndLine

const removeFrom = firstCommentLine;
const removeTo = ifEndLine;
const eolCR = eol === '\r\n' ? '\r' : '';
const indent = '    '; // 4 espacos (indentacao interna do try)

const replacement = [
  indent + '// Rating do business e do profissional sao recalculados apenas ao' + eolCR,
  indent + '// aprovar a review (em approveReview). Cliente nao tem permissao' + eolCR,
  indent + '// de escrita em professionals/{id} e a review ainda esta pending.' + eolCR,
];

newLines.splice(removeFrom, removeTo - removeFrom + 1, ...replacement);

const newContent = newLines.join('\n');
fs.writeFileSync(FILE, newContent, 'utf8');

console.log('\nOK: chamadas removidas e substituidas por comentario explicativo.');
console.log('Linhas removidas:', removeTo - removeFrom + 1);
console.log('Linhas inseridas:', replacement.length);
