// patch-announcement-long-text.js
// Painel Admin > Comunicados: mensagem passa de 200 para 2000 caracteres
// e a caixa de texto fica maior.
//
// Uso: node patch-announcement-long-text.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/features/admin/AdminNotificationsScreen.tsx');
const original = fs.readFileSync(FILE, 'utf8');
let content = original;
let errors = 0;

const pairs = [
  { label: 'limite 2000 caracteres', from: 'const BODY_MAX = 200;', to: 'const BODY_MAX = 2000;' },
  { label: 'caixa de texto maior', from: 'textArea: { minHeight: 90 },', to: 'textArea: { minHeight: 160, maxHeight: 360 },' },
];

const done = [];
for (const p of pairs) {
  if (content.includes(p.to)) { continue; }
  if (!content.includes(p.from)) {
    console.error('ERRO: trecho nao encontrado (' + p.label + ') -- nada alterado');
    errors++;
    break;
  }
  content = content.replace(p.from, p.to);
  done.push(p.label);
}

if (errors === 0) {
  if (done.length === 0) {
    console.log('(ja estava ok)');
  } else {
    fs.writeFileSync(FILE + '.bak-longtext-' + Date.now(), original, 'utf8');
    fs.writeFileSync(FILE, content, 'utf8');
    console.log('OK: ' + done.join('; '));
  }
  console.log('\nConcluido sem erros. Rode npx tsc --noEmit para validar.');
}
