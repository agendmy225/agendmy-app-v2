// patch-professional-schedule.js
// Agendamento dos clientes passa a respeitar os horarios do PROFISSIONAL
// (agenda propria, folgas, intervalo e datas bloqueadas), e nao so o
// horario do estabelecimento.
//   - AppointmentDateTimeScreen (tela de escolher data e horario)
//   - useAvailability (calculo alternativo de horarios)
//
// PRE-REQUISITO: src/services/professionalSchedule.ts
//
// Uso: node patch-professional-schedule.js

const fs = require('fs');
const path = require('path');

let errors = 0;
const indentOf = (l) => l.match(/^(\s*)/)[1];

function edit(rel, fn) {
  const file = path.resolve(rel);
  if (!fs.existsSync(file)) { console.error('[' + rel + '] ERRO: arquivo nao encontrado'); errors++; return; }
  const original = fs.readFileSync(file, 'utf8');
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  const L = original.split(/\r?\n/);
  const msgs = [];
  if (!fn(L, msgs)) { console.error('[' + rel + '] ERRO: ' + msgs.join('; ') + ' -- nada alterado'); errors++; return; }
  if (msgs.length === 0) { console.log('[' + rel + '] (ja estava ok)'); return; }
  fs.writeFileSync(file + '.bak-profschedule-' + Date.now(), original, 'utf8');
  fs.writeFileSync(file, L.join(eol), 'utf8');
  console.log('[' + rel + '] OK: ' + msgs.join('; '));
}

edit('src/features/appointment/AppointmentDateTimeScreen.tsx', (L, msgs) => {
  if (L.some((l) => l.includes('getProfessionalDayWindow'))) { return true; }
  const iImp = L.findIndex((l) => l.trim().startsWith('import {') && l.includes("from '../../utils/localDate';"));
  const iStart = L.findIndex((l) => l.trim() === '// Get working hours for this day');
  const iGen = L.findIndex((l) => l.trim() === 'const timeSlots = generateTimeSlots(workingHours.start, workingHours.end, 60);');
  if (iImp === -1 || iStart === -1 || iGen === -1 || iGen < iStart || iGen - iStart > 10) {
    msgs.push('trecho do calculo de horarios nao encontrado');
    return false;
  }
  const ind = indentOf(L[iStart]);
  L.splice(iStart, iGen - iStart + 1,
    ind + '// Horario do profissional neste dia (agenda propria, folga, intervalo e bloqueios)',
    ind + 'const dayWindow = await getProfessionalDayWindow(professionalId, selectedDate, business.workingHours);',
    ind + 'if (!dayWindow) {',
    ind + '  setAvailableTimeSlots([]);',
    ind + '  return;',
    ind + '}',
    '',
    ind + '// Horarios dentro do expediente do profissional, pulando o intervalo',
    ind + 'const timeSlots = generateTimeSlots(dayWindow.start, dayWindow.end, 60)',
    ind + '  .filter((t: string) => !isInBreak(t, 60, dayWindow));');
  L.splice(iImp + 1, 0, "import { getProfessionalDayWindow, isInBreak } from '../../services/professionalSchedule';");
  msgs.push('horarios respeitam a agenda do profissional');
  return true;
});

edit('src/features/appointment/hooks/useAvailability.ts', (L, msgs) => {
  if (L.some((l) => l.includes('getProfessionalData'))) { return true; }
  const iImp = L.findIndex((l) => l.trim() === "import { toLocalDateString } from '../../../utils/localDate';");
  const iRet = L.findIndex((l) => l.trim() === 'return Array.from({ length: daysToShow }, (_, i) => {');
  const iAvail = L.findIndex((l) => l.trim() === 'available: !!profWH[dayKey],');
  const iNoDay = L.findIndex((l) => l.trim() === 'if (!daySchedule) return [];');
  if ([iImp, iRet, iAvail, iNoDay].some((x) => x === -1)) { msgs.push('ancoras do useAvailability nao encontradas'); return false; }
  const ni = indentOf(L[iNoDay]);
  L.splice(iNoDay + 1, 0,
    ni + 'const profData = await getProfessionalData(professionalId).catch(() => ({} as Record<string, any>));',
    ni + 'if (Array.isArray(profData.blockedDates) && profData.blockedDates.includes(date)) return [];');
  L[iAvail] = indentOf(L[iAvail]) + 'available: !!profWH[dayKey] && !blocked.includes(toLocalDateString(date)),';
  const ri = indentOf(L[iRet]);
  L.splice(iRet, 0,
    ri + 'const profInfo = await getProfessionalData(professionalId).catch(() => ({} as Record<string, any>));',
    ri + 'const blocked: string[] = Array.isArray(profInfo.blockedDates) ? profInfo.blockedDates : [];');
  L.splice(iImp + 1, 0, "import { getProfessionalData } from '../../../services/professionalSchedule';");
  msgs.push('datas bloqueadas respeitadas');
  return true;
});

console.log(errors === 0 ? '\nConcluido sem erros.' : '\nATENCAO: ' + errors + ' arquivo(s) com erro. Me mande esta saida.');
