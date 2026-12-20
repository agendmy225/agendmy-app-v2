// patch-ajustes-dono-1.js
// Ajustes depois dos testes:
// - configuracoes: diz exatamente onde o endereco foi achado no mapa (ou que nao foi achado)
// - relatorios: o relatorio do mes atual e calculado na hora (antes ficava o valor antigo salvo)
// - cliente: ao abrir a aba Agendamentos, as novidades contam como vistas (o numero some)
// - agendamento manual do dono: avisa se o dia esta bloqueado, e folga ou fora do horario do profissional
// Uso: node patch-ajustes-dono-1.js  (na pasta do projeto)
const fs = require('fs');
const path = require('path');

const P = (...p) => path.join('src', ...p);
const SETTINGS = P('features', 'business', 'BusinessSettingsScreen.tsx');
const REPORTS = P('features', 'reports', 'FinancialReportsScreen.tsx');
const LIST = P('features', 'appointment', 'AppointmentsScreen.tsx');
const MANUAL = P('features', 'appointment', 'ProfessionalAppointmentsScreen.tsx');

for (const f of [SETTINGS, REPORTS, LIST, MANUAL]) {
  if (!fs.existsSync(f)) {
    console.error('ERRO: arquivo nao encontrado: ' + f + '  (rode na pasta C:\\agendmy\\agendmy-app-v2)');
    process.exit(1);
  }
}

const out = {};
const errors = [];
const apply = (file, steps) => {
  let s = out[file] !== undefined ? out[file] : fs.readFileSync(file, 'utf8');
  const eol = s.includes('\r\n') ? '\r\n' : '\n';
  const L = (...lines) => lines.join(eol);
  for (const st of steps) {
    if (st.skipIf && s.includes(st.skipIf)) {
      continue;
    }
    const all = s.match(new RegExp(st.re.source, 'g'));
    const n = all ? all.length : 0;
    if (n !== 1) {
      errors.push('[' + file + '] ' + st.name + ': trecho encontrado ' + n + ' vez(es)');
      continue;
    }
    s = s.replace(st.re, (...m) => st.to(L, eol, ...m));
  }
  out[file] = s;
};

// ---------------------------------------------------------------- configuracoes
apply(SETTINGS, [
  {
    name: 'resultado do mapa',
    skipIf: 'let mapResult',
    re: /(      const dataToSave = \{\r?\n        \.\.\.settings,\r?\n        updatedAt: serverTimestamp\(\),\r?\n      \};)/,
    to: (L, eol, m, a) => a + eol + "      let mapResult = ''; // onde o endereco foi achado no mapa",
  },
  {
    name: 'guardar onde achou',
    skipIf: 'mapResult = coordinates.address',
    re: /(            dataToSave\.location = \{\r?\n              latitude: coordinates\.latitude,\r?\n              longitude: coordinates\.longitude,\r?\n            \};)/,
    to: (L, eol, m, a) => a + eol + "            mapResult = coordinates.address || 'encontrado';",
  },
  {
    name: 'sem aviso duplicado quando nao acha',
    skipIf: "mapResult = 'nao-encontrado'",
    re: /          \} else \{\r?\n            Alert\.alert\(\r?\n              'Aviso',\r?\n              'Não foi possível validar o endereço\. O negócio pode não aparecer corretamente no mapa\.',\r?\n              \[\{ text: 'OK' \}\],\r?\n            \);\r?\n          \}/,
    to: (L) => L(
      '          } else {',
      "            mapResult = 'nao-encontrado';",
      '          }',
    ),
  },
  {
    name: 'mensagem final',
    skipIf: 'O pin continua no lugar anterior',
    re: /Alert\.alert\('Sucesso', \(dataToSave as any\)\.location \? 'Configurações salvas! Seu endereço foi encontrado no mapa\.' : 'Configurações salvas!'\);/,
    to: () => "if (mapResult && mapResult !== 'nao-encontrado') { Alert.alert('Configurações salvas', `Seu endereço foi encontrado no mapa:\\n\\n${mapResult}\\n\\nO mapa dos clientes atualiza em até 1 minuto.`); } else if (mapResult === 'nao-encontrado') { Alert.alert('Configurações salvas', 'Mas o endereço não foi encontrado no mapa. O pin continua no lugar anterior. Confira rua, número, bairro, cidade e UF.'); } else { Alert.alert('Sucesso', 'Configurações salvas!'); }",
  },
]);

// ---------------------------------------------------------------- relatorios
apply(REPORTS, [
  {
    name: 'import do calculo',
    skipIf: 'computeFinancialData',
    re: /(import \{ validateCommissionConfig \} from '\.\.\/\.\.\/services\/businessConfig';)/,
    to: (L, eol, m, a) => L(
      a,
      "import { computeFinancialData } from '../../services/financialReports';",
      "import { Timestamp } from '../../config/firebase';",
    ),
  },
  {
    name: 'mes atual calculado na hora',
    skipIf: "id: 'ao-vivo'",
    re: /      const fetchedReports = await getFinancialReports\(businessId\);\r?\n[\s\S]*?      \} else \{\r?\n        setReports\(fetchedReports\);\r?\n      \}/,
    to: (L) => L(
      '      // mes atual: calculado na hora, sempre com os agendamentos de agora',
      '      const now = new Date();',
      '      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);',
      '      const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);',
      '      const saved = await getFinancialReports(businessId).catch(() => [] as FinancialReport[]);',
      '      try {',
      '        const data = await computeFinancialData(businessId, startOfMonth, endOfMonth);',
      '        const live: FinancialReport = {',
      "          id: 'ao-vivo',",
      '          businessId,',
      "          period: 'monthly',",
      '          startDate: Timestamp.fromDate(startOfMonth),',
      '          endDate: Timestamp.fromDate(endOfMonth),',
      '          totalRevenue: data.totalRevenue,',
      '          totalCommission: data.totalCommission,',
      '          totalAppointments: data.totalAppointments,',
      '          completedAppointments: data.completedAppointments,',
      '          canceledAppointments: data.canceledAppointments,',
      '          noShowAppointments: data.noShowAppointments,',
      '          professionalCommissions: data.professionalCommissions,',
      '          serviceRevenue: data.serviceRevenue,',
      '          createdAt: Timestamp.now(),',
      '        };',
      '        setReports([live, ...saved]);',
      '      } catch {',
      '        setReports(saved);',
      '      }',
    ),
  },
  {
    name: 'atualizar ao voltar para a tela',
    skipIf: 'useFocusEffect(',
    re: /(  useEffect\(\(\) => \{\r?\n    if \(businessId\) \{\r?\n      loadReports\(\);\r?\n    \}\r?\n  \}, \[businessId, loadReports\]\);)/,
    to: (L, eol, m, a) => L(
      '  useFocusEffect(',
      '    React.useCallback(() => {',
      '      if (businessId) {',
      '        loadReports();',
      '      }',
      '    }, [businessId, loadReports]),',
      '  );',
    ),
  },
  {
    name: 'import useFocusEffect',
    skipIf: "import { useFocusEffect } from '@react-navigation/native';",
    re: /(import \{ computeFinancialData \} from '\.\.\/\.\.\/services\/financialReports';)/,
    to: (L, eol, m, a) => L(a, "import { useFocusEffect } from '@react-navigation/native';"),
  },
]);

// ---------------------------------------------------------------- Meus Agendamentos do cliente
apply(LIST, [
  {
    name: 'imports',
    skipIf: 'fsUpdateDoc',
    re: /(import BusinessThumb from '\.\.\/\.\.\/components\/BusinessThumb';)/,
    to: (L, eol, m, a) => L(a, "import { doc as fsDoc, firebaseDb as fsDb, updateDoc as fsUpdateDoc } from '../../config/firebase';"),
  },
  {
    name: 'novidades vistas ao abrir a aba',
    skipIf: 'novidades vistas ao abrir a aba',
    re: /(\r?\n)(  useFocusEffect\()/,
    to: (L, eol, m, nl, a) => nl + L(
      '  // novidades vistas ao abrir a aba: a faixa "Novo" aparece nesta visita e o numero da aba some',
      '  useEffect(() => {',
      '    const uid = firebaseAuth.currentUser?.uid;',
      '    if (!uid || isOwner) {',
      '      return;',
      '    }',
      '    const ids = appointments',
      '      .filter((a: any) => a.clientUnread === true && a.clientId === uid)',
      '      .map((a: any) => a.id as string);',
      '    if (!ids.length) {',
      '      return;',
      '    }',
      '    const t = setTimeout(() => {',
      "      ids.forEach((id) => fsUpdateDoc(fsDoc(fsDb, 'appointments', id), { clientUnread: false }).catch(() => undefined));",
      '    }, 2500);',
      '    return () => clearTimeout(t);',
      '    // eslint-disable-next-line react-hooks/exhaustive-deps',
      '  }, [appointments]);',
      '',
      a,
    ),
  },
]);

// ---------------------------------------------------------------- agendamento manual do dono
apply(MANUAL, [
  {
    name: 'imports',
    skipIf: 'resolveDayWindow',
    re: /(import \{ toLocalDateString, parseLocalDate \} from '\.\.\/\.\.\/utils\/localDate';)/,
    to: (L, eol, m, a) => L(
      a,
      "import { getProfessionalData, resolveDayWindow } from '../../services/professionalSchedule';",
      "import { doc as fsDoc, getDoc as fsGetDoc } from '../../config/firebase';",
    ),
  },
  {
    name: 'conferir folga, bloqueio e horario',
    skipIf: 'fora do horário',
    re: /(            if \(clashes\.length > 0\) \{)/,
    to: (L, eol, m, a) => L(
      '            // dia bloqueado, folga ou fora do horario do profissional',
      '            try {',
      '                const profData = await getProfessionalData(selectedProfessional.id);',
      "                const bizSnap = businessId ? await fsGetDoc(fsDoc(firebaseDb, 'businesses', businessId)) : null;",
      '                const bizWH = bizSnap && bizSnap.exists() ? (bizSnap.data() || {}).workingHours : undefined;',
      '                for (const s of sessions) {',
      '                    const day = toLocalDateString(s.date);',
      '                    const w = resolveDayWindow(profData, bizWH, day);',
      "                    const label = s.date.toLocaleDateString('pt-BR');",
      '                    if (!w) {',
      '                        clashes.push(`${label}: dia bloqueado ou de folga`);',
      '                    } else {',
      '                        const st = toMin(hhmm(s.time));',
      '                        if (st < toMin(w.start) || st + duration > toMin(w.end)) {',
      '                            clashes.push(`${label} às ${hhmm(s.time)}: fora do horário (${w.start} às ${w.end})`);',
      '                        }',
      '                    }',
      '                }',
      '            } catch {',
      '                // sem a agenda do profissional, segue so com o conflito de horario',
      '            }',
      a,
    ),
  },
  {
    name: 'titulo do aviso',
    skipIf: "'Atenção ao horário'",
    re: /                    'Horário ocupado',\r?\n                    `\$\{selectedProfessional\.name\} já tem atendimento em:/,
    to: (L) => L(
      "                    'Atenção ao horário',",
      '                    `Para ${selectedProfessional.name}:',
    ),
  },
]);

if (errors.length) {
  console.error('Nada foi alterado. Trechos nao encontrados:');
  errors.forEach((e) => console.error('  - ' + e));
  process.exit(1);
}
const changed = Object.keys(out).filter((f) => fs.readFileSync(f, 'utf8') !== out[f]);
if (!changed.length) {
  console.log('Ajustes ja aplicados, nada a fazer.');
  process.exit(0);
}
const stamp = Date.now();
for (const f of changed) {
  fs.copyFileSync(f, f + '.bak-ajustes1-' + stamp);
  fs.writeFileSync(f, out[f], 'utf8');
  console.log('[' + f + '] OK');
}
console.log('');
console.log('Concluido sem erros. Rode npx tsc --noEmit para validar.');
