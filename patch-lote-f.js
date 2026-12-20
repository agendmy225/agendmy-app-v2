// patch-lote-f.js
// Pente fino da area do cliente - Lote F (notificacoes)
// - servidor: quando o estabelecimento confirma, remarca, conclui ou cancela, o agendamento
//   fica como "novo" para o cliente; remarcacao manda aviso na hora e guarda o horario antigo
// - regras: o cliente pode marcar a novidade como vista e informar que ele mesmo cancelou
// - app: numero na aba Agendamentos, faixa "Novo" no card, novidade some ao abrir os detalhes
// Uso: node patch-lote-f.js  (na pasta do projeto)
const fs = require('fs');
const path = require('path');

const FN = path.join('functions-agendamentos', 'index.js');
const RULES = 'firestore.rules';
const NAV = path.join('src', 'navigation', 'AppNavigator.tsx');
const LIST = path.join('src', 'features', 'appointment', 'AppointmentsScreen.tsx');
const DETAILS = path.join('src', 'features', 'appointment', 'AppointmentDetailsScreen.tsx');
const APPTS = path.join('src', 'services', 'appointments.ts');
const HOOK = path.join('src', 'hooks', 'useClientUnreadCount.ts');
const INDEX_JS = "// Cloud Functions do AgendMy - agendamentos (codebase \"agendamentos\").\n//   - horariosLivres: calcula os horarios livres de um profissional num dia,\n//     sem o app precisar ler os agendamentos de outras pessoas\n//   - criarAgendamento: grava o agendamento do cliente com trava contra horario\n//     duplo; preco, duracao e nomes vem do banco, nao do aparelho\n// Ficam separadas das outras funcoes (Python e comunicados), sem afeta-las.\nconst { onCall, HttpsError } = require('firebase-functions/v2/https');\nconst { onDocumentUpdated } = require('firebase-functions/v2/firestore');\nconst admin = require('firebase-admin');\n\nadmin.initializeApp();\nconst db = admin.firestore();\n\nconst REGION = 'southamerica-east1';\nconst TZ = 'America/Sao_Paulo';\nconst DAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];\nconst OPEN = ['scheduled', 'confirmed'];\nconst MAX_DAYS_AHEAD = 180;\n\n// ---------- utilitarios ----------\nconst isDate = (s) => typeof s === 'string' && /^\\d{4}-\\d{2}-\\d{2}$/.test(s);\nconst isTime = (s) => typeof s === 'string' && /^([01]\\d|2[0-3]):[0-5]\\d$/.test(s);\nconst isId = (s) => typeof s === 'string' && s.length > 0 && s.length < 200 && !s.includes('/');\n\nconst toMinutes = (t) => {\n  const [h, m] = String(t || '0:0').split(':').map(Number);\n  return (h || 0) * 60 + (m || 0);\n};\nconst toTime = (min) =>\n  String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');\n\n// mesma regra do app: 60, \"60\", \"60 min\", \"1h\", \"1 hora\", \"1h30\", \"1:30\"\nconst parseDurationMin = (d, fallback = 60) => {\n  if (typeof d === 'number') {\n    return d > 0 ? Math.round(d) : fallback;\n  }\n  const s = String(d || '').toLowerCase().trim();\n  if (!s) {\n    return fallback;\n  }\n  const hm = s.match(/^(\\d+):(\\d{2})$/);\n  if (hm) {\n    return parseInt(hm[1], 10) * 60 + parseInt(hm[2], 10) || fallback;\n  }\n  const h = s.match(/^(\\d+(?:[.,]\\d+)?)\\s*h(?:ora)?s?\\s*(\\d+)?/);\n  if (h) {\n    const total = Math.round(parseFloat(h[1].replace(',', '.')) * 60) + (h[2] ? parseInt(h[2], 10) : 0);\n    return total > 0 ? total : fallback;\n  }\n  const n = s.match(/(\\d+)/);\n  return n && parseInt(n[1], 10) > 0 ? parseInt(n[1], 10) : fallback;\n};\n\n// data e hora atuais no horario de Brasilia (o servidor roda em UTC)\nconst nowInBrazil = () => {\n  const parts = new Intl.DateTimeFormat('en-CA', {\n    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',\n    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',\n  }).formatToParts(new Date());\n  const get = (t) => (parts.find((p) => p.type === t) || {}).value;\n  return {\n    date: get('year') + '-' + get('month') + '-' + get('day'),\n    minutes: parseInt(get('hour'), 10) * 60 + parseInt(get('minute'), 10),\n  };\n};\n\nconst weekdayKey = (date) => {\n  const [y, m, d] = date.split('-').map(Number);\n  return DAY_KEYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];\n};\n\nconst daysBetween = (a, b) => {\n  const [y1, m1, d1] = a.split('-').map(Number);\n  const [y2, m2, d2] = b.split('-').map(Number);\n  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);\n};\n\nconst formatBr = (date) => {\n  const [, m, d] = date.split('-');\n  return d + '/' + m;\n};\n\n// horario do estabelecimento num dia ({ open, start, end })\nconst businessDayWindow = (wh, dayKey) => {\n  const d = wh && wh[dayKey];\n  if (!d || d.open === false || !d.start || !d.end) {\n    return null;\n  }\n  return { start: d.start, end: d.end };\n};\n\n// janela de trabalho do profissional numa data (null = nao atende) - igual ao app\nconst resolveDayWindow = (prof, wh, date) => {\n  if (Array.isArray(prof && prof.blockedDates) && prof.blockedDates.includes(date)) {\n    return null;\n  }\n  const dayKey = weekdayKey(date);\n  const schedule = prof && prof.schedule;\n  if (schedule && Object.prototype.hasOwnProperty.call(schedule, dayKey)) {\n    const s = schedule[dayKey];\n    if (!s || !s.start || !s.end) {\n      return null;\n    }\n    return { start: s.start, end: s.end, breakStart: s.breakStart, breakEnd: s.breakEnd };\n  }\n  return businessDayWindow(wh, dayKey);\n};\n\n// horarios livres: duracao, intervalo, ocupados e horarios que ja passaram\nconst computeFreeSlots = ({ prof, wh, date, durationMin, busy, stepMin }) => {\n  const now = nowInBrazil();\n  if (date < now.date || daysBetween(now.date, date) > MAX_DAYS_AHEAD) {\n    return [];\n  }\n  const w = resolveDayWindow(prof, wh, date);\n  if (!w) {\n    return [];\n  }\n  const step = stepMin > 0 ? stepMin : 30;\n  const duration = durationMin > 0 ? durationMin : 60;\n  const isToday = date === now.date;\n  const out = [];\n  for (let m = toMinutes(w.start); m + duration <= toMinutes(w.end); m += step) {\n    if (isToday && m <= now.minutes) {\n      continue;\n    }\n    const e = m + duration;\n    if (w.breakStart && w.breakEnd && m < toMinutes(w.breakEnd) && e > toMinutes(w.breakStart)) {\n      continue;\n    }\n    if (busy.some(([s, f]) => m < f && e > s)) {\n      continue;\n    }\n    out.push(toTime(m));\n  }\n  return out;\n};\n\nconst busyFromDocs = (docs, ignoreId) =>\n  docs\n    .filter((d) => d.id !== ignoreId && OPEN.includes((d.data() || {}).status))\n    .map((d) => {\n      const a = d.data() || {};\n      const s = toMinutes(a.time);\n      return [s, s + parseDurationMin(a.duration)];\n    });\n\nconst appointmentsOfDay = (professionalId, date) =>\n  db.collection('appointments')\n    .where('professionalId', '==', professionalId)\n    .where('date', '==', date);\n\nconst loadProfessionalAndHours = async (professionalId) => {\n  const profSnap = await db.collection('professionals').doc(professionalId).get();\n  if (!profSnap.exists) {\n    throw new HttpsError('not-found', 'Profissional n\u00e3o encontrado.');\n  }\n  const prof = profSnap.data() || {};\n  let wh = {};\n  if (prof.businessId) {\n    const bizSnap = await db.collection('businesses').doc(prof.businessId).get();\n    wh = (bizSnap.exists && (bizSnap.data() || {}).workingHours) || {};\n  }\n  return { prof, wh };\n};\n\n// ---------- horarios livres ----------\nexports.horariosLivres = onCall({ region: REGION }, async (req) => {\n  console.log('horariosLivres chamada', JSON.stringify({ logado: !!req.auth, dados: req.data || null }));\n  if (!req.auth) {\n    throw new HttpsError('unauthenticated', 'Fa\u00e7a login para ver os hor\u00e1rios.');\n  }\n  const data = req.data || {};\n  const professionalId = data.professionalId;\n  const date = data.date;\n  if (!isId(professionalId) || !isDate(date)) {\n    throw new HttpsError('invalid-argument', 'Profissional ou data inv\u00e1lidos.');\n  }\n  const durationMin = Math.min(Math.max(parseDurationMin(data.durationMin), 5), 720);\n  const stepMin = [15, 30, 60].includes(Number(data.stepMin)) ? Number(data.stepMin) : 30;\n  const ignoreId = isId(data.ignoreAppointmentId) ? data.ignoreAppointmentId : null;\n\n  const { prof, wh } = await loadProfessionalAndHours(professionalId);\n  const snap = await appointmentsOfDay(professionalId, date).get();\n  const slots = computeFreeSlots({\n    prof, wh, date, durationMin, stepMin,\n    busy: busyFromDocs(snap.docs, ignoreId),\n  });\n  console.log('horariosLivres', JSON.stringify({\n    uid: req.auth.uid, professionalId: professionalId, date: date,\n    durationMin: durationMin, livres: slots.length,\n  }));\n  return { slots };\n});\n\n// ---------- criar agendamento do cliente ----------\nexports.criarAgendamento = onCall({ region: REGION }, async (req) => {\n  console.log('criarAgendamento chamada', JSON.stringify({ logado: !!req.auth }));\n  if (!req.auth) {\n    throw new HttpsError('unauthenticated', 'Fa\u00e7a login para agendar.');\n  }\n  const uid = req.auth.uid;\n  const data = req.data || {};\n  const { businessId, serviceId, professionalId } = data;\n  const sessions = Array.isArray(data.sessions) ? data.sessions : [];\n\n  if (!isId(businessId) || !isId(serviceId) || !isId(professionalId)) {\n    throw new HttpsError('invalid-argument', 'Dados do agendamento inv\u00e1lidos.');\n  }\n  if (sessions.length < 1 || sessions.length > 30 ||\n      sessions.some((s) => !s || !isDate(s.date) || !isTime(s.time))) {\n    throw new HttpsError('invalid-argument', 'Escolha a data e o hor\u00e1rio do agendamento.');\n  }\n\n  const [bizSnap, svcSnap, profSnap, userSnap] = await Promise.all([\n    db.collection('businesses').doc(businessId).get(),\n    db.collection('businesses').doc(businessId).collection('services').doc(serviceId).get(),\n    db.collection('professionals').doc(professionalId).get(),\n    db.collection('users').doc(uid).get(),\n  ]);\n\n  if (!bizSnap.exists) {\n    throw new HttpsError('not-found', 'Estabelecimento n\u00e3o encontrado.');\n  }\n  const biz = bizSnap.data() || {};\n  if (biz.active === false || biz.suspendedForPayment === true) {\n    throw new HttpsError('failed-precondition', 'Este estabelecimento n\u00e3o est\u00e1 recebendo agendamentos no momento.');\n  }\n  if (!svcSnap.exists || (svcSnap.data() || {}).active === false) {\n    throw new HttpsError('failed-precondition', 'Este servi\u00e7o n\u00e3o est\u00e1 mais dispon\u00edvel.');\n  }\n  const svc = svcSnap.data() || {};\n  if (!profSnap.exists) {\n    throw new HttpsError('not-found', 'Profissional n\u00e3o encontrado.');\n  }\n  const prof = profSnap.data() || {};\n  if (prof.businessId !== businessId || prof.active === false) {\n    throw new HttpsError('failed-precondition', 'Este profissional n\u00e3o est\u00e1 dispon\u00edvel.');\n  }\n  if (Array.isArray(prof.services) && prof.services.length > 0 && !prof.services.includes(serviceId)) {\n    throw new HttpsError('failed-precondition', 'Este profissional n\u00e3o realiza esse servi\u00e7o.');\n  }\n\n  const required = Number(svc.numSessions) > 1 ? Number(svc.numSessions) : 1;\n  if (sessions.length !== required) {\n    throw new HttpsError('invalid-argument',\n      required > 1 ? 'Escolha ' + required + ' hor\u00e1rios para este pacote.' : 'Escolha um hor\u00e1rio.');\n  }\n\n  const duration = parseDurationMin(svc.duration);\n  // sessoes do mesmo pacote nao podem se sobrepor\n  for (let i = 0; i < sessions.length; i++) {\n    for (let j = i + 1; j < sessions.length; j++) {\n      const a = sessions[i];\n      const b = sessions[j];\n      if (a.date === b.date && Math.abs(toMinutes(a.time) - toMinutes(b.time)) < duration) {\n        throw new HttpsError('invalid-argument', 'Duas sess\u00f5es do pacote est\u00e3o no mesmo hor\u00e1rio.');\n      }\n    }\n  }\n\n  const promo = svc.isPromotionActive && Number(svc.promotionalPrice) > 0 ? Number(svc.promotionalPrice) : 0;\n  const fullPrice = promo || Number(svc.price) || 0;\n  const perSession = Math.round((fullPrice / sessions.length) * 100) / 100;\n\n  const user = userSnap.exists ? userSnap.data() || {} : {};\n  const email = (req.auth.token && req.auth.token.email) || user.email || '';\n  const clientName = user.name || user.displayName || (req.auth.token && req.auth.token.name) ||\n    (email ? email.split('@')[0] : '') || 'Cliente';\n\n  const wh = biz.workingHours || {};\n  const dates = Array.from(new Set(sessions.map((s) => s.date)));\n  const packageId = sessions.length > 1 ? db.collection('appointments').doc().id : null;\n\n  const ids = await db.runTransaction(async (tx) => {\n    // trava por profissional e dia: dois agendamentos no mesmo dia passam um de cada vez\n    const lockRefs = dates.map((d) => db.collection('slotLocks').doc(professionalId + '_' + d));\n    await tx.getAll(...lockRefs);\n\n    const busyByDate = {};\n    for (const d of dates) {\n      const snap = await tx.get(appointmentsOfDay(professionalId, d));\n      busyByDate[d] = busyFromDocs(snap.docs, null);\n    }\n\n    for (const s of sessions) {\n      const free = computeFreeSlots({\n        prof, wh, date: s.date, durationMin: duration, stepMin: 30, busy: busyByDate[s.date],\n      });\n      if (!free.includes(s.time)) {\n        throw new HttpsError('already-exists',\n          'O hor\u00e1rio das ' + s.time + ' em ' + formatBr(s.date) + ' n\u00e3o est\u00e1 mais dispon\u00edvel. Escolha outro hor\u00e1rio.');\n      }\n    }\n\n    const now = admin.firestore.FieldValue.serverTimestamp();\n    lockRefs.forEach((r) => tx.set(r, { professionalId: professionalId, updatedAt: now }, { merge: true }));\n\n    const created = [];\n    for (const s of sessions) {\n      const ref = db.collection('appointments').doc();\n      created.push(ref.id);\n      const appt = {\n        businessId: businessId,\n        businessName: biz.name || 'Estabelecimento',\n        serviceId: serviceId,\n        serviceName: svc.name || 'Servi\u00e7o',\n        professionalId: professionalId,\n        professionalName: prof.name || 'Profissional',\n        clientId: uid,\n        clientEmail: email,\n        clientName: clientName,\n        clientPhone: user.phone || '',\n        date: s.date,\n        time: s.time,\n        price: perSession,\n        duration: String(duration),\n        status: 'scheduled',\n        notes: '',\n        reminderSent: false,\n        createdBy: 'client',\n        createdAt: now,\n        updatedAt: now,\n      };\n      if (packageId) {\n        appt.packageId = packageId;\n      }\n      tx.set(ref, appt);\n    }\n    return created;\n  });\n\n  console.log('criarAgendamento', JSON.stringify({ uid: uid, professionalId: professionalId, ids: ids }));\n  return { ids: ids };\n});\n\n// ---------- avisos ao cliente quando o agendamento muda ----------\nconst NOTICE_TYPES = ['confirmed', 'cancelled', 'completed', 'no_show'];\nconst INVALID_TOKEN_CODES = [\n  'messaging/registration-token-not-registered',\n  'messaging/invalid-registration-token',\n];\n\nconst pushToUser = async (uid, title, body, data) => {\n  try {\n    const snap = await db.collection('users').doc(uid).collection('tokens').get();\n    const entries = snap.docs\n      .map((d) => ({ token: d.get('token') || d.id, ref: d.ref }))\n      .filter((e) => !!e.token);\n    if (!entries.length) {\n      return;\n    }\n    const res = await admin.messaging().sendEachForMulticast({\n      tokens: entries.map((e) => e.token),\n      notification: { title: title, body: body },\n      data: data || {},\n      android: { priority: 'high', notification: { channelId: 'default', sound: 'default' } },\n    });\n    await Promise.all(res.responses.map((r, i) =>\n      (!r.success && r.error && INVALID_TOKEN_CODES.includes(r.error.code)\n        ? entries[i].ref.delete().catch(() => null)\n        : null)));\n  } catch (err) {\n    console.error('pushToUser', uid, err);\n  }\n};\n\nexports.avisosAgendamento = onDocumentUpdated({ document: 'appointments/{id}', region: REGION }, async (event) => {\n  const before = (event.data && event.data.before && event.data.before.data()) || {};\n  const after = (event.data && event.data.after && event.data.after.data()) || {};\n  const statusChanged = before.status !== after.status;\n  const timeChanged = before.date !== after.date || before.time !== after.time;\n  // so interessa mudanca de status ou de horario (as gravacoes desta funcao nao mexem nisso)\n  if (!statusChanged && !timeChanged) {\n    return;\n  }\n  // encaixe feito pelo profissional: o \"cliente\" e o proprio profissional\n  if (!after.clientId || after.createdBy === 'professional') {\n    return;\n  }\n  // o proprio cliente cancelou: nao precisa avisar ele\n  if (statusChanged && after.status === 'cancelled' && after.cancelledBy === 'client' && !timeChanged) {\n    return;\n  }\n  const type = timeChanged ? 'rescheduled' : after.status;\n  if (!timeChanged && !NOTICE_TYPES.includes(type)) {\n    return;\n  }\n\n  const now = admin.firestore.FieldValue.serverTimestamp();\n  const update = { clientUnread: true, clientNotice: { type: type, at: now } };\n  if (timeChanged) {\n    update.previousDate = before.date || null;\n    update.previousTime = before.time || null;\n    update.rescheduledAt = now;\n  }\n  await event.data.after.ref.update(update);\n  console.log('avisosAgendamento', JSON.stringify({ id: event.params.id, type: type }));\n\n  if (timeChanged) {\n    await pushToUser(\n      after.clientId,\n      'Hor\u00e1rio alterado',\n      'Seu agendamento em ' + (after.businessName || 'o estabelecimento') + ' foi remarcado para ' +\n        formatBr(after.date) + ' \u00e0s ' + after.time + '.',\n      { appointmentId: event.params.id, screen: 'Appointments', type: 'rescheduled' },\n    );\n  }\n});\n";
const HOOK_SRC = "// src/hooks/useClientUnreadCount.ts\n// Quantos agendamentos do cliente tem novidade (confirmado, remarcado, cancelado...)\n// que ele ainda nao abriu. Usado no numero da aba Agendamentos.\nimport { useEffect, useState } from 'react';\nimport { collection, onSnapshot, query, where } from '@react-native-firebase/firestore';\nimport { firebaseDb } from '../config/firebase';\n\nexport const useClientUnreadCount = (uid?: string | null): number => {\n  const [count, setCount] = useState(0);\n\n  useEffect(() => {\n    if (!uid) {\n      setCount(0);\n      return;\n    }\n    const q = query(\n      collection(firebaseDb, 'appointments'),\n      where('clientId', '==', uid),\n      where('clientUnread', '==', true),\n    );\n    return onSnapshot(\n      q,\n      (snap: { size: number }) => setCount(snap.size),\n      () => setCount(0),\n    );\n  }, [uid]);\n\n  return count;\n};\n\nexport default useClientUnreadCount;\n";

for (const f of [FN, RULES, NAV, LIST, DETAILS, APPTS]) {
  if (!fs.existsSync(f)) {
    console.error('ERRO: arquivo nao encontrado: ' + f + '  (rode na pasta C:\\agendmy\\agendmy-app-v2)');
    process.exit(1);
  }
}
if (!fs.readFileSync(LIST, 'utf8').includes('groupByPackage')) {
  console.error('ERRO: aplique antes o patch-cliente-lote-e.js.');
  process.exit(1);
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

// ---------------------------------------------------------------- funcao do servidor
let fnChanged = false;
{
  const cur = fs.readFileSync(FN, 'utf8');
  if (!cur.includes('avisosAgendamento')) {
    if (!cur.includes('criarAgendamento')) {
      errors.push('[' + FN + '] nao e o arquivo das funcoes de agendamento');
    } else {
      out[FN] = INDEX_JS.replace(/\n/g, cur.includes('\r\n') ? '\r\n' : '\n');
      fnChanged = true;
    }
  }
}

// ---------------------------------------------------------------- firestore.rules
apply(RULES, [
  {
    name: 'cliente marca novidade como vista e informa que cancelou',
    skipIf: 'clientUnread',
    re: /(\r?\n)([ \t]*)request\.resource\.data\.diff\(resource\.data\)\.affectedKeys\(\)\.hasOnly\(\['status', 'reviewed', 'updatedAt'\]\) &&/,
    to: (L, eol, m, nl, ind) => nl + L(
      ind + "request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status', 'reviewed', 'updatedAt', 'clientUnread', 'cancelledBy']) &&",
      ind + "(!request.resource.data.diff(resource.data).affectedKeys().hasAny(['clientUnread']) || request.resource.data.clientUnread == false) &&",
      ind + "(!request.resource.data.diff(resource.data).affectedKeys().hasAny(['cancelledBy']) || request.resource.data.cancelledBy == 'client') &&",
    ),
  },
]);

// ---------------------------------------------------------------- AppNavigator.tsx
apply(NAV, [
  {
    name: 'import do contador',
    skipIf: 'useClientUnreadCount',
    re: /(import \{ useAuth \} from '\.\.\/features\/auth\/context\/AuthContext';)/,
    to: (L, eol, m, a) => L(a, "import { useClientUnreadCount } from '../hooks/useClientUnreadCount';"),
  },
  {
    name: 'contador na aba do cliente',
    skipIf: 'const unread = useClientUnreadCount',
    re: /(const ClientTabNavigator: React\.FC = \(\) => \{\r?\n)(  return \()/,
    to: (L, eol, m, a, b) => a + L(
      '  const { user: tabUser } = useAuth();',
      '  const unread = useClientUnreadCount(tabUser?.uid);',
      '',
    ) + eol + b,
  },
  {
    name: 'numero na aba Agendamentos',
    skipIf: 'tabBarBadge',
    re: /(            tabBarLabel: 'Agendamentos',\r?\n            tabBarIcon: ScheduleIcon,)/,
    to: (L, eol, m, a) => L(a, '            tabBarBadge: unread > 0 ? unread : undefined,'),
  },
]);

// ---------------------------------------------------------------- AppointmentsScreen.tsx
apply(LIST, [
  {
    name: 'texto da novidade',
    skipIf: 'NOTICE_LABELS',
    re: /(  const openDetails = \(item: AppointmentType\) => navigation\.navigate\('AppointmentDetails', \{ appointmentId: item\.id \}\);)/,
    to: (L, eol, m, a) => L(
      a,
      '',
      '  // novidade que o cliente ainda nao viu (confirmado, remarcado, cancelado...)',
      '  const NOTICE_LABELS: Record<string, string> = {',
      "    confirmed: 'agendamento confirmado',",
      "    rescheduled: 'horário alterado',",
      "    cancelled: 'cancelado pelo estabelecimento',",
      "    completed: 'atendimento concluído',",
      "    no_show: 'falta registrada',",
      '  };',
      '  const unreadNotice = (g: AppointmentGroup): string | null => {',
      '    if (isOwner) {',
      '      return null;',
      '    }',
      '    const s = g.sessions.find((x) => (x as any).clientUnread === true);',
      '    if (!s) {',
      '      return null;',
      '    }',
      '    const t = (s as any).clientNotice && (s as any).clientNotice.type;',
      "    return NOTICE_LABELS[t] || 'atualização';",
      '  };',
    ),
  },
  {
    name: 'novidade no card',
    skipIf: 'const notice = unreadNotice',
    re: /(    const packageTotal = [^\r\n]*\r?\n    return \(\r?\n    <View style=\{styles\.appointmentCardContainer\}>)/,
    to: (L, eol, m, a) => a.replace('    return (', '    const notice = unreadNotice(group);' + eol + '    return (') + eol + L(
      '      {notice ? (',
      '        <View style={styles.newBanner}>',
      '          <Text style={styles.newBannerText}>{`Novo: ${notice}`}</Text>',
      '        </View>',
      '      ) : null}',
    ),
  },
  {
    name: 'estilo da faixa',
    skipIf: 'newBanner: {',
    re: /(  packageBox: \{)/,
    to: (L, eol, m, a) => L(
      '  newBanner: {',
      '    backgroundColor: colors.primary,',
      '    paddingHorizontal: 12,',
      '    paddingVertical: 6,',
      '    borderTopLeftRadius: 12,',
      '    borderTopRightRadius: 12,',
      '  },',
      '  newBannerText: {',
      '    color: colors.white,',
      "    fontWeight: 'bold',",
      '    fontSize: 13,',
      '  },',
      a,
    ),
  },
]);

// ---------------------------------------------------------------- AppointmentDetailsScreen.tsx
apply(DETAILS, [
  {
    name: 'import updateDoc',
    skipIf: 'updateDoc',
    re: /import \{ collection, doc, firebaseDb, getDoc, getDocs, query, where \} from '\.\.\/\.\.\/config\/firebase';/,
    to: () => "import { collection, doc, firebaseDb, getDoc, getDocs, query, updateDoc, where } from '../../config/firebase';",
  },
  {
    name: 'marcar novidade como vista',
    skipIf: 'clientUnread: false',
    re: /(      setSessions\(list\);)/,
    to: (L, eol, m, a) => L(
      a,
      '',
      '      // ao abrir os detalhes, a novidade conta como vista (some o numero da aba)',
      '      const unreadIds = list',
      '        .filter((s) => s.clientUnread === true && !!user?.uid && s.clientId === user.uid)',
      '        .map((s) => s.id);',
      '      if (unreadIds.length > 0) {',
      '        Promise.all(unreadIds.map((id) => updateDoc(doc(firebaseDb, \'appointments\', id), { clientUnread: false })))',
      '          .catch(() => undefined);',
      '      }',
    ),
  },
]);

// ---------------------------------------------------------------- services/appointments.ts
apply(APPTS, [
  {
    name: 'cancelamento pelo cliente',
    skipIf: "cancelledBy: 'client'",
    re: /(\/\/ Atualizar o status do agendamento para 'cancelled'\r?\n\s*await updateDoc\(doc\(firebaseDb, 'appointments', appointmentId\), \{\r?\n(\s*)status: 'cancelled',)/,
    to: (L, eol, m, a, ind) => a + eol + ind + "cancelledBy: 'client',",
  },
]);

if (errors.length) {
  console.error('Nada foi alterado. Trechos nao encontrados:');
  errors.forEach((e) => console.error('  - ' + e));
  process.exit(1);
}
if (!fs.existsSync(HOOK)) {
  out[HOOK] = HOOK_SRC.replace(/\n/g, '\r\n');
}
const changed = Object.keys(out).filter((f) => !fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== out[f]);
if (!changed.length) {
  console.log('Lote F ja aplicado, nada a fazer.');
  process.exit(0);
}
const stamp = Date.now();
for (const f of changed) {
  if (fs.existsSync(f)) {
    fs.copyFileSync(f, f + '.bak-lotef-' + stamp);
  }
  fs.writeFileSync(f, out[f], 'utf8');
  console.log('[' + f + '] OK');
}
console.log('');
console.log('Concluido sem erros.');
console.log('Proximos: npx tsc --noEmit, publicar as regras' + (fnChanged ? ' e a funcao' : '') + ', commit e build.');
