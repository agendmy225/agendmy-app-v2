// patch-appointments-refocus.js
// Aba Agendamentos do cliente: recarrega a lista sempre que a tela ganha foco.
// Antes so carregava ao abrir o app, entao depois de avaliar o botao
// "Avaliar Servico" continuava aparecendo ate fechar e abrir de novo.
//
// Uso: node patch-appointments-refocus.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/features/appointment/AppointmentsScreen.tsx');
const original = fs.readFileSync(FILE, 'utf8');
const eol = original.includes('\r\n') ? '\r\n' : '\n';
const L = original.split(/\r?\n/);

if (L.some((l) => l.includes('useFocusEffect('))) {
  console.log('(ja estava ok)');
  process.exit(0);
}

const iImp = L.findIndex((l) => l.trim().startsWith("import { useNavigation } from '@react-navigation/native';"));
const iEff = L.findIndex((l, i) =>
  l.trim() === 'useEffect(() => {' &&
  (L[i + 1] || '').trim() === 'loadAppointments();' &&
  (L[i + 2] || '').trim() === '}, []);');
if (iImp === -1 || iEff === -1) {
  console.error('ERRO: trechos nao encontrados. Nada alterado.');
  process.exit(1);
}

const ind = L[iEff].match(/^(\s*)/)[1];
L.splice(iEff, 3,
  ind + '// Recarrega sempre que a tela ganha foco (ex: depois de avaliar)',
  ind + 'useFocusEffect(',
  ind + '  React.useCallback(() => {',
  ind + '    loadAppointments();',
  ind + '    // eslint-disable-next-line react-hooks/exhaustive-deps',
  ind + '  }, []),',
  ind + ');');
L[iImp] = "import { useFocusEffect, useNavigation } from '@react-navigation/native';";

fs.writeFileSync(FILE + '.bak-refocus-' + Date.now(), original, 'utf8');
fs.writeFileSync(FILE, L.join(eol), 'utf8');
console.log('OK: Agendamentos recarrega ao voltar para a tela.');
