// patch-regras-lote-b.js
// Pente fino da area do cliente - Lote B (regras do Firestore)
// - cliente cria agendamento so no proprio nome e sempre "aguardando confirmacao"
// - cliente so pode cancelar (enquanto aberto) e marcar como avaliado; nao mexe em preco, data, profissional
// - avaliacao nasce pendente e com nota de 1 a 5
// Uso: node patch-regras-lote-b.js  (na pasta do projeto) e depois publicar as regras
const fs = require('fs');

const file = 'firestore.rules';
if (!fs.existsSync(file)) {
  console.error('ERRO: firestore.rules nao encontrado (rode na pasta C:\\agendmy\\agendmy-app-v2)');
  process.exit(1);
}
let s = fs.readFileSync(file, 'utf8');
const eol = s.includes('\r\n') ? '\r\n' : '\n';
const L = (...lines) => lines.join(eol);

if (s.includes('cliente: so cancela')) {
  console.log('[firestore.rules] ja aplicado, nada a fazer.');
  process.exit(0);
}

// a avaliacao do app nasce como pendente? (confere o addReview antes de exigir isso nas regras)
let reviewRule = true;
try {
  const r = fs.readFileSync('src/services/reviews.ts', 'utf8');
  const start = r.indexOf('export const addReview');
  if (start >= 0) {
    const rest = r.slice(start + 10);
    const next = rest.indexOf('export const');
    const body = next >= 0 ? rest.slice(0, next) : rest;
    const st = body.match(/status:\s*'(\w+)'/);
    if (st && st[1] !== 'pending') {
      reviewRule = false;
      console.log("AVISO: addReview grava status '" + st[1] + "'. A regra de avaliacao pendente NAO foi aplicada; me mande o reviews.ts.");
    }
  }
} catch (e) { /* segue com a regra */ }

const steps = [
  {
    name: 'agendamentos',
    re: /( *)match \/appointments\/\{appointmentId\} \{[\s\S]*?allow delete: if isAdmin\(\) \|\| isBusinessOwner\(resource\.data\.businessId\);\r?\n\s*\}/,
    to: (m, ind) => L(
      ind + 'match /appointments/{appointmentId} {',
      ind + '  // leitura aberta para logados: o cliente precisa ver os horarios ocupados',
      ind + '  allow read: if signedIn();',
      ind + '  // cliente: so no proprio nome e sempre aguardando a confirmacao do estabelecimento',
      ind + '  allow create: if signedIn() &&',
      ind + '    ((request.resource.data.clientId == request.auth.uid &&',
      ind + "      request.resource.data.status == 'scheduled') ||",
      ind + '     isBusinessOwner(request.resource.data.businessId) ||',
      ind + '     isProfessional(request.resource.data.professionalId));',
      ind + '  allow update: if isAdmin() ||',
      ind + '    isBusinessOwner(resource.data.businessId) ||',
      ind + '    isProfessional(resource.data.professionalId) ||',
      ind + '    // cliente: so cancela (enquanto aberto) e marca como avaliado',
      ind + '    (signedIn() && resource.data.clientId == request.auth.uid &&',
      ind + "     request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status', 'reviewed', 'updatedAt']) &&",
      ind + '     (request.resource.data.status == resource.data.status ||',
      ind + "      (request.resource.data.status == 'cancelled' &&",
      ind + "       resource.data.status in ['scheduled', 'confirmed'])));",
      ind + '  allow delete: if isAdmin() || isBusinessOwner(resource.data.businessId);',
      ind + '}',
    ),
  },
];
if (reviewRule) {
  steps.push({
    name: 'avaliacao pendente e nota de 1 a 5',
    re: /( *)allow create: if signedIn\(\) && request\.resource\.data\.userId == request\.auth\.uid;/,
    to: (m, ind) => L(
      ind + 'allow create: if signedIn() && request.resource.data.userId == request.auth.uid &&',
      ind + "  request.resource.data.get('status', 'pending') == 'pending' &&",
      ind + '  request.resource.data.rating is number &&',
      ind + '  request.resource.data.rating >= 1 && request.resource.data.rating <= 5;',
    ),
  });
}

for (const st of steps) {
  const all = s.match(new RegExp(st.re.source, 'g'));
  if (!all || all.length !== 1) {
    console.error('ERRO [' + st.name + ']: trecho encontrado ' + (all ? all.length : 0) + ' vez(es). Nada foi alterado.');
    process.exit(1);
  }
  s = s.replace(st.re, st.to);
}

fs.copyFileSync(file, file + '.bak-loteb-' + Date.now());
fs.writeFileSync(file, s, 'utf8');
console.log('[firestore.rules] OK: agendamentos' + (reviewRule ? ' e avaliacoes' : ''));
console.log('');
console.log('Concluido. Publique com: & $fb deploy --only firestore:rules');
