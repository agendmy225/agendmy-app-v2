// patch-cliente-lote-e2.js
// Escolha da data do agendamento em calendario do mes (no lugar da faixa que nao deslizava).
// - dias sem atendimento, passados e alem de 2 meses ficam apagados e nao podem ser escolhidos
// - setas trocam de mes (do mes atual ate o limite de 2 meses)
// Uso: node patch-cliente-lote-e2.js  (na pasta do projeto)
const fs = require('fs');
const path = require('path');

const P = (...p) => path.join('src', ...p);
const FILES = {
  cal: P('features', 'professionalArea', 'AgendaCalendar.tsx'),
  dateTime: P('features', 'appointment', 'AppointmentDateTimeScreen.tsx'),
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
if (src.dateTime.includes('<AgendaCalendar')) {
  console.log('Calendario ja aplicado, nada a fazer.');
  process.exit(0);
}
if (!src.dateTime.includes('scrollHint')) {
  console.error('ERRO: aplique antes o patch-cliente-lote-e.js.');
  process.exit(1);
}

// calendario antigo (sem folgas): troca pela versao completa, que ja tem a legenda opcional
const CAL_FULL = "// src/features/professionalArea/AgendaCalendar.tsx\n// Calendario mensal da agenda do profissional (sem biblioteca externa).\nimport React, { useMemo } from 'react';\nimport { StyleSheet, Text, TouchableOpacity, View } from 'react-native';\nimport Icon from 'react-native-vector-icons/MaterialIcons';\nimport { colors } from '../../constants/colors';\n\nexport interface CalendarEntry {\n  date: string; // YYYY-MM-DD\n  status: string;\n}\n\ninterface Props {\n  entries: CalendarEntry[];\n  year: number;\n  month: number; // 0 a 11\n  onChangeMonth: (year: number, month: number) => void;\n  selectedDate: string;\n  onSelectDate: (date: string) => void;\n  today: string;\n  blockedDates?: string[];\n  showLegend?: boolean;\n  offDates?: string[];\n  statusColors: Record<string, string>;\n}\n\nexport const MONTH_NAMES = [\n  'Janeiro', 'Fevereiro', 'Marco', 'Abril', 'Maio', 'Junho',\n  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',\n];\nconst WEEK_HEADERS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];\nconst STATUS_ORDER = ['scheduled', 'confirmed', 'completed', 'no_show', 'cancelled'];\nconst LEGEND: { key: string; label: string }[] = [\n  { key: 'scheduled', label: 'A confirmar' },\n  { key: 'confirmed', label: 'Confirmado' },\n  { key: 'completed', label: 'Concluido' },\n  { key: 'cancelled', label: 'Cancelado' },\n];\n\nconst pad = (n: number) => (n < 10 ? `0${n}` : String(n));\nexport const ymd = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;\n\nconst AgendaCalendar: React.FC<Props> = ({\n  entries,\n  year,\n  month,\n  onChangeMonth,\n  selectedDate,\n  onSelectDate,\n  today,\n  blockedDates = [],\n  showLegend = true,\n  offDates = [],\n  statusColors,\n}) => {\n  const byDate = useMemo(() => {\n    const map: Record<string, { count: number; statuses: string[] }> = {};\n    entries.forEach((e) => {\n      if (!e.date) {\n        return;\n      }\n      if (!map[e.date]) {\n        map[e.date] = { count: 0, statuses: [] };\n      }\n      const slot = map[e.date];\n      if (e.status !== 'cancelled') {\n        slot.count += 1;\n      }\n      if (!slot.statuses.includes(e.status)) {\n        slot.statuses.push(e.status);\n      }\n    });\n    Object.keys(map).forEach((k) => {\n      map[k].statuses.sort((a, b) => STATUS_ORDER.indexOf(a) - STATUS_ORDER.indexOf(b));\n    });\n    return map;\n  }, [entries]);\n\n  const blocked = useMemo(() => new Set(blockedDates), [blockedDates]);\n  const off = useMemo(() => new Set(offDates), [offDates]);\n\n  const weeks = useMemo(() => {\n    const firstWeekday = new Date(year, month, 1).getDay();\n    const daysInMonth = new Date(year, month + 1, 0).getDate();\n    const cells: (number | null)[] = [];\n    for (let i = 0; i < firstWeekday; i++) {\n      cells.push(null);\n    }\n    for (let d = 1; d <= daysInMonth; d++) {\n      cells.push(d);\n    }\n    while (cells.length % 7 !== 0) {\n      cells.push(null);\n    }\n    const rows: (number | null)[][] = [];\n    for (let i = 0; i < cells.length; i += 7) {\n      rows.push(cells.slice(i, i + 7));\n    }\n    return rows;\n  }, [year, month]);\n\n  const go = (delta: number) => {\n    const d = new Date(year, month + delta, 1);\n    onChangeMonth(d.getFullYear(), d.getMonth());\n  };\n\n  const [todayY, todayM] = today.split('-').map((n) => parseInt(n, 10));\n  const showTodayButton = selectedDate !== today || todayY !== year || todayM - 1 !== month;\n\n  return (\n    <View style={styles.container}>\n      <View style={styles.header}>\n        <TouchableOpacity style={styles.arrow} onPress={() => go(-1)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>\n          <Icon name=\"chevron-left\" size={28} color={colors.primary} />\n        </TouchableOpacity>\n        <Text style={styles.monthTitle}>{MONTH_NAMES[month]} {year}</Text>\n        <TouchableOpacity style={styles.arrow} onPress={() => go(1)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>\n          <Icon name=\"chevron-right\" size={28} color={colors.primary} />\n        </TouchableOpacity>\n      </View>\n\n      {showTodayButton ? (\n        <TouchableOpacity\n          style={styles.todayButton}\n          onPress={() => {\n            onChangeMonth(todayY, todayM - 1);\n            onSelectDate(today);\n          }}\n        >\n          <Text style={styles.todayButtonText}>Ir para hoje</Text>\n        </TouchableOpacity>\n      ) : null}\n\n      <View style={styles.row}>\n        {WEEK_HEADERS.map((w, i) => (\n          <Text key={`h${i}`} style={styles.weekHeader}>{w}</Text>\n        ))}\n      </View>\n\n      {weeks.map((week, wi) => (\n        <View key={`w${wi}`} style={styles.row}>\n          {week.map((day, di) => {\n            if (day === null) {\n              return <View key={`e${wi}-${di}`} style={styles.cell} />;\n            }\n            const date = ymd(year, month, day);\n            const info = byDate[date];\n            const isToday = date === today;\n            const isSelected = date === selectedDate;\n            const isBlocked = blocked.has(date);\n            const isOff = !isBlocked && off.has(date);\n            const isPast = date < today;\n            return (\n              <TouchableOpacity\n                key={date}\n                style={styles.cell}\n                activeOpacity={0.6}\n                onPress={() => onSelectDate(date)}\n              >\n                <View\n                  style={[\n                    styles.dayCircle,\n                    isToday && styles.todayCircle,\n                    isSelected && styles.selectedCircle,\n                  ]}\n                >\n                  <Text\n                    style={[\n                      styles.dayText,\n                      isPast && styles.pastText,\n                      isOff && styles.offText,\n                      isBlocked && styles.blockedText,\n                      isSelected && styles.selectedText,\n                    ]}\n                  >\n                    {day}\n                  </Text>\n                  {info && info.count > 0 ? (\n                    <View style={[styles.countBadge, isSelected && styles.countBadgeSelected]}>\n                      <Text style={[styles.countText, isSelected && styles.countTextSelected]}>\n                        {info.count}\n                      </Text>\n                    </View>\n                  ) : null}\n                </View>\n                <View style={styles.dotsRow}>\n                  {(info ? info.statuses.slice(0, 4) : []).map((s) => (\n                    <View\n                      key={s}\n                      style={[styles.dot, { backgroundColor: statusColors[s] || colors.lightText }]}\n                    />\n                  ))}\n                </View>\n              </TouchableOpacity>\n            );\n          })}\n        </View>\n      ))}\n\n      {showLegend ? (\n      <View style={styles.legend}>\n        {LEGEND.map((l) => (\n          <View key={l.key} style={styles.legendItem}>\n            <View style={[styles.dot, { backgroundColor: statusColors[l.key] || colors.lightText }]} />\n            <Text style={styles.legendText}>{l.label}</Text>\n          </View>\n        ))}\n        <View style={styles.legendItem}>\n          <Text style={[styles.legendText, styles.offText]}>12</Text>\n          <Text style={styles.legendText}> Folga</Text>\n        </View>\n        <View style={styles.legendItem}>\n          <Text style={[styles.legendText, styles.blockedText]}>12</Text>\n          <Text style={styles.legendText}> Bloqueado</Text>\n        </View>\n      </View>\n      ) : null}\n    </View>\n  );\n};\n\nconst styles = StyleSheet.create({\n  container: { backgroundColor: colors.card, borderRadius: 12, padding: 12, marginBottom: 14 },\n  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },\n  arrow: { padding: 4 },\n  monthTitle: { fontSize: 18, fontWeight: 'bold', color: colors.text },\n  todayButton: { alignSelf: 'center', marginTop: 4, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, borderWidth: 1, borderColor: colors.primary },\n  todayButtonText: { fontSize: 12, color: colors.primary, fontWeight: '600' },\n  row: { flexDirection: 'row' },\n  weekHeader: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '600', color: colors.lightText, marginTop: 10, marginBottom: 4 },\n  cell: { flex: 1, alignItems: 'center', paddingVertical: 4, minHeight: 54 },\n  dayCircle: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },\n  todayCircle: { borderWidth: 2, borderColor: colors.primary },\n  selectedCircle: { backgroundColor: colors.primary, borderColor: colors.primary },\n  dayText: { fontSize: 15, color: colors.text, fontWeight: '500' },\n  pastText: { color: colors.lightText },\n  offText: { color: colors.lightText, opacity: 0.45 },\n  blockedText: { color: colors.lightText, textDecorationLine: 'line-through' },\n  selectedText: { color: colors.white, fontWeight: 'bold' },\n  countBadge: { position: 'absolute', top: -4, right: -6, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },\n  countBadgeSelected: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.primary },\n  countText: { fontSize: 10, color: colors.white, fontWeight: 'bold' },\n  countTextSelected: { color: colors.primary },\n  dotsRow: { flexDirection: 'row', marginTop: 3, height: 6 },\n  dot: { width: 6, height: 6, borderRadius: 3, marginHorizontal: 1 },\n  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginTop: 8 },\n  legendItem: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 6, marginTop: 4 },\n  legendText: { fontSize: 11, color: colors.lightText, marginLeft: 3 },\n});\n\nexport default AgendaCalendar;\n";
const oldCalendar = !src.cal.includes('offDates');
if (oldCalendar) {
  const eol0 = src.cal.includes('\r\n') ? '\r\n' : '\n';
  src.cal = CAL_FULL.replace(/\n/g, eol0);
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

// ---------------------------------------------------------------- AgendaCalendar.tsx (legenda opcional)
if (!src.cal.includes('showLegend')) apply('cal', [
  {
    name: 'prop showLegend',
    re: /(  blockedDates\?: string\[\];)/,
    to: (L, eol, m, a) => L(a, '  showLegend?: boolean;'),
  },
  {
    name: 'valor padrao showLegend',
    re: /(  blockedDates = \[\],)/,
    to: (L, eol, m, a) => L(a, '  showLegend = true,'),
  },
  {
    name: 'legenda so quando pedida',
    re: /(      <View style=\{styles\.legend\}>[\s\S]*?\r?\n      <\/View>)(\r?\n    <\/View>\r?\n  \);\r?\n\};)/,
    to: (L, eol, m, a, b) => L('      {showLegend ? (', a, '      ) : null}') + b,
  },
]);

// ---------------------------------------------------------------- AppointmentDateTimeScreen.tsx
apply('dateTime', [
  {
    name: 'import do calendario',
    re: /(import \{ getFreeSlots, getProfessionalData, parseDurationMin, resolveDayWindow \} from '\.\.\/\.\.\/services\/professionalSchedule';)/,
    to: (L, eol, m, a) => L(a, "import AgendaCalendar, { ymd } from '../professionalArea/AgendaCalendar';"),
  },
  {
    name: 'mes do calendario',
    re: /(  const \[profData, setProfData\] = useState<Record<string, any> \| null>\(null\);)/,
    to: (L, eol, m, a) => L(
      a,
      '  const [calYear, setCalYear] = useState(() => new Date().getFullYear());',
      '  const [calMonth, setCalMonth] = useState(() => new Date().getMonth());',
    ),
  },
  {
    name: 'calendario no lugar da faixa de datas',
    re: /<ScrollView\r?\n\s*horizontal\r?\n\s*showsHorizontalScrollIndicator=\{false\}\r?\n\s*contentContainerStyle=\{styles\.daysContainer\}\r?\n\s*>[\s\S]*?<\/ScrollView>\r?\n\s*<Text style=\{styles\.scrollHint\}>[^\r\n]*<\/Text>/,
    to: (L) => L(
      '{(() => {',
      '            // dias que nao podem ser escolhidos: passados, alem de 2 meses e sem atendimento',
      '            const calToday = toLocalDateString(new Date());',
      '            const lastDay = availableDays.length ? availableDays[availableDays.length - 1].date : calToday;',
      '            const monthDays = new Date(calYear, calMonth + 1, 0).getDate();',
      '            const calendarOff: string[] = [];',
      '            for (let d = 1; d <= monthDays; d++) {',
      '              const ds = ymd(calYear, calMonth, d);',
      '              if (ds < calToday || ds > lastDay || isDayOff(ds)) {',
      '                calendarOff.push(ds);',
      '              }',
      '            }',
      '            return (',
      '              <>',
      '                <AgendaCalendar',
      '                  entries={[]}',
      '                  year={calYear}',
      '                  month={calMonth}',
      '                  onChangeMonth={(y: number, mo: number) => {',
      '                    const first = ymd(y, mo, 1);',
      "                    if (first < calToday.slice(0, 7) + '-01' || first > lastDay.slice(0, 7) + '-01') {",
      '                      return;',
      '                    }',
      '                    setCalYear(y);',
      '                    setCalMonth(mo);',
      '                  }}',
      "                  selectedDate={selectedDate || ''}",
      '                  onSelectDate={(ds: string) => {',
      '                    if (!calendarOff.includes(ds)) {',
      '                      handleDateSelect(ds);',
      '                    }',
      '                  }}',
      '                  today={calToday}',
      '                  offDates={calendarOff}',
      '                  statusColors={{}}',
      '                  showLegend={false}',
      '                />',
      '                <Text style={styles.scrollHint}>Dias apagados: sem atendimento ou fora do prazo de 2 meses.</Text>',
      '              </>',
      '            );',
      '          })()}',
    ),
  },
]);

if (errors.length) {
  console.error('Nada foi alterado. Trechos nao encontrados:');
  errors.forEach((e) => console.error('  - ' + e));
  process.exit(1);
}
const stamp = Date.now();
for (const [k, f] of Object.entries(FILES)) {
  fs.copyFileSync(f, f + '.bak-lotee2-' + stamp);
  fs.writeFileSync(f, src[k], 'utf8');
  console.log('[' + f + '] OK');
}
if (oldCalendar) {
  console.log('');
  console.log('Obs.: o AgendaCalendar.tsx estava na versao antiga e foi atualizado para a versao com folgas.');
}
console.log('');
console.log('Concluido sem erros. Rode npx tsc --noEmit para validar.');
