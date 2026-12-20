// patch-cliente-lote-c.js
// Pente fino da area do cliente - Lote C (app)
// - horarios livres calculados pela funcao horariosLivres (servidor)
// - agendamento do cliente gravado pela funcao criarAgendamento (trava contra horario duplo,
//   preco e dados do servico vindos do banco)
// - tela do dono (agendamentos por profissional) filtra pelo negocio, pronta para as regras de privacidade
// Antes: publicar as funcoes (codebase agendamentos).
// Uso: node patch-cliente-lote-c.js  (na pasta do projeto)
const fs = require('fs');
const path = require('path');

const P = (...p) => path.join('src', ...p);
const FILES = {
  firebase: P('config', 'firebase.ts'),
  schedule: P('services', 'professionalSchedule.ts'),
  appts: P('services', 'appointments.ts'),
  confirm: P('features', 'appointment', 'BookingConfirmationScreen.tsx'),
  proAppts: P('features', 'appointment', 'ProfessionalAppointmentsScreen.tsx'),
};
for (const f of Object.values(FILES)) {
  if (!fs.existsSync(f)) {
    console.error('ERRO: arquivo nao encontrado: ' + f + '  (rode na pasta C:\\agendmy\\agendmy-app-v2)');
    process.exit(1);
  }
}
const src = {};
for (const [k, f] of Object.entries(FILES)) {
  src[k] = fs.readFileSync(f, 'utf8');
}
if (src.firebase.includes('functionsSP') && src.appts.includes('createAppointmentsViaServer')) {
  console.log('Lote C (app) ja aplicado, nada a fazer.');
  process.exit(0);
}
if (!src.schedule.includes('parseDurationMin')) {
  console.error('ERRO: aplique antes o patch-cliente-lote-a.js.');
  process.exit(1);
}

const errors = [];
const apply = (key, steps) => {
  let s = src[key];
  const eol = s.includes('\r\n') ? '\r\n' : '\n';
  const L = (...lines) => lines.join(eol);
  for (const st of steps) {
    const all = s.match(new RegExp(st.re.source, 'g'));
    const n = all ? all.length : 0;
    if (n !== 1) {
      errors.push('[' + FILES[key] + '] ' + st.name + ': trecho encontrado ' + n + ' vez(es)');
      continue;
    }
    s = s.replace(st.re, (...m) => st.to(L, eol, ...m));
  }
  src[key] = s;
};

// ---------------------------------------------------------------- config/firebase.ts
apply('firebase', [
  {
    name: 'import getApp',
    re: /(import \{ getFunctions \} from '@react-native-firebase\/functions';)/,
    to: (L, eol, m, a) => L(a, "import { getApp } from '@react-native-firebase/app';"),
  },
  {
    name: 'funcoes em Sao Paulo',
    re: /(export const firebaseFunctions = getFunctions\(\);)/,
    to: (L, eol, m, a) => L(
      a,
      '// funcoes de agendamento ficam em Sao Paulo (southamerica-east1)',
      "export const functionsSP = getFunctions(getApp(), 'southamerica-east1');",
    ),
  },
]);

// ---------------------------------------------------------------- services/professionalSchedule.ts
apply('schedule', [
  {
    name: 'imports',
    re: /import \{ firebaseDb \} from '\.\.\/config\/firebase';/,
    to: (L) => L(
      "import { firebaseDb, functionsSP } from '../config/firebase';",
      "import { httpsCallable } from '@react-native-firebase/functions';",
    ),
  },
  {
    name: 'calculo local vira reserva',
    re: /\/\*\* Horarios livres do profissional numa data para um servico com essa duracao\. \*\/\r?\nexport const getFreeSlots = async \(params: \{/,
    to: (L) => L(
      '/** Calculo local dos horarios livres (reserva, caso a funcao do servidor nao responda). */',
      'const getFreeSlotsLocal = async (params: {',
    ),
  },
  {
    name: 'horarios livres pelo servidor',
    re: /(\/\*\* Proximos N dias como 'YYYY-MM-DD'\. \*\/)/,
    to: (L, eol, m, a) => L(
      'type FreeSlotsParams = Parameters<typeof getFreeSlotsLocal>[0];',
      '',
      '/** Horarios livres do profissional numa data, calculados no servidor (funcao horariosLivres). */',
      'export const getFreeSlots = async (params: FreeSlotsParams): Promise<string[]> => {',
      '  try {',
      "    const fn = httpsCallable<Record<string, unknown>, { slots?: string[] }>(functionsSP, 'horariosLivres');",
      '    const res = await fn({',
      '      professionalId: params.professionalId,',
      '      date: params.date,',
      '      durationMin: params.durationMin,',
      '      stepMin: params.stepMin || 30,',
      '      ignoreAppointmentId: params.ignoreAppointmentId || null,',
      '    });',
      '    const slots = res && res.data ? res.data.slots : undefined;',
      '    return Array.isArray(slots) ? slots : [];',
      '  } catch {',
      '    return getFreeSlotsLocal(params);',
      '  }',
      '};',
      '',
      a,
    ),
  },
]);

// ---------------------------------------------------------------- services/appointments.ts
apply('appts', [
  {
    name: 'imports',
    re: /import \{ firebaseDb, firebaseAuth \} from '\.\.\/config\/firebase';/,
    to: (L) => L(
      "import { firebaseDb, firebaseAuth, functionsSP } from '../config/firebase';",
      "import { httpsCallable } from '@react-native-firebase/functions';",
    ),
  },
  {
    name: 'agendamentos do profissional filtrados pelo negocio',
    re: /(export const getProfessionalAppointments = async \(\r?\n  professionalId: string,\r?\n  status\?: string,\r?\n  date\?: string,)(\r?\n\): Promise<Appointment\[\]> => \{\r?\n  try \{)/,
    to: (L, eol, m, a, b) => a + eol + '  businessId?: string,' + b + eol + L(
      '    if (businessId) {',
      '      // dono: filtra tambem pelo negocio (exigido pelas regras de privacidade) e ordena aqui',
      "      let q2 = query(collection(firebaseDb, 'appointments'),",
      "        where('professionalId', '==', professionalId),",
      "        where('businessId', '==', businessId));",
      "      if (status && status !== 'all') {",
      "        q2 = query(q2, where('status', '==', status));",
      '      }',
      '      if (date) {',
      "        q2 = query(q2, where('date', '==', date));",
      '      }',
      '      const snap2 = await getDocs(q2);',
      '      const list = snap2.docs.map((d: FirebaseFirestoreTypes.QueryDocumentSnapshot) =>',
      '        ({ id: d.id, ...d.data() } as Appointment));',
      '      return list.sort((x, y) =>',
      "        (y.date || '').localeCompare(x.date || '') || (x.time || '').localeCompare(y.time || ''));",
      '    }',
    ),
  },
  {
    name: 'criar agendamento pelo servidor',
    re: /(\r?\nexport default \{)/,
    to: (L, eol, m, a) => eol + L(
      '// Agendamento do cliente gravado pela funcao criarAgendamento: confere o horario com trava,',
      '// e preco, duracao e nomes vem do banco (nao do aparelho).',
      'export const createAppointmentsViaServer = async (params: {',
      '  businessId: string;',
      '  serviceId: string;',
      '  professionalId: string;',
      '  sessions: { date: string; time: string }[];',
      '}): Promise<string[]> => {',
      "  const fn = httpsCallable<Record<string, unknown>, { ids?: string[] }>(functionsSP, 'criarAgendamento');",
      '  const res = await fn(params);',
      '  const ids = res && res.data ? res.data.ids : undefined;',
      '  return Array.isArray(ids) ? ids : [];',
      '};',
    ) + a,
  },
]);

// ---------------------------------------------------------------- BookingConfirmationScreen.tsx
apply('confirm', [
  {
    name: 'import',
    re: /import \{ saveAppointment \} from '\.\.\/\.\.\/services\/appointments';/,
    to: () => "import { createAppointmentsViaServer } from '../../services/appointments';",
  },
  {
    name: 'mensagem de erro do servidor',
    re: /(\r?\n)(type BookingConfirmationScreenRouteProp)/,
    to: (L, eol, m, nl, a) => nl + L(
      '// mensagem para o cliente a partir do erro da funcao criarAgendamento',
      'const bookingErrorMessage = (error: unknown): string => {',
      "  const code = String((error as any)?.code || '');",
      "  const msg = String((error as any)?.message || '');",
      '  if (/already-exists|failed-precondition|invalid-argument|not-found/.test(code) && msg) {',
      "    return msg.replace(/^\\[[^\\]]*\\]\\s*/, '');",
      '  }',
      "  return 'Não foi possível confirmar seu agendamento. Verifique sua internet e tente novamente.';",
      '};',
      '',
      a,
    ),
  },
  {
    name: 'gravar pelo servidor',
    re: /([ \t]*)if \(isPackage && appointmentSessions\) \{[\s\S]*?const result = await saveAppointment\(appointmentData\);\r?\n(?:[ \t]*console\.log\([^\r\n]*\r?\n)?[ \t]*\}/,
    to: (L, eol, m, ind) => L(
      ind + '// grava pelo servidor: trava contra horario duplo, preco e dados do servico vindos do banco',
      ind + 'await createAppointmentsViaServer({',
      ind + '  businessId,',
      ind + '  serviceId,',
      ind + '  professionalId,',
      ind + '  sessions: appointmentSessions || [],',
      ind + '});',
    ),
  },
  {
    name: 'mensagem no alerta de erro',
    re: /'Não foi possível confirmar seu agendamento\. Verifique sua internet e tente novamente\.',/,
    to: () => 'bookingErrorMessage(error),',
  },
]);

// ---------------------------------------------------------------- ProfessionalAppointmentsScreen.tsx
apply('proAppts', [
  {
    name: 'filtrar pelo negocio',
    re: /await getProfessionalAppointments\(professional\.id\);/,
    to: () => 'await getProfessionalAppointments(professional.id, undefined, undefined, businessId || undefined);',
  },
]);

if (errors.length) {
  console.error('Nada foi alterado. Trechos nao encontrados:');
  errors.forEach((e) => console.error('  - ' + e));
  process.exit(1);
}
const stamp = Date.now();
for (const [k, f] of Object.entries(FILES)) {
  fs.copyFileSync(f, f + '.bak-lotec-' + stamp);
  fs.writeFileSync(f, src[k], 'utf8');
  console.log('[' + f + '] OK');
}
console.log('');
console.log('Concluido sem erros. Rode npx tsc --noEmit para validar.');
