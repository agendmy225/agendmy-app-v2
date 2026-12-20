// patch-encaixe-dia.js
// Encaixe abre com o dia escolhido no calendario (prop initialDate no ManualBookingModal).
const fs = require('fs');
const path = require('path');

const file = path.join('src', 'features', 'professionalArea', 'AgendaModals.tsx');
if (!fs.existsSync(file)) {
  console.error('ERRO: arquivo nao encontrado: ' + file);
  process.exit(1);
}
let s = fs.readFileSync(file, 'utf8');
const eol = s.includes('\r\n') ? '\r\n' : '\n';

if (s.includes('initialDate')) {
  console.log('[' + file + '] ja aplicado, nada a fazer.');
  process.exit(0);
}

const steps = [
  {
    name: 'prop initialDate',
    re: /(  userId: string;\r?\n)(\}> = \(p\) => \{)/,
    to: (m, a, b) => a + '  initialDate?: string;' + eol + b,
  },
  {
    name: 'data inicial ao abrir',
    re: /(setClientPhone\(''\);\r?\n\s*)setDate\(null\);/,
    to: (m, a) => a + 'setDate(p.initialDate || null);',
  },
  {
    name: 'import useRef',
    re: /import React, \{ useEffect, useState \} from 'react';/,
    to: () => "import React, { useEffect, useRef, useState } from 'react';",
  },
  {
    name: 'lista de dias inclui a data escolhida',
    re: /  const days = nextDays\(30\);\r?\n/,
    to: () =>
      '  const baseDays = nextDays(30);' + eol +
      '  const days = date && !baseDays.includes(date) && date > baseDays[0] ? [...baseDays, date] : baseDays;' + eol +
      '  const dayScrollRef = useRef<ScrollView>(null);' + eol +
      eol +
      '  // ao abrir com uma data ja escolhida, rola a lista ate ela' + eol +
      '  useEffect(() => {' + eol +
      '    const idx = date ? days.indexOf(date) : -1;' + eol +
      '    if (idx > 2) {' + eol +
      '      const t = setTimeout(() => dayScrollRef.current?.scrollTo({ x: (idx - 2) * 60, animated: false }), 80);' + eol +
      '      return () => clearTimeout(t);' + eol +
      '    }' + eol +
      '    return undefined;' + eol +
      '    // eslint-disable-next-line react-hooks/exhaustive-deps' + eol +
      '  }, []);' + eol,
  },
  {
    name: 'ref na lista de dias',
    re: /<ScrollView horizontal showsHorizontalScrollIndicator=\{false\} style=\{styles\.dayScroll\}>/,
    to: () => '<ScrollView ref={dayScrollRef} horizontal showsHorizontalScrollIndicator={false} style={styles.dayScroll}>',
  },
  {
    name: 'dependencia do efeito',
    re: /\}, \[p\.visible, p\.businessId\]\);/,
    to: () => '}, [p.visible, p.businessId, p.initialDate]);',
  },
];

for (const st of steps) {
  const matches = s.match(new RegExp(st.re.source, 'g'));
  if (!matches || matches.length !== 1) {
    console.error('ERRO [' + st.name + ']: trecho encontrado ' + (matches ? matches.length : 0) + ' vez(es). Nada foi alterado.');
    process.exit(1);
  }
  s = s.replace(st.re, st.to);
}

fs.copyFileSync(file, file + '.bak-encaixedia-' + Date.now());
fs.writeFileSync(file, s, 'utf8');
console.log('[' + file + '] OK: encaixe abre com o dia escolhido');
console.log('');
console.log('Concluido sem erros. Rode npx tsc --noEmit para validar.');
