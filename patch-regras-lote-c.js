// patch-regras-lote-c.js
// Pente fino - Lote C (regras): privacidade dos agendamentos.
// Cada um le so os proprios agendamentos: cliente os dele, dono os do negocio,
// profissional os da agenda dele. Os horarios livres vem da funcao horariosLivres.
// SO APLICAR depois de publicar as funcoes e instalar no tablet o app com o patch-cliente-lote-c.js.
// Uso: node patch-regras-lote-c.js  (na pasta do projeto) e depois publicar as regras
const fs = require('fs');

const file = 'firestore.rules';
if (!fs.existsSync(file)) {
  console.error('ERRO: firestore.rules nao encontrado (rode na pasta C:\\agendmy\\agendmy-app-v2)');
  process.exit(1);
}
let s = fs.readFileSync(file, 'utf8');
const eol = s.includes('\r\n') ? '\r\n' : '\n';
const L = (...lines) => lines.join(eol);

if (s.includes('cada um le so os proprios agendamentos')) {
  console.log('[firestore.rules] ja aplicado, nada a fazer.');
  process.exit(0);
}
if (!s.includes('cliente: so cancela')) {
  console.error('ERRO: aplique antes o patch-regras-lote-b.js.');
  process.exit(1);
}

const steps = [
  {
    name: 'leitura dos agendamentos',
    re: /( *)\/\/ leitura aberta para logados: o cliente precisa ver os horarios ocupados\r?\n *allow read: if signedIn\(\);/,
    to: (m, ind) => L(
      ind + '// cada um le so os proprios agendamentos; os horarios livres vem da funcao horariosLivres',
      ind + 'allow read: if isAdmin() ||',
      ind + '  (signedIn() && resource.data.clientId == request.auth.uid) ||',
      ind + '  isBusinessOwner(resource.data.businessId) ||',
      ind + '  isProfessional(resource.data.professionalId);',
    ),
  },
  {
    name: 'travas de horario so pelo servidor',
    re: /( *)(\/\/ ---------- convites de profissionais ----------)/,
    to: (m, ind, a) => L(
      ind + '// ---------- travas de horario (so a funcao criarAgendamento usa) ----------',
      ind + 'match /slotLocks/{lockId} {',
      ind + '  allow read, write: if false;',
      ind + '}',
      '',
      ind + a,
    ),
  },
];

for (const st of steps) {
  const all = s.match(new RegExp(st.re.source, 'g'));
  if (!all || all.length !== 1) {
    console.error('ERRO [' + st.name + ']: trecho encontrado ' + (all ? all.length : 0) + ' vez(es). Nada foi alterado.');
    process.exit(1);
  }
  s = s.replace(st.re, st.to);
}

const bak = file + '.bak-lotec-' + Date.now();
fs.copyFileSync(file, bak);
fs.writeFileSync(file, s, 'utf8');
console.log('[firestore.rules] OK: agendamentos privados e travas de horario');
console.log('Backup para desfazer: ' + bak);
console.log('');
console.log('Concluido. Publique com: & $fb deploy --only firestore:rules');
