// fix-ordenacao-agendamentos.js
// Corrige o erro do tsc no src/services/appointments.ts (parametros x e y sem tipo na ordenacao).
// Uso: node fix-ordenacao-agendamentos.js  (na pasta do projeto)
const fs = require('fs');
const path = require('path');

const file = path.join('src', 'services', 'appointments.ts');
if (!fs.existsSync(file)) {
  console.error('ERRO: ' + file + ' nao encontrado (rode na pasta C:\\agendmy\\agendmy-app-v2)');
  process.exit(1);
}
let s = fs.readFileSync(file, 'utf8');
if (s.includes('list.sort((x: Appointment, y: Appointment) =>')) {
  console.log('Ja corrigido, nada a fazer.');
  process.exit(0);
}
const re = /return list\.sort\(\(x, y\) =>/;
const n = (s.match(new RegExp(re.source, 'g')) || []).length;
if (n !== 1) {
  console.error('ERRO: trecho encontrado ' + n + ' vez(es). Nada foi alterado.');
  process.exit(1);
}
s = s.replace(re, 'return list.sort((x: Appointment, y: Appointment) =>');
fs.copyFileSync(file, file + '.bak-ordenacao-' + Date.now());
fs.writeFileSync(file, s, 'utf8');
console.log('[' + file + '] OK');
