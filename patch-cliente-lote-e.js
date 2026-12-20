// patch-cliente-lote-e.js
// Pente fino da area do cliente - Lote E (agendar e Meus Agendamentos)
// - datas para agendar: ate 2 meses, com aviso para deslizar
// - confirmacao: linha da promocao com a porcentagem de desconto
// - Meus Agendamentos: pacote em um card so; tocar no card abre os detalhes
// - tela nova de detalhes do agendamento (AppointmentDetails)
// - botao "Agendar Servico" leva para a lista de estabelecimentos
// Uso: node patch-cliente-lote-e.js  (na pasta do projeto)
const fs = require('fs');
const path = require('path');

const P = (...p) => path.join('src', ...p);
const FILES = {
  dateTime: P('features', 'appointment', 'AppointmentDateTimeScreen.tsx'),
  confirm: P('features', 'appointment', 'BookingConfirmationScreen.tsx'),
  list: P('features', 'appointment', 'AppointmentsScreen.tsx'),
  nav: P('navigation', 'AppNavigator.tsx'),
  types: P('types', 'types.ts'),
};
const DETAILS = P('features', 'appointment', 'AppointmentDetailsScreen.tsx');
const DETAILS_SRC = "// src/features/appointment/AppointmentDetailsScreen.tsx\n// Detalhes de um agendamento: data, horario, profissional, valor, status, endereco\n// e acoes (cancelar, como chegar, ligar, avaliar, ver o estabelecimento).\n// Em pacotes, mostra todas as sessoes juntas.\nimport React, { useCallback, useState } from 'react';\nimport {\n  ActivityIndicator,\n  Alert,\n  Linking,\n  ScrollView,\n  StyleSheet,\n  Text,\n  TouchableOpacity,\n  View,\n} from 'react-native';\nimport { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';\nimport Icon from 'react-native-vector-icons/MaterialIcons';\nimport { collection, doc, firebaseDb, getDoc, getDocs, query, where } from '../../config/firebase';\nimport { colors } from '../../constants/colors';\nimport { useAuth } from '../auth/context/AuthContext';\nimport { cancelAppointment } from '../../services/appointments';\nimport { formatLocalDate, toLocalDateString } from '../../utils/localDate';\nimport BusinessThumb from '../../components/BusinessThumb';\n\ntype Appt = Record<string, any> & { id: string };\n\nconst STATUS: Record<string, { label: string; color: string; icon: string }> = {\n  scheduled: { label: 'Aguardando confirma\u00e7\u00e3o', color: colors.warning, icon: 'hourglass-empty' },\n  confirmed: { label: 'Confirmado', color: colors.primary, icon: 'check-circle' },\n  completed: { label: 'Conclu\u00eddo', color: colors.success, icon: 'done-all' },\n  cancelled: { label: 'Cancelado', color: colors.error, icon: 'cancel' },\n  no_show: { label: 'N\u00e3o compareceu', color: colors.error, icon: 'event-busy' },\n};\n\nconst brl = (v: number) => `R$ ${(Number(v) || 0).toFixed(2).replace('.', ',')}`;\nconst isOpen = (s: string) => s === 'scheduled' || s === 'confirmed';\n\nconst AppointmentDetailsScreen: React.FC = () => {\n  const route = useRoute<any>();\n  const navigation = useNavigation<any>();\n  const { user } = useAuth();\n  const appointmentId: string = route.params?.appointmentId || '';\n  const [appt, setAppt] = useState<Appt | null>(null);\n  const [sessions, setSessions] = useState<Appt[]>([]);\n  const [business, setBusiness] = useState<Record<string, any> | null>(null);\n  const [loading, setLoading] = useState(true);\n\n  const load = useCallback(async () => {\n    if (!appointmentId) {\n      setLoading(false);\n      return;\n    }\n    try {\n      const snap = await getDoc(doc(firebaseDb, 'appointments', appointmentId));\n      if (!snap.exists()) {\n        setAppt(null);\n        return;\n      }\n      const a = { id: snap.id, ...(snap.data() || {}) } as Appt;\n      setAppt(a);\n\n      let list: Appt[] = [a];\n      if (a.packageId && user?.uid && a.clientId === user.uid) {\n        try {\n          const qs = await getDocs(query(collection(firebaseDb, 'appointments'),\n            where('clientId', '==', user.uid), where('packageId', '==', a.packageId)));\n          const found = qs.docs.map((d: any) => ({ id: d.id, ...(d.data() || {}) }) as Appt);\n          if (found.length > 0) {\n            list = found;\n          }\n        } catch {\n          // mostra so este agendamento\n        }\n      }\n      list.sort((x, y) => String(x.date + x.time).localeCompare(String(y.date + y.time)));\n      setSessions(list);\n\n      if (a.businessId) {\n        try {\n          const b = await getDoc(doc(firebaseDb, 'businesses', a.businessId));\n          setBusiness(b.exists() ? b.data() || null : null);\n        } catch {\n          setBusiness(null);\n        }\n      }\n    } catch {\n      Alert.alert('Erro', 'N\u00e3o foi poss\u00edvel carregar o agendamento.');\n    } finally {\n      setLoading(false);\n    }\n  }, [appointmentId, user?.uid]);\n\n  useFocusEffect(\n    useCallback(() => {\n      load();\n    }, [load]),\n  );\n\n  const today = toLocalDateString(new Date());\n  const isMine = !!appt && !!user?.uid && appt.clientId === user.uid;\n\n  const handleCancel = (s: Appt) => {\n    const start = new Date(`${s.date}T${s.time}:00`);\n    const hoursLeft = (start.getTime() - Date.now()) / 3600000;\n    const warning = hoursLeft < 24\n      ? '\\n\\nFaltam menos de 24 horas. O estabelecimento pode cobrar pelo cancelamento.'\n      : '';\n    Alert.alert(\n      'Cancelar agendamento',\n      `${s.serviceName || 'Servi\u00e7o'} em ${formatLocalDate(s.date)} \u00e0s ${s.time}.${warning}`,\n      [\n        { text: 'Voltar', style: 'cancel' },\n        {\n          text: 'Cancelar agendamento',\n          style: 'destructive',\n          onPress: async () => {\n            try {\n              await cancelAppointment(s.id);\n              load();\n            } catch {\n              // cancelAppointment ja mostra o aviso de erro\n            }\n          },\n        },\n      ],\n    );\n  };\n\n  if (loading) {\n    return (\n      <View style={[styles.container, styles.center]}>\n        <ActivityIndicator size=\"large\" color={colors.primary} />\n      </View>\n    );\n  }\n\n  if (!appt) {\n    return (\n      <View style={[styles.container, styles.center]}>\n        <Icon name=\"event-busy\" size={56} color={colors.lightText} />\n        <Text style={styles.emptyTitle}>Agendamento n\u00e3o encontrado</Text>\n        <TouchableOpacity style={styles.primaryButton} onPress={() => navigation.goBack()}>\n          <Text style={styles.primaryButtonText}>Voltar</Text>\n        </TouchableOpacity>\n      </View>\n    );\n  }\n\n  const st = STATUS[appt.status] || STATUS.scheduled;\n  const isPackage = sessions.length > 1;\n  const total = sessions.reduce((sum, s) => sum + (s.status === 'cancelled' ? 0 : Number(s.price) || 0), 0);\n  const fullAddress = business\n    ? [\n      [business.address, business.addressNumber].filter(Boolean).join(', '),\n      business.addressComplement,\n      business.neighborhood,\n      business.city,\n    ].filter(Boolean).join(' - ')\n    : '';\n  const lat = business?.location?.latitude;\n  const lng = business?.location?.longitude;\n  const canDirections = (lat && lng) || fullAddress;\n\n  const openDirections = () => {\n    const dest = lat && lng ? `${lat},${lng}` : encodeURIComponent(fullAddress);\n    Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${dest}`).catch(() => undefined);\n  };\n  const callBusiness = () => {\n    if (business?.phone) {\n      Linking.openURL(`tel:${String(business.phone).replace(/[^\\d+]/g, '')}`).catch(() => undefined);\n    }\n  };\n\n  const changed = !!(appt.previousDate || appt.previousTime);\n\n  return (\n    <View style={styles.container}>\n      <View style={styles.header}>\n        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>\n          <Icon name=\"arrow-back\" size={24} color={colors.text} />\n        </TouchableOpacity>\n        <Text style={styles.headerTitle}>{isPackage ? 'Detalhes do pacote' : 'Detalhes do agendamento'}</Text>\n        <View style={styles.headerSpacer} />\n      </View>\n\n      <ScrollView contentContainerStyle={styles.content}>\n        <View style={styles.card}>\n          <View style={styles.businessRow}>\n            <BusinessThumb businessId={appt.businessId} name={appt.businessName} style={styles.thumb} />\n            <View style={styles.flex}>\n              <Text style={styles.businessName}>{appt.businessName}</Text>\n              <Text style={styles.service}>{appt.serviceName}</Text>\n              {appt.professionalName ? <Text style={styles.muted}>com {appt.professionalName}</Text> : null}\n            </View>\n          </View>\n          {!isPackage ? (\n            <View style={[styles.statusPill, { backgroundColor: st.color }]}>\n              <Icon name={st.icon} size={16} color={colors.white} />\n              <Text style={styles.statusText}>{st.label}</Text>\n            </View>\n          ) : null}\n        </View>\n\n        {changed ? (\n          <View style={styles.noticeCard}>\n            <Icon name=\"update\" size={20} color={colors.warning} />\n            <Text style={styles.noticeText}>\n              {`Hor\u00e1rio alterado pelo estabelecimento: de ${appt.previousDate ? formatLocalDate(appt.previousDate) : formatLocalDate(appt.date)} \u00e0s ${appt.previousTime || appt.time} para ${formatLocalDate(appt.date)} \u00e0s ${appt.time}.`}\n            </Text>\n          </View>\n        ) : null}\n\n        <View style={styles.card}>\n          <Text style={styles.sectionTitle}>{isPackage ? `Sess\u00f5es (${sessions.length})` : 'Data e hor\u00e1rio'}</Text>\n          {sessions.map((s, i) => {\n            const sst = STATUS[s.status] || STATUS.scheduled;\n            const canCancel = isMine && isOpen(s.status) && s.date >= today;\n            return (\n              <View key={s.id} style={[styles.sessionRow, i > 0 && styles.sessionDivider]}>\n                <Icon name=\"event\" size={22} color={colors.primary} />\n                <View style={styles.flex}>\n                  <Text style={styles.sessionDate}>\n                    {isPackage ? `Sess\u00e3o ${i + 1}: ` : ''}{formatLocalDate(s.date)} \u00e0s {s.time}\n                  </Text>\n                  <Text style={styles.muted}>{`${parseInt(String(s.duration), 10) || 60} min`}</Text>\n                  {isPackage ? <Text style={[styles.sessionStatus, { color: sst.color }]}>{sst.label}</Text> : null}\n                </View>\n                {canCancel ? (\n                  <TouchableOpacity onPress={() => handleCancel(s)} style={styles.linkButton}>\n                    <Text style={styles.linkDanger}>Cancelar</Text>\n                  </TouchableOpacity>\n                ) : null}\n              </View>\n            );\n          })}\n        </View>\n\n        <View style={styles.card}>\n          <Text style={styles.sectionTitle}>Valor</Text>\n          <View style={styles.rowBetween}>\n            <Text style={styles.muted}>{isPackage ? 'Total do pacote' : 'Total'}</Text>\n            <Text style={styles.total}>{brl(total)}</Text>\n          </View>\n          <Text style={styles.small}>Pagamento no estabelecimento.</Text>\n        </View>\n\n        {business ? (\n          <View style={styles.card}>\n            <Text style={styles.sectionTitle}>Onde fica</Text>\n            <View style={styles.addressRow}>\n              <Icon name=\"location-on\" size={20} color={colors.primary} />\n              <Text style={styles.addressText}>{fullAddress || 'Endere\u00e7o n\u00e3o informado'}</Text>\n            </View>\n            <View style={styles.actionsRow}>\n              {canDirections ? (\n                <TouchableOpacity style={styles.actionButton} onPress={openDirections}>\n                  <Icon name=\"directions\" size={18} color={colors.primary} />\n                  <Text style={styles.actionText}>Como chegar</Text>\n                </TouchableOpacity>\n              ) : null}\n              {business.phone ? (\n                <TouchableOpacity style={styles.actionButton} onPress={callBusiness}>\n                  <Icon name=\"phone\" size={18} color={colors.primary} />\n                  <Text style={styles.actionText}>Ligar</Text>\n                </TouchableOpacity>\n              ) : null}\n            </View>\n          </View>\n        ) : null}\n\n        {isMine && appt.status === 'completed' && !appt.reviewed ? (\n          <TouchableOpacity\n            style={styles.primaryButton}\n            onPress={() => navigation.navigate('Review', {\n              businessId: appt.businessId,\n              businessName: appt.businessName,\n              serviceId: appt.serviceId || null,\n              professionalId: appt.professionalId,\n              professionalName: appt.professionalName,\n              appointmentId: appt.id,\n            })}\n          >\n            <Text style={styles.primaryButtonText}>Avaliar atendimento</Text>\n          </TouchableOpacity>\n        ) : null}\n\n        <TouchableOpacity\n          style={styles.secondaryButton}\n          onPress={() => navigation.navigate('BusinessDetails', { businessId: appt.businessId })}\n        >\n          <Text style={styles.secondaryButtonText}>Ver estabelecimento</Text>\n        </TouchableOpacity>\n\n        {isOpen(appt.status) ? (\n          <Text style={styles.policy}>\n            Cancelamentos com menos de 24 horas de anteced\u00eancia podem ser cobrados pelo estabelecimento.\n          </Text>\n        ) : null}\n      </ScrollView>\n    </View>\n  );\n};\n\nconst styles = StyleSheet.create({\n  container: { flex: 1, backgroundColor: colors.background },\n  center: { alignItems: 'center', justifyContent: 'center', padding: 24 },\n  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1, borderBottomColor: colors.lightGray },\n  headerTitle: { fontSize: 18, fontWeight: 'bold', color: colors.text },\n  headerSpacer: { width: 24 },\n  content: { padding: 16, paddingBottom: 40 },\n  card: { backgroundColor: colors.white, borderRadius: 12, padding: 16, marginBottom: 12, elevation: 2, shadowColor: colors.black, shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.08, shadowRadius: 3 },\n  businessRow: { flexDirection: 'row', alignItems: 'center' },\n  thumb: { width: 56, height: 56, borderRadius: 10, marginRight: 12 },\n  flex: { flex: 1 },\n  businessName: { fontSize: 17, fontWeight: 'bold', color: colors.text },\n  service: { fontSize: 15, color: colors.text, marginTop: 2 },\n  muted: { fontSize: 13, color: colors.lightText, marginTop: 2 },\n  small: { fontSize: 12, color: colors.lightText, marginTop: 6 },\n  statusPill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5, marginTop: 12 },\n  statusText: { color: colors.white, fontWeight: 'bold', fontSize: 13, marginLeft: 6 },\n  noticeCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.white, borderRadius: 12, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: colors.warning },\n  noticeText: { flex: 1, fontSize: 14, color: colors.text, marginLeft: 10 },\n  sectionTitle: { fontSize: 15, fontWeight: 'bold', color: colors.text, marginBottom: 8 },\n  sessionRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },\n  sessionDivider: { borderTopWidth: 1, borderTopColor: colors.lightGray },\n  sessionDate: { fontSize: 16, fontWeight: '600', color: colors.text, marginLeft: 0 },\n  sessionStatus: { fontSize: 13, fontWeight: '600', marginTop: 2 },\n  linkButton: { paddingHorizontal: 8, paddingVertical: 6 },\n  linkDanger: { color: colors.error, fontWeight: 'bold', fontSize: 14 },\n  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },\n  total: { fontSize: 18, fontWeight: 'bold', color: colors.primary },\n  addressRow: { flexDirection: 'row', alignItems: 'flex-start' },\n  addressText: { flex: 1, fontSize: 14, color: colors.text, marginLeft: 8 },\n  actionsRow: { flexDirection: 'row', marginTop: 12 },\n  actionButton: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.primary, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, marginRight: 10 },\n  actionText: { color: colors.primary, fontWeight: '600', marginLeft: 6 },\n  primaryButton: { backgroundColor: colors.primary, borderRadius: 10, paddingVertical: 14, alignItems: 'center', marginBottom: 10 },\n  primaryButtonText: { color: colors.white, fontWeight: 'bold', fontSize: 15 },\n  secondaryButton: { borderWidth: 1, borderColor: colors.primary, borderRadius: 10, paddingVertical: 13, alignItems: 'center', marginBottom: 10 },\n  secondaryButtonText: { color: colors.primary, fontWeight: 'bold', fontSize: 15 },\n  policy: { fontSize: 12, color: colors.lightText, textAlign: 'center', marginTop: 6 },\n  emptyTitle: { fontSize: 16, fontWeight: 'bold', color: colors.text, marginTop: 12, marginBottom: 16 },\n});\n\nexport default AppointmentDetailsScreen;\n";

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
if (src.types.includes('AppointmentDetails:') && src.list.includes('groupByPackage')) {
  console.log('Lote E ja aplicado, nada a fazer.');
  process.exit(0);
}
if (!src.list.includes('handleCancel')) {
  console.error('ERRO: aplique antes o patch-cliente-lote-a.js.');
  process.exit(1);
}

const errors = [];
const apply = (key, steps) => {
  let s = src[key];
  const eol = s.includes('\r\n') ? '\r\n' : '\n';
  const L = (...lines) => lines.join(eol);
  for (const st of steps) {
    const want = st.count || 1;
    const all = s.match(new RegExp(st.re.source, 'g'));
    const n = all ? all.length : 0;
    if (n !== want) {
      errors.push('[' + FILES[key] + '] ' + st.name + ': trecho encontrado ' + n + ' vez(es)');
      continue;
    }
    const re = want > 1 ? new RegExp(st.re.source, 'g') : st.re;
    s = s.replace(re, (...m) => st.to(L, eol, ...m));
  }
  src[key] = s;
};

// ---------------------------------------------------------------- AppointmentDateTimeScreen.tsx
apply('dateTime', [
  {
    name: 'datas ate 2 meses',
    re: /for \(let i = 0; i < 30; i\+\+\) \{/,
    to: () => 'for (let i = 0; i < 60; i++) {',
  },
  {
    name: 'aviso para deslizar as datas',
    re: /(            \)\)\}\r?\n          <\/ScrollView>)(\r?\n        <\/View>\r?\n\r?\n        \{selectedDate && \()/,
    to: (L, eol, m, a, b) => a + eol +
      '          <Text style={styles.scrollHint}>Deslize para o lado para ver mais datas (até 2 meses)</Text>' + b,
  },
  {
    name: 'estilo do aviso',
    re: /(  dayOffCard: \{)/,
    to: (L, eol, m, a) => L('  scrollHint: {', '    fontSize: 12,', '    color: colors.lightText,', '    marginTop: 6,', '  },', a),
  },
]);

// ---------------------------------------------------------------- BookingConfirmationScreen.tsx
apply('confirm', [
  {
    name: 'porcentagem da promocao',
    re: /(  const durationMin = parseDurationMin\(serviceData\?\.duration\);)/,
    to: (L, eol, m, a) => L(
      a,
      '  const promoPct = hasPromo && serviceData',
      '    ? (Number((serviceData as any).discountPercentage) > 0',
      '      ? Math.round(Number((serviceData as any).discountPercentage))',
      '      : Math.round((1 - unitPrice / serviceData.price) * 100))',
      '    : 0;',
    ),
  },
  {
    name: 'linha da promocao no resumo',
    re: /(<Text style=\{styles\.paymentValue\}>\{hasPromo \?[^\r\n]*\r?\n\s*<\/View>)/,
    to: (L, eol, m, a) => a + eol + L(
      '          {hasPromo ? (',
      '            <View style={styles.paymentRow}>',
      '              <Text style={styles.promoLabel}>{`Promoção: ${promoPct}% de desconto`}</Text>',
      '              <Text style={styles.promoValue}>{`- ${brl(serviceData.price - unitPrice)}`}</Text>',
      '            </View>',
      '          ) : null}',
    ),
  },
  {
    name: 'estilos da promocao',
    re: /(  priceOriginal: \{)/,
    to: (L, eol, m, a) => L(
      '  promoLabel: {',
      '    fontSize: 14,',
      '    color: colors.success,',
      "    fontWeight: '600',",
      '  },',
      '  promoValue: {',
      '    fontSize: 14,',
      '    color: colors.success,',
      "    fontWeight: '600',",
      '  },',
      a,
    ),
  },
]);

// ---------------------------------------------------------------- AppointmentsScreen.tsx
apply('list', [
  {
    name: 'card com pacote e detalhes',
    re: /  const renderAppointmentItem = \(\{ item \}: \{ item: AppointmentType \}\) => \([\s\S]*?\r?\n  \);(\r?\n\r?\n  \/\/ Show loading screen)/,
    to: (L, eol, m, tail) => L(
      '  // pacotes: as sessoes do mesmo pacote viram um card so',
      '  type AppointmentGroup = { key: string; main: AppointmentType; sessions: AppointmentType[] };',
      '  const groupByPackage = (list: AppointmentType[]): AppointmentGroup[] => {',
      '    const out: AppointmentGroup[] = [];',
      '    const byPkg: Record<string, AppointmentGroup> = {};',
      '    list.forEach((a) => {',
      '      const pid = (a as any).packageId as string | undefined;',
      '      if (pid) {',
      '        if (!byPkg[pid]) {',
      "          byPkg[pid] = { key: 'pkg_' + pid, main: a, sessions: [] };",
      '          out.push(byPkg[pid]);',
      '        }',
      '        byPkg[pid].sessions.push(a);',
      '      } else {',
      '        out.push({ key: a.id, main: a, sessions: [a] });',
      '      }',
      '    });',
      '    out.forEach((g) => g.sessions.sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time)));',
      '    return out;',
      '  };',
      '  const upcomingGroups = groupByPackage(upcomingAppointments);',
      '  const pastGroups = groupByPackage(pastAppointments);',
      '',
      "  const openDetails = (item: AppointmentType) => navigation.navigate('AppointmentDetails', { appointmentId: item.id });",
      '',
      '  const renderAppointmentItem = ({ item: group }: { item: AppointmentGroup }) => {',
      '    const item = group.main;',
      '    const isPackage = group.sessions.length > 1;',
      '    const packageTotal = group.sessions.reduce((sum, s) => sum + (Number(s.price) || 0), 0);',
      '    return (',
      '    <View style={styles.appointmentCardContainer}>',
      '      <TouchableOpacity',
      '        style={styles.appointmentCard}',
      '        onPress={() => openDetails(item)}',
      '      >',
      '        <BusinessThumb businessId={item.businessId} name={item.businessName} style={styles.appointmentImage} />',
      '        <View style={styles.appointmentInfo}>',
      '          <Text style={styles.businessName}>{item.businessName}</Text>',
      '          <Text style={styles.serviceName}>{item.serviceName}</Text>',
      '          {item.professionalName ? <Text style={styles.serviceName}>com {item.professionalName}</Text> : null}',
      '          {isOwner && item.clientName && (',
      '            <Text style={styles.clientName}>Cliente: {item.clientName}</Text>',
      '          )}',
      '          {isPackage ? (',
      '            <View style={styles.packageBox}>',
      '              <Text style={styles.packageTitle}>{`Pacote: ${group.sessions.length} sessões`}</Text>',
      '              {group.sessions.map((s, i) => (',
      '                <Text key={s.id} style={styles.packageLine}>',
      '                  {`Sessão ${i + 1}: ${formatLocalDate(s.date)} às ${s.time}  `}',
      '                  <Text style={{ color: getStatusColor(s.status) }}>{getStatusText(s.status)}</Text>',
      '                </Text>',
      '              ))}',
      '            </View>',
      '          ) : (',
      '            <View style={styles.appointmentDetails}>',
      '              <Text style={styles.dateTime}>{`${formatLocalDate(item.date)} às ${item.time}`}</Text>',
      '              <Text style={[styles.status, { color: getStatusColor(item.status) }]}>',
      '                {getStatusText(item.status)}',
      '              </Text>',
      '            </View>',
      '          )}',
      "          {(isPackage ? packageTotal : item.price) ? <Text style={styles.price}>{`R$ ${(isPackage ? packageTotal : item.price).toFixed(2).replace('.', ',')}`}</Text> : null}",
      '          <Text style={styles.detailsHint}>Toque para ver os detalhes</Text>',
      '        </View>',
      '      </TouchableOpacity>',
      '      {!isPackage && item.status === \'completed\' && !isOwner && !(item as any).reviewed && (',
      '        <TouchableOpacity',
      '          style={styles.reviewButton}',
      "          onPress={() => navigation.navigate('Review', {",
      '            businessId: item.businessId,',
      '            businessName: item.businessName,',
      '            serviceId: item.serviceId,',
      '            professionalId: item.professionalId,',
      '            professionalName: item.professionalName,',
      '            appointmentId: item.id,',
      '          })}',
      '        >',
      '          <Text style={styles.reviewButtonText}>Avaliar Serviço</Text>',
      '        </TouchableOpacity>',
      '      )}',
      '      {!isPackage && !isOwner && isOpenStatus(item.status) && item.date >= todayStr && (',
      '        <TouchableOpacity style={styles.cancelButton} onPress={() => handleCancel(item)}>',
      '          <Text style={styles.cancelButtonText}>Cancelar agendamento</Text>',
      '        </TouchableOpacity>',
      '      )}',
      '    </View>',
      '    );',
      '  };',
    ) + tail,
  },
  {
    name: 'lista dos proximos agrupada',
    re: /data=\{upcomingAppointments\}(\r?\n\s*renderItem=\{renderAppointmentItem\}\r?\n\s*)keyExtractor=\{\(item\) => item\.id\}/,
    to: (L, eol, m, a) => 'data={upcomingGroups}' + a + 'keyExtractor={(g) => g.key}',
  },
  {
    name: 'lista dos anteriores agrupada',
    re: /data=\{pastAppointments\}(\r?\n\s*renderItem=\{renderAppointmentItem\}\r?\n\s*)keyExtractor=\{\(item\) => item\.id\}/,
    to: (L, eol, m, a) => 'data={pastGroups}' + a + 'keyExtractor={(g) => g.key}',
  },
  {
    name: 'botao agendar servico',
    re: /navigation\.navigate\('ClientTabs', \{ screen: '[^']*' \}\)/,
    to: () => "navigation.navigate('HomeStack', { screen: 'Home' })",
  },
  {
    name: 'estilos do pacote',
    re: /(  cancelButton: \{)/,
    to: (L, eol, m, a) => L(
      '  packageBox: {',
      '    marginTop: 6,',
      '    paddingTop: 6,',
      '    borderTopWidth: 1,',
      '    borderTopColor: colors.lightGray,',
      '  },',
      '  packageTitle: {',
      '    fontSize: 13,',
      "    fontWeight: 'bold',",
      '    color: colors.text,',
      '    marginBottom: 2,',
      '  },',
      '  packageLine: {',
      '    fontSize: 13,',
      '    color: colors.text,',
      '    marginTop: 2,',
      '  },',
      '  detailsHint: {',
      '    fontSize: 11,',
      '    color: colors.lightText,',
      '    marginTop: 4,',
      '  },',
      a,
    ),
  },
]);

// ---------------------------------------------------------------- AppNavigator.tsx
apply('nav', [
  {
    name: 'import da tela de detalhes',
    re: /(import BookingConfirmationScreen from '\.\.\/features\/appointment\/BookingConfirmationScreen';)/,
    to: (L, eol, m, a) => L(a, "import AppointmentDetailsScreen from '../features/appointment/AppointmentDetailsScreen';"),
  },
  {
    name: 'rota de detalhes (dono e cliente)',
    count: 2,
    re: /([ \t]*)(<Stack\.Screen name="BookingConfirmation" component=\{BookingConfirmationScreen\} \/>)/,
    to: (L, eol, m, ind, a) => ind + a + eol + ind + '<Stack.Screen name="AppointmentDetails" component={AppointmentDetailsScreen} />',
  },
]);

// ---------------------------------------------------------------- types.ts
apply('types', [
  {
    name: 'tipo da rota de detalhes',
    re: /(  Favorites: undefined;[^\r\n]*)/,
    to: (L, eol, m, a) => L(a, '  AppointmentDetails: { appointmentId: string }; // Detalhes do agendamento'),
  },
]);

if (errors.length) {
  console.error('Nada foi alterado. Trechos nao encontrados:');
  errors.forEach((e) => console.error('  - ' + e));
  process.exit(1);
}
const stamp = Date.now();
for (const [k, f] of Object.entries(FILES)) {
  fs.copyFileSync(f, f + '.bak-lotee-' + stamp);
  fs.writeFileSync(f, src[k], 'utf8');
  console.log('[' + f + '] OK');
}
if (fs.existsSync(DETAILS)) {
  fs.copyFileSync(DETAILS, DETAILS + '.bak-lotee-' + stamp);
}
fs.writeFileSync(DETAILS, DETAILS_SRC.replace(/\n/g, '\r\n'), 'utf8');
console.log('[' + DETAILS + '] OK (tela nova)');
console.log('');
console.log('Concluido sem erros. Rode npx tsc --noEmit para validar.');
