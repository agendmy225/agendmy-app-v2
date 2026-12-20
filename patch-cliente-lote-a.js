// patch-cliente-lote-a.js
// Pente fino da area do cliente - Lote A
// - horarios livres com a duracao real do servico (sem horario passado, folga, intervalo, bloqueio)
// - dias sem atendimento apagados; abre no primeiro dia com atendimento
// - confirmacao: confere o horario de novo antes de salvar, preco promocional, R$ 0,00, duracao em min
// - pagamento pelo app desligado
// - Meus Agendamentos: cancelar, ordem certa, profissional no card, botao Agendar Servico
// - pagina do estabelecimento mais leve
// Uso: node patch-cliente-lote-a.js  (na pasta do projeto)
const fs = require('fs');
const path = require('path');

const P = (...p) => path.join('src', ...p);
const FILES = {
  schedule: P('services', 'professionalSchedule.ts'),
  dateTime: P('features', 'appointment', 'AppointmentDateTimeScreen.tsx'),
  confirm: P('features', 'appointment', 'BookingConfirmationScreen.tsx'),
  list: P('features', 'appointment', 'AppointmentsScreen.tsx'),
  details: P('features', 'business', 'BusinessDetailsScreen.tsx'),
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
if (src.schedule.includes('parseDurationMin') && src.list.includes('handleCancel')) {
  console.log('Lote A ja aplicado, nada a fazer.');
  process.exit(0);
}

// nome da aba Inicio do cliente (para o botao "Agendar Servico")
let homeTab = 'Home';
try {
  const navDir = P('navigation');
  for (const f of fs.readdirSync(navDir)) {
    if (!/\.tsx?$/.test(f)) { continue; }
    const t = fs.readFileSync(path.join(navDir, f), 'utf8');
    const m = t.match(/name=["']([^"']+)["']\s+component=\{HomeScreen\}/);
    if (m) { homeTab = m[1]; break; }
  }
} catch (e) { /* usa Home */ }

const errors = [];
const apply = (key, steps) => {
  let s = src[key];
  const eol = s.includes('\r\n') ? '\r\n' : '\n';
  const L = (...lines) => lines.join(eol);
  for (const st of steps) {
    const re = st.re;
    const all = s.match(new RegExp(re.source, 'g'));
    const n = all ? all.length : 0;
    if (n !== 1) {
      errors.push('[' + FILES[key] + '] ' + st.name + ': trecho encontrado ' + n + ' vez(es)');
      continue;
    }
    s = s.replace(re, (...m) => st.to(L, eol, ...m));
  }
  src[key] = s;
};

// ---------------------------------------------------------------- professionalSchedule.ts
apply('schedule', [
  {
    name: 'parseDurationMin',
    re: /(export const isValidTime = [^\r\n]*\r?\n)/,
    to: (L, eol, m, a) => a + L(
      '',
      '/** Duracao do servico em minutos: aceita 60, "60", "60 min", "1h", "1 hora", "1h30", "1:30". */',
      'export const parseDurationMin = (d: unknown, fallback = 60): number => {',
      "  if (typeof d === 'number') {",
      '    return d > 0 ? Math.round(d) : fallback;',
      '  }',
      "  const s = String(d || '').toLowerCase().trim();",
      '  if (!s) {',
      '    return fallback;',
      '  }',
      '  const hm = s.match(/^(\\d+):(\\d{2})$/);',
      '  if (hm) {',
      '    return parseInt(hm[1], 10) * 60 + parseInt(hm[2], 10) || fallback;',
      '  }',
      '  const h = s.match(/^(\\d+(?:[.,]\\d+)?)\\s*h(?:ora)?s?\\s*(\\d+)?/);',
      '  if (h) {',
      "    const total = Math.round(parseFloat(h[1].replace(',', '.')) * 60) + (h[2] ? parseInt(h[2], 10) : 0);",
      '    return total > 0 ? total : fallback;',
      '  }',
      '  const n = s.match(/(\\d+)/);',
      '  return n && parseInt(n[1], 10) > 0 ? parseInt(n[1], 10) : fallback;',
      '};',
      '',
    ),
  },
  {
    name: 'duracao dos agendamentos existentes',
    re: /return \[s, s \+ \(parseInt\(String\(a\.duration\), 10\) \|\| 60\)\];/,
    to: () => 'return [s, s + parseDurationMin(a.duration)];',
  },
]);

// ---------------------------------------------------------------- AppointmentDateTimeScreen.tsx
apply('dateTime', [
  {
    name: 'remover import checkTimeSlotAvailability',
    re: /import \{ checkTimeSlotAvailability \} from '\.\.\/\.\.\/services\/appointments';\r?\n/,
    to: () => '',
  },
  {
    name: 'import professionalSchedule',
    re: /import \{ getProfessionalDayWindow, isInBreak \} from '\.\.\/\.\.\/services\/professionalSchedule';/,
    to: () => "import { getFreeSlots, getProfessionalData, parseDurationMin, resolveDayWindow } from '../../services/professionalSchedule';",
  },
  {
    name: 'helper toMin',
    re: /(const AppointmentDateTimeScreen: React\.FC = \(\) => \{)/,
    to: (L, eol, m, a) => L(
      "const toMin = (t: string): number => {",
      "  const [h, m] = t.split(':').map(Number);",
      '  return (h || 0) * 60 + (m || 0);',
      '};',
      '',
      a,
    ),
  },
  {
    name: 'estados de duracao e dados do profissional',
    re: /(  const \[business, setBusiness\] = useState<any>\(null\);\r?\n)/,
    to: (L, eol, m, a) => a + L(
      '  const [serviceDuration, setServiceDuration] = useState(60);',
      '  const [profData, setProfData] = useState<Record<string, any> | null>(null);',
      '',
    ),
  },
  {
    name: 'guardar duracao do servico',
    re: /(setRequiredSessions\(serviceData\.numSessions \|\| 1\);)/,
    to: (L, eol, m, a) => a + eol + '          setServiceDuration(parseDurationMin(serviceData.duration));',
  },
  {
    name: 'carregar agenda do profissional',
    re: /(    loadBusinessData\(\);\r?\n  \}, \[businessId\]\);\r?\n)/,
    to: (L, eol, m, a) => a + L(
      '',
      '  // agenda e bloqueios do profissional (para apagar os dias sem atendimento)',
      '  useEffect(() => {',
      '    getProfessionalData(professionalId)',
      '      .then(setProfData)',
      '      .catch(() => setProfData({}));',
      '  }, [professionalId]);',
      '',
      '  const isDayOff = (date: string): boolean =>',
      '    !!business && !!profData && resolveDayWindow(profData, business.workingHours, date) === null;',
      '',
      '  // abre ja no primeiro dia com atendimento',
      '  useEffect(() => {',
      '    if (selectedDate || !business || !profData) {',
      '      return;',
      '    }',
      '    const first = availableDays.find((d) => resolveDayWindow(profData, business.workingHours, d.date) !== null);',
      '    if (first) {',
      '      setSelectedDate(first.date);',
      '    }',
      '    // eslint-disable-next-line react-hooks/exhaustive-deps',
      '  }, [business, profData]);',
      '',
    ),
  },
  {
    name: 'horarios livres pela getFreeSlots',
    re: /\/\/ Get day of week[\s\S]*?setAvailableTimeSlots\(availabilitySlots\);/,
    to: (L) => L(
      '// Horarios livres do profissional: duracao real do servico, intervalo,',
      '          // folga, datas bloqueadas e horarios que ja passaram',
      '          const free = await getFreeSlots({',
      '            professionalId,',
      '            date: selectedDate,',
      '            durationMin: serviceDuration,',
      '            businessWorkingHours: business.workingHours,',
      '          });',
      '          setAvailableTimeSlots(free.map((t: string) => ({ time: t, available: true })));',
    ),
  },
  {
    name: 'recarregar horarios quando a duracao chegar',
    re: /\}, \[selectedDate, professionalId, business\]\);/,
    to: () => '}, [selectedDate, professionalId, business, serviceDuration]);',
  },
  {
    name: 'sessoes do pacote sem sobrepor',
    re: /session => session\.date === selectedDate && session\.time === time,/,
    to: () => 'session => session.date === selectedDate && Math.abs(toMin(session.time) - toMin(time)) < serviceDuration,',
  },
  {
    name: 'dia de folga apagado',
    re: /(                  selectedDate === day\.date && styles\.selectedDayCard,\r?\n                \]\}\r?\n                onPress=\{\(\) => handleDateSelect\(day\.date\)\})/,
    to: (L, eol, m, a) => a.replace(
      'styles.selectedDayCard,',
      'styles.selectedDayCard,' + eol + '                  isDayOff(day.date) && styles.dayOffCard,',
    ) + eol + '                disabled={isDayOff(day.date)}',
  },
  {
    name: 'mensagem sem horarios',
    re: /(            \) : \()(\r?\n              <View style=\{styles\.timeSlotsContainer\}>)/,
    to: (L, eol, m, a, b) => L(
      '            ) : availableTimeSlots.length === 0 ? (',
      '              <Text style={styles.loadingText}>Sem horários livres neste dia. Escolha outro dia.</Text>',
      '            ) : (',
    ) + b,
  },
  {
    name: 'estilo dia de folga',
    re: /(  selectedDayCard: \{)/,
    to: (L, eol, m, a) => L('  dayOffCard: {', '    opacity: 0.35,', '  },', a),
  },
]);

// ---------------------------------------------------------------- BookingConfirmationScreen.tsx
apply('confirm', [
  {
    name: 'imports',
    re: /(import \{ saveAppointment \} from '\.\.\/\.\.\/services\/appointments';)/,
    to: (L, eol, m, a) => L(
      a,
      "import { getFreeSlots, parseDurationMin } from '../../services/professionalSchedule';",
      "import BusinessThumb from '../../components/BusinessThumb';",
    ),
  },
  {
    name: 'preco, formato e duracao',
    re: /(  const appointmentSessions = isPackage \? sessions : \[\{ date: date!, time: time! \}\];\r?\n)/,
    to: (L, eol, m, a) => a + L(
      '',
      '  // preco que o cliente paga: o promocional quando a promocao esta ativa',
      '  const unitPrice = serviceData',
      '    ? ((serviceData.isPromotionActive && serviceData.promotionalPrice ? serviceData.promotionalPrice : serviceData.price) || 0)',
      '    : 0;',
      '  const hasPromo = !!serviceData && !!serviceData.isPromotionActive && !!serviceData.promotionalPrice &&',
      '    (serviceData.promotionalPrice || 0) < serviceData.price;',
      "  const brl = (v: number) => `R$ ${(v || 0).toFixed(2).replace('.', ',')}`;",
      '  const durationMin = parseDurationMin(serviceData?.duration);',
      '',
    ),
  },
  {
    name: 'timeout sem aviso fantasma (declaracao)',
    re: /(    const loadData = async \(\) => \{\r?\n)(      try \{)/,
    to: (L, eol, m, a, b) => a + '      let timeoutId: ReturnType<typeof setTimeout> | undefined;' + eol + b,
  },
  {
    name: 'timeout sem aviso fantasma (atribuicao)',
    re: /const timeoutId = setTimeout\(\(\) => \{/,
    to: () => 'timeoutId = setTimeout(() => {',
  },
  {
    name: 'timeout sem aviso fantasma (limpeza)',
    re: /(      \} finally \{\r?\n)(        console\.log\('🔄 \[BookingConfirmation\] Finalizando carregamento\.\.\.'\);\r?\n)?(        setLoading\(false\);)/,
    to: (L, eol, m, a, b, c) => a + (b || '') + '        if (timeoutId) { clearTimeout(timeoutId); }' + eol + c,
  },
  {
    name: 'conferir horario antes de salvar',
    re: /(\r?\n)([ \t]*)(if \(isPackage && appointmentSessions\) \{)/,
    to: (L, eol, m, nl, ind, a) => nl + L(
      ind + '// confere de novo se os horarios continuam livres (outro cliente pode ter marcado)',
      ind + 'for (const s of appointmentSessions || []) {',
      ind + '  const free = await getFreeSlots({',
      ind + '    professionalId,',
      ind + '    date: s.date,',
      ind + '    durationMin,',
      ind + '    businessWorkingHours: businessData?.workingHours,',
      ind + '  });',
      ind + '  if (!free.includes(s.time)) {',
      ind + '    Alert.alert(',
      ind + "      'Horário indisponível',",
      ind + '      `O horário das ${s.time} em ${formatDate(s.date)} acabou de ser ocupado ou já passou. Escolha outro horário.`,',
      ind + "      [{ text: 'Escolher outro', onPress: () => navigation.goBack() }],",
      ind + '    );',
      ind + '    return;',
      ind + '  }',
      ind + '}',
      '',
      ind + a,
    ),
  },
  {
    name: 'preco do pacote',
    re: /price: \(serviceData\?\.price \|\| 0\) \/ appointmentSessions\.length,/,
    to: () => 'price: unitPrice / appointmentSessions.length,',
  },
  {
    name: 'preco da sessao unica',
    re: /price: serviceData\?\.price \|\| 0,/,
    to: () => 'price: unitPrice,',
  },
  {
    name: 'desligar pagamento pelo app',
    re: /const inAppPaymentEnabled = businessData\?\.paymentMethods\?\.inApp \?\? false;/,
    to: (L, eol) => '// pagamento pelo app desligado ate integrar o Checkout do Mercado Pago' + eol +
      '      const inAppPaymentEnabled = false;',
  },
  {
    name: 'mensagem de erro amigavel',
    re: /`Não foi possível confirmar seu agendamento\.[^`]*`/,
    to: () => "'Não foi possível confirmar seu agendamento. Verifique sua internet e tente novamente.'",
  },
  {
    name: 'foto do estabelecimento',
    re: /<Image\r?\n\s*source=\{\{ uri: businessData\.imageUrl \}\}\r?\n\s*style=\{styles\.businessImage\}\r?\n\s*\/>/,
    to: () => '<BusinessThumb businessId={businessData.id} name={businessData.name} style={styles.businessImage} />',
  },
  {
    name: 'duracao em minutos',
    re: /<Text style=\{styles\.detailValue\}>\{serviceData\.duration\}<\/Text>/,
    to: () => '<Text style={styles.detailValue}>{`${durationMin} min`}</Text>',
  },
  {
    name: 'preco no resumo',
    re: /<Text style=\{styles\.paymentValue\}>R\$ \{serviceData\.price\.toFixed\(2\)\}<\/Text>/,
    to: () => '<Text style={styles.paymentValue}>{hasPromo ? <Text style={styles.priceOriginal}>{brl(serviceData.price)}  </Text> : null}{brl(unitPrice)}</Text>',
  },
  {
    name: 'preco total',
    re: /<Text style=\{styles\.totalValue\}>R\$ \{serviceData\.price\.toFixed\(2\)\}<\/Text>/,
    to: () => '<Text style={styles.totalValue}>{brl(unitPrice)}</Text>',
  },
  {
    name: 'estilo preco riscado',
    re: /(  paymentValue: \{)/,
    to: (L, eol, m, a) => L(
      '  priceOriginal: {',
      '    color: colors.lightText,',
      "    fontWeight: 'normal',",
      "    textDecorationLine: 'line-through',",
      '  },',
      a,
    ),
  },
]);

// ---------------------------------------------------------------- AppointmentsScreen.tsx
apply('list', [
  {
    name: 'import Alert',
    re: /(  RefreshControl,\r?\n)(\} from 'react-native';)/,
    to: (L, eol, m, a, b) => a + '  Alert,' + eol + b,
  },
  {
    name: 'import cancelAppointment',
    re: /import \{ getClientAppointments, getBusinessAppointments, Appointment \} from '\.\.\/\.\.\/services\/appointments';/,
    to: () => "import { getClientAppointments, getBusinessAppointments, cancelAppointment, Appointment } from '../../services/appointments';",
  },
  {
    name: 'import toLocalDateString',
    re: /import \{ formatLocalDate \} from '\.\.\/\.\.\/utils\/localDate';/,
    to: () => "import { formatLocalDate, toLocalDateString } from '../../utils/localDate';",
  },
  {
    name: 'proximos e anteriores pela data + cancelar',
    re: /  const upcomingAppointments = appointments\.filter\([\s\S]*?const pastAppointments = appointments\.filter\([\s\S]*?\r?\n  \);/,
    to: (L) => L(
      '  // proximos: abertos e de hoje em diante, do mais perto para o mais longe',
      '  const todayStr = toLocalDateString(new Date());',
      "  const isOpenStatus = (s: AppointmentType['status']) => s === 'scheduled' || s === 'confirmed';",
      '  const upcomingAppointments = appointments',
      '    .filter((a: AppointmentType) => isOpenStatus(a.status) && a.date >= todayStr)',
      '    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));',
      '',
      '  // anteriores: concluidos, cancelados, faltas e os abertos cuja data ja passou',
      '  const pastAppointments = appointments',
      '    .filter((a: AppointmentType) => !isOpenStatus(a.status) || a.date < todayStr)',
      '    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));',
      '',
      '  const handleCancel = (item: AppointmentType) => {',
      '    const start = new Date(`${item.date}T${item.time}:00`);',
      '    const hoursLeft = (start.getTime() - Date.now()) / 3600000;',
      '    const warning = hoursLeft < 24',
      "      ? '\\n\\nFaltam menos de 24 horas. O estabelecimento pode cobrar pelo cancelamento.'",
      "      : '';",
      '    Alert.alert(',
      "      'Cancelar agendamento',",
      '      `${item.serviceName} em ${formatLocalDate(item.date)} às ${item.time}.${warning}`,',
      '      [',
      "        { text: 'Voltar', style: 'cancel' },",
      '        {',
      "          text: 'Cancelar agendamento',",
      "          style: 'destructive',",
      '          onPress: async () => {',
      '            try {',
      '              await cancelAppointment(item.id);',
      '              loadAppointments();',
      '            } catch {',
      '              // cancelAppointment ja mostra o aviso de erro',
      '            }',
      '          },',
      '        },',
      '      ],',
      '    );',
      '  };',
    ),
  },
  {
    name: 'status aguardando confirmacao',
    re: /return 'Agendado';/,
    to: () => "return 'Aguardando confirmação';",
  },
  {
    name: 'profissional no card',
    re: /(<Text style=\{styles\.serviceName\}>\{item\.serviceName\}<\/Text>)/,
    to: (L, eol, m, a) => a + eol +
      '          {item.professionalName ? <Text style={styles.serviceName}>com {item.professionalName}</Text> : null}',
  },
  {
    name: 'preco no card',
    re: /<Text style=\{styles\.price\}>\{`R\$ \$\{item\.price \? item\.price\.toFixed\(2\) : 'N\/A'\}`\}<\/Text>/,
    to: () => "{item.price ? <Text style={styles.price}>{`R$ ${item.price.toFixed(2).replace('.', ',')}`}</Text> : null}",
  },
  {
    name: 'botao cancelar',
    re: /(<Text style=\{styles\.reviewButtonText\}>Avaliar Serviço<\/Text>\r?\n\s*<\/TouchableOpacity>\r?\n\s*\)\})/,
    to: (L, eol, m, a) => a + eol + L(
      '      {!isOwner && isOpenStatus(item.status) && item.date >= todayStr && (',
      '        <TouchableOpacity style={styles.cancelButton} onPress={() => handleCancel(item)}>',
      '          <Text style={styles.cancelButtonText}>Cancelar agendamento</Text>',
      '        </TouchableOpacity>',
      '      )}',
    ),
  },
  {
    name: 'botao agendar servico',
    re: /<TouchableOpacity style=\{styles\.bookButton\}>/,
    to: () => "<TouchableOpacity style={styles.bookButton} onPress={() => navigation.navigate('ClientTabs', { screen: '" + homeTab + "' })}>",
  },
  {
    name: 'estilos do cancelar',
    re: /(  reviewButtonText: \{)/,
    to: (L, eol, m, a) => L(
      '  cancelButton: {',
      '    paddingVertical: 10,',
      "    alignItems: 'center',",
      '    borderTopWidth: 1,',
      '    borderTopColor: colors.lightGray,',
      '  },',
      '  cancelButtonText: {',
      '    color: colors.error,',
      "    fontWeight: 'bold',",
      '    fontSize: 14,',
      '  },',
      a,
    ),
  },
]);

// ---------------------------------------------------------------- BusinessDetailsScreen.tsx
apply('details', [
  {
    name: 'import disponibilidade leve',
    re: /import \{ checkMultipleProfessionalsAvailability \} from '\.\.\/\.\.\/services\/professionalAvailability';/,
    to: () => "import { nextDays, resolveDayWindow } from '../../services/professionalSchedule';",
  },
  {
    name: 'nota recalculada so pelo dono',
    re: /await updateBusinessRating\(businessId\);/,
    to: () => 'if (businessData.ownerId === user?.uid) { await updateBusinessRating(businessId); }',
  },
  {
    name: 'disponibilidade sem centenas de consultas',
    re: /const availabilityMap = await checkMultipleProfessionalsAvailability\(\r?\n\s*professionalsData,\r?\n\s*businessData,\r?\n\s*7,[^\r\n]*\r?\n\s*\);/,
    to: (L) => L(
      '// atende em algum dos proximos 7 dias? (agenda propria, folga e bloqueios, sem consultar o banco)',
      '                const week = nextDays(7);',
      '                const availabilityMap = new Map<string, boolean>();',
      '                professionalsData.forEach((prof: any) => {',
      '                  availabilityMap.set(',
      '                    prof.id,',
      '                    week.some((d) => resolveDayWindow(prof, businessData.workingHours, d) !== null),',
      '                  );',
      '                });',
    ),
  },
  {
    name: 'total real de avaliacoes',
    re: /Avaliações \(\{String\(reviews\.length\)\}\)/,
    to: () => 'Avaliações ({String(business.reviewCount || reviews.length)})',
  },
]);

if (errors.length) {
  console.error('Nada foi alterado. Trechos nao encontrados:');
  errors.forEach((e) => console.error('  - ' + e));
  process.exit(1);
}

const stamp = Date.now();
for (const [k, f] of Object.entries(FILES)) {
  fs.copyFileSync(f, f + '.bak-lotea-' + stamp);
  fs.writeFileSync(f, src[k], 'utf8');
  console.log('[' + f + '] OK');
}
console.log('');
console.log('Aba Inicio do cliente: ' + homeTab);
console.log('Concluido sem erros. Rode npx tsc --noEmit para validar.');
