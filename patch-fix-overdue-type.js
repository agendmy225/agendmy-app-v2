// patch-fix-overdue-type.js
// Corrige o tipo dos dados de atualizacao na tela de Inadimplentes
// (Record<string, unknown> -> Record<string, any>), exigido pelo updateDoc.
//
// Uso: node patch-fix-overdue-type.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/features/admin/AdminOverdueScreen.tsx');
const original = fs.readFileSync(FILE, 'utf8');
const from = 'message: string, data: Record<string, unknown>) => {';
const to = 'message: string, data: Record<string, any>) => {';

if (original.includes(to)) {
  console.log('(ja estava ok)');
} else if (!original.includes(from)) {
  console.error('ERRO: trecho nao encontrado. Nada alterado.');
  process.exit(1);
} else {
  fs.writeFileSync(FILE, original.replace(from, to), 'utf8');
  console.log('OK: tipo corrigido na tela de Inadimplentes.');
}
