// patch-chat-naolidas.js
// Numero de mensagens nao lidas do chat:
// - servidor: cada mensagem nova soma 1 no contador de quem recebe (funcao mensagensNaoLidas)
// - cliente: numero na aba Perfil, em "Minhas Conversas" e em cada conversa
// - dono: numero na aba Meu Negocio, em "Mensagens" e em cada conversa
// - abrir a conversa zera o numero dela
// Uso: node patch-chat-naolidas.js  (na pasta do projeto)
const fs = require('fs');
const path = require('path');

const P = (...p) => path.join('src', ...p);
const FN = path.join('functions-agendamentos', 'index.js');
const CHAT = P('services', 'chat.ts');
const CHATSCREEN = P('features', 'chat', 'ChatScreen.tsx');
const CHATLIST = P('features', 'chat', 'ChatListScreen.tsx');
const CHATMGMT = P('features', 'chat', 'ChatManagementScreen.tsx');
const PROFILE = P('features', 'user', 'profile', 'ProfileScreen.tsx');
const NAV = P('navigation', 'AppNavigator.tsx');
const OWNERTAB = P('navigation', 'OwnerTabNavigator.tsx');
const HUB = P('features', 'business', 'BusinessHubScreen.tsx');
const HOOK = P('hooks', 'useChatUnreadCount.ts');
const INDEX_JS = "// Cloud Functions do AgendMy - agendamentos (codebase \"agendamentos\").\n//   - horariosLivres: calcula os horarios livres de um profissional num dia,\n//     sem o app precisar ler os agendamentos de outras pessoas\n//   - criarAgendamento: grava o agendamento do cliente com trava contra horario\n//     duplo; preco, duracao e nomes vem do banco, nao do aparelho\n// Ficam separadas das outras funcoes (Python e comunicados), sem afeta-las.\nconst { onCall, HttpsError } = require('firebase-functions/v2/https');\nconst { onDocumentCreated, onDocumentUpdated } = require('firebase-functions/v2/firestore');\nconst { onSchedule } = require('firebase-functions/v2/scheduler');\nconst admin = require('firebase-admin');\n\nadmin.initializeApp();\nconst db = admin.firestore();\n\nconst REGION = 'southamerica-east1';\nconst TZ = 'America/Sao_Paulo';\nconst DAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];\nconst OPEN = ['scheduled', 'confirmed'];\nconst MAX_DAYS_AHEAD = 180;\n\n// ---------- utilitarios ----------\nconst isDate = (s) => typeof s === 'string' && /^\\d{4}-\\d{2}-\\d{2}$/.test(s);\nconst isTime = (s) => typeof s === 'string' && /^([01]\\d|2[0-3]):[0-5]\\d$/.test(s);\nconst isId = (s) => typeof s === 'string' && s.length > 0 && s.length < 200 && !s.includes('/');\n\nconst toMinutes = (t) => {\n  const [h, m] = String(t || '0:0').split(':').map(Number);\n  return (h || 0) * 60 + (m || 0);\n};\nconst toTime = (min) =>\n  String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');\n\n// mesma regra do app: 60, \"60\", \"60 min\", \"1h\", \"1 hora\", \"1h30\", \"1:30\"\nconst parseDurationMin = (d, fallback = 60) => {\n  if (typeof d === 'number') {\n    return d > 0 ? Math.round(d) : fallback;\n  }\n  const s = String(d || '').toLowerCase().trim();\n  if (!s) {\n    return fallback;\n  }\n  const hm = s.match(/^(\\d+):(\\d{2})$/);\n  if (hm) {\n    return parseInt(hm[1], 10) * 60 + parseInt(hm[2], 10) || fallback;\n  }\n  const h = s.match(/^(\\d+(?:[.,]\\d+)?)\\s*h(?:ora)?s?\\s*(\\d+)?/);\n  if (h) {\n    const total = Math.round(parseFloat(h[1].replace(',', '.')) * 60) + (h[2] ? parseInt(h[2], 10) : 0);\n    return total > 0 ? total : fallback;\n  }\n  const n = s.match(/(\\d+)/);\n  return n && parseInt(n[1], 10) > 0 ? parseInt(n[1], 10) : fallback;\n};\n\n// data e hora atuais no horario de Brasilia (o servidor roda em UTC)\nconst nowInBrazil = () => {\n  const parts = new Intl.DateTimeFormat('en-CA', {\n    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',\n    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',\n  }).formatToParts(new Date());\n  const get = (t) => (parts.find((p) => p.type === t) || {}).value;\n  return {\n    date: get('year') + '-' + get('month') + '-' + get('day'),\n    minutes: parseInt(get('hour'), 10) * 60 + parseInt(get('minute'), 10),\n  };\n};\n\nconst weekdayKey = (date) => {\n  const [y, m, d] = date.split('-').map(Number);\n  return DAY_KEYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];\n};\n\nconst daysBetween = (a, b) => {\n  const [y1, m1, d1] = a.split('-').map(Number);\n  const [y2, m2, d2] = b.split('-').map(Number);\n  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);\n};\n\nconst formatBr = (date) => {\n  const [, m, d] = date.split('-');\n  return d + '/' + m;\n};\n\n// horario do estabelecimento num dia ({ open, start, end })\nconst businessDayWindow = (wh, dayKey) => {\n  const d = wh && wh[dayKey];\n  if (!d || d.open === false || !d.start || !d.end) {\n    return null;\n  }\n  return { start: d.start, end: d.end };\n};\n\n// janela de trabalho do profissional numa data (null = nao atende) - igual ao app\nconst resolveDayWindow = (prof, wh, date) => {\n  if (Array.isArray(prof && prof.blockedDates) && prof.blockedDates.includes(date)) {\n    return null;\n  }\n  const dayKey = weekdayKey(date);\n  const schedule = prof && prof.schedule;\n  if (schedule && Object.prototype.hasOwnProperty.call(schedule, dayKey)) {\n    const s = schedule[dayKey];\n    if (!s || !s.start || !s.end) {\n      return null;\n    }\n    return { start: s.start, end: s.end, breakStart: s.breakStart, breakEnd: s.breakEnd };\n  }\n  return businessDayWindow(wh, dayKey);\n};\n\n// horarios livres: duracao, intervalo, ocupados e horarios que ja passaram\nconst computeFreeSlots = ({ prof, wh, date, durationMin, busy, stepMin }) => {\n  const now = nowInBrazil();\n  if (date < now.date || daysBetween(now.date, date) > MAX_DAYS_AHEAD) {\n    return [];\n  }\n  const w = resolveDayWindow(prof, wh, date);\n  if (!w) {\n    return [];\n  }\n  const step = stepMin > 0 ? stepMin : 30;\n  const duration = durationMin > 0 ? durationMin : 60;\n  const isToday = date === now.date;\n  const out = [];\n  for (let m = toMinutes(w.start); m + duration <= toMinutes(w.end); m += step) {\n    if (isToday && m <= now.minutes) {\n      continue;\n    }\n    const e = m + duration;\n    if (w.breakStart && w.breakEnd && m < toMinutes(w.breakEnd) && e > toMinutes(w.breakStart)) {\n      continue;\n    }\n    if (busy.some(([s, f]) => m < f && e > s)) {\n      continue;\n    }\n    out.push(toTime(m));\n  }\n  return out;\n};\n\nconst busyFromDocs = (docs, ignoreId) =>\n  docs\n    .filter((d) => d.id !== ignoreId && OPEN.includes((d.data() || {}).status))\n    .map((d) => {\n      const a = d.data() || {};\n      const s = toMinutes(a.time);\n      return [s, s + parseDurationMin(a.duration)];\n    });\n\nconst appointmentsOfDay = (professionalId, date) =>\n  db.collection('appointments')\n    .where('professionalId', '==', professionalId)\n    .where('date', '==', date);\n\nconst loadProfessionalAndHours = async (professionalId) => {\n  const profSnap = await db.collection('professionals').doc(professionalId).get();\n  if (!profSnap.exists) {\n    throw new HttpsError('not-found', 'Profissional n\u00e3o encontrado.');\n  }\n  const prof = profSnap.data() || {};\n  let wh = {};\n  if (prof.businessId) {\n    const bizSnap = await db.collection('businesses').doc(prof.businessId).get();\n    wh = (bizSnap.exists && (bizSnap.data() || {}).workingHours) || {};\n  }\n  return { prof, wh };\n};\n\n// ---------- horarios livres ----------\nexports.horariosLivres = onCall({ region: REGION }, async (req) => {\n  console.log('horariosLivres chamada', JSON.stringify({ logado: !!req.auth, dados: req.data || null }));\n  if (!req.auth) {\n    throw new HttpsError('unauthenticated', 'Fa\u00e7a login para ver os hor\u00e1rios.');\n  }\n  const data = req.data || {};\n  const professionalId = data.professionalId;\n  const date = data.date;\n  if (!isId(professionalId) || !isDate(date)) {\n    throw new HttpsError('invalid-argument', 'Profissional ou data inv\u00e1lidos.');\n  }\n  const durationMin = Math.min(Math.max(parseDurationMin(data.durationMin), 5), 720);\n  const stepMin = [15, 30, 60].includes(Number(data.stepMin)) ? Number(data.stepMin) : 30;\n  const ignoreId = isId(data.ignoreAppointmentId) ? data.ignoreAppointmentId : null;\n\n  const { prof, wh } = await loadProfessionalAndHours(professionalId);\n  const snap = await appointmentsOfDay(professionalId, date).get();\n  const slots = computeFreeSlots({\n    prof, wh, date, durationMin, stepMin,\n    busy: busyFromDocs(snap.docs, ignoreId),\n  });\n  console.log('horariosLivres', JSON.stringify({\n    uid: req.auth.uid, professionalId: professionalId, date: date,\n    durationMin: durationMin, livres: slots.length,\n  }));\n  return { slots };\n});\n\n// ---------- criar agendamento do cliente ----------\nexports.criarAgendamento = onCall({ region: REGION }, async (req) => {\n  console.log('criarAgendamento chamada', JSON.stringify({ logado: !!req.auth }));\n  if (!req.auth) {\n    throw new HttpsError('unauthenticated', 'Fa\u00e7a login para agendar.');\n  }\n  const uid = req.auth.uid;\n  const data = req.data || {};\n  const { businessId, serviceId, professionalId } = data;\n  const sessions = Array.isArray(data.sessions) ? data.sessions : [];\n\n  if (!isId(businessId) || !isId(serviceId) || !isId(professionalId)) {\n    throw new HttpsError('invalid-argument', 'Dados do agendamento inv\u00e1lidos.');\n  }\n  if (sessions.length < 1 || sessions.length > 30 ||\n      sessions.some((s) => !s || !isDate(s.date) || !isTime(s.time))) {\n    throw new HttpsError('invalid-argument', 'Escolha a data e o hor\u00e1rio do agendamento.');\n  }\n\n  const [bizSnap, svcSnap, profSnap, userSnap] = await Promise.all([\n    db.collection('businesses').doc(businessId).get(),\n    db.collection('businesses').doc(businessId).collection('services').doc(serviceId).get(),\n    db.collection('professionals').doc(professionalId).get(),\n    db.collection('users').doc(uid).get(),\n  ]);\n\n  if (!bizSnap.exists) {\n    throw new HttpsError('not-found', 'Estabelecimento n\u00e3o encontrado.');\n  }\n  const biz = bizSnap.data() || {};\n  if (biz.active === false || biz.suspendedForPayment === true) {\n    throw new HttpsError('failed-precondition', 'Este estabelecimento n\u00e3o est\u00e1 recebendo agendamentos no momento.');\n  }\n  if (!svcSnap.exists || (svcSnap.data() || {}).active === false) {\n    throw new HttpsError('failed-precondition', 'Este servi\u00e7o n\u00e3o est\u00e1 mais dispon\u00edvel.');\n  }\n  const svc = svcSnap.data() || {};\n  if (!profSnap.exists) {\n    throw new HttpsError('not-found', 'Profissional n\u00e3o encontrado.');\n  }\n  const prof = profSnap.data() || {};\n  if (prof.businessId !== businessId || prof.active === false) {\n    throw new HttpsError('failed-precondition', 'Este profissional n\u00e3o est\u00e1 dispon\u00edvel.');\n  }\n  if (Array.isArray(prof.services) && prof.services.length > 0 && !prof.services.includes(serviceId)) {\n    throw new HttpsError('failed-precondition', 'Este profissional n\u00e3o realiza esse servi\u00e7o.');\n  }\n\n  const required = Number(svc.numSessions) > 1 ? Number(svc.numSessions) : 1;\n  if (sessions.length !== required) {\n    throw new HttpsError('invalid-argument',\n      required > 1 ? 'Escolha ' + required + ' hor\u00e1rios para este pacote.' : 'Escolha um hor\u00e1rio.');\n  }\n\n  const duration = parseDurationMin(svc.duration);\n  // sessoes do mesmo pacote nao podem se sobrepor\n  for (let i = 0; i < sessions.length; i++) {\n    for (let j = i + 1; j < sessions.length; j++) {\n      const a = sessions[i];\n      const b = sessions[j];\n      if (a.date === b.date && Math.abs(toMinutes(a.time) - toMinutes(b.time)) < duration) {\n        throw new HttpsError('invalid-argument', 'Duas sess\u00f5es do pacote est\u00e3o no mesmo hor\u00e1rio.');\n      }\n    }\n  }\n\n  const promo = svc.isPromotionActive && Number(svc.promotionalPrice) > 0 ? Number(svc.promotionalPrice) : 0;\n  const fullPrice = promo || Number(svc.price) || 0;\n  const perSession = Math.round((fullPrice / sessions.length) * 100) / 100;\n\n  const user = userSnap.exists ? userSnap.data() || {} : {};\n  const email = (req.auth.token && req.auth.token.email) || user.email || '';\n  const clientName = user.name || user.displayName || (req.auth.token && req.auth.token.name) ||\n    (email ? email.split('@')[0] : '') || 'Cliente';\n\n  const wh = biz.workingHours || {};\n  const dates = Array.from(new Set(sessions.map((s) => s.date)));\n  const packageId = sessions.length > 1 ? db.collection('appointments').doc().id : null;\n\n  const ids = await db.runTransaction(async (tx) => {\n    // trava por profissional e dia: dois agendamentos no mesmo dia passam um de cada vez\n    const lockRefs = dates.map((d) => db.collection('slotLocks').doc(professionalId + '_' + d));\n    await tx.getAll(...lockRefs);\n\n    const busyByDate = {};\n    for (const d of dates) {\n      const snap = await tx.get(appointmentsOfDay(professionalId, d));\n      busyByDate[d] = busyFromDocs(snap.docs, null);\n    }\n\n    for (const s of sessions) {\n      const free = computeFreeSlots({\n        prof, wh, date: s.date, durationMin: duration, stepMin: 30, busy: busyByDate[s.date],\n      });\n      if (!free.includes(s.time)) {\n        throw new HttpsError('already-exists',\n          'O hor\u00e1rio das ' + s.time + ' em ' + formatBr(s.date) + ' n\u00e3o est\u00e1 mais dispon\u00edvel. Escolha outro hor\u00e1rio.');\n      }\n    }\n\n    const now = admin.firestore.FieldValue.serverTimestamp();\n    lockRefs.forEach((r) => tx.set(r, { professionalId: professionalId, updatedAt: now }, { merge: true }));\n\n    const created = [];\n    for (const s of sessions) {\n      const ref = db.collection('appointments').doc();\n      created.push(ref.id);\n      const appt = {\n        businessId: businessId,\n        businessName: biz.name || 'Estabelecimento',\n        serviceId: serviceId,\n        serviceName: svc.name || 'Servi\u00e7o',\n        professionalId: professionalId,\n        professionalName: prof.name || 'Profissional',\n        clientId: uid,\n        clientEmail: email,\n        clientName: clientName,\n        clientPhone: user.phone || '',\n        date: s.date,\n        time: s.time,\n        price: perSession,\n        duration: String(duration),\n        status: 'scheduled',\n        notes: '',\n        reminderSent: false,\n        createdBy: 'client',\n        createdAt: now,\n        updatedAt: now,\n      };\n      if (packageId) {\n        appt.packageId = packageId;\n      }\n      tx.set(ref, appt);\n    }\n    return created;\n  });\n\n  console.log('criarAgendamento', JSON.stringify({ uid: uid, professionalId: professionalId, ids: ids }));\n  return { ids: ids };\n});\n\n// ---------- avisos ao cliente quando o agendamento muda ----------\nconst NOTICE_TYPES = ['confirmed', 'cancelled', 'completed', 'no_show'];\nconst INVALID_TOKEN_CODES = [\n  'messaging/registration-token-not-registered',\n  'messaging/invalid-registration-token',\n];\n\nconst pushToUser = async (uid, title, body, data) => {\n  try {\n    const snap = await db.collection('users').doc(uid).collection('tokens').get();\n    const entries = snap.docs\n      .map((d) => ({ token: d.get('token') || d.id, ref: d.ref }))\n      .filter((e) => !!e.token);\n    if (!entries.length) {\n      console.log('pushToUser', JSON.stringify({ uid: uid, titulo: title, aparelhos: 0 }));\n      return;\n    }\n    const res = await admin.messaging().sendEachForMulticast({\n      tokens: entries.map((e) => e.token),\n      notification: { title: title, body: body },\n      data: data || {},\n      android: { priority: 'high', notification: { channelId: 'default', sound: 'default' } },\n    });\n    console.log('pushToUser', JSON.stringify({\n      uid: uid, titulo: title, aparelhos: entries.length,\n      entregues: res.successCount, falhas: res.failureCount,\n      erros: res.responses.filter((r) => !r.success).map((r) => (r.error && r.error.code) || '?'),\n    }));\n    await Promise.all(res.responses.map((r, i) =>\n      (!r.success && r.error && INVALID_TOKEN_CODES.includes(r.error.code)\n        ? entries[i].ref.delete().catch(() => null)\n        : null)));\n  } catch (err) {\n    console.error('pushToUser', uid, err);\n  }\n};\n\nexports.avisosAgendamento = onDocumentUpdated({ document: 'appointments/{id}', region: REGION }, async (event) => {\n  const before = (event.data && event.data.before && event.data.before.data()) || {};\n  const after = (event.data && event.data.after && event.data.after.data()) || {};\n  const statusChanged = before.status !== after.status;\n  const timeChanged = before.date !== after.date || before.time !== after.time;\n  // so interessa mudanca de status ou de horario (as gravacoes desta funcao nao mexem nisso)\n  if (!statusChanged && !timeChanged) {\n    return;\n  }\n  // encaixe feito pelo profissional: o \"cliente\" e o proprio profissional\n  if (!after.clientId || after.createdBy === 'professional') {\n    return;\n  }\n  // o proprio cliente cancelou: nao precisa avisar ele\n  if (statusChanged && after.status === 'cancelled' && after.cancelledBy === 'client' && !timeChanged) {\n    return;\n  }\n  const type = timeChanged ? 'rescheduled' : after.status;\n  if (!timeChanged && !NOTICE_TYPES.includes(type)) {\n    return;\n  }\n\n  const now = admin.firestore.FieldValue.serverTimestamp();\n  const update = { clientUnread: true, clientNotice: { type: type, at: now } };\n  if (timeChanged) {\n    update.previousDate = before.date || null;\n    update.previousTime = before.time || null;\n    update.rescheduledAt = now;\n  }\n  await event.data.after.ref.update(update);\n  console.log('avisosAgendamento', JSON.stringify({ id: event.params.id, type: type }));\n\n  if (timeChanged) {\n    await pushToUser(\n      after.clientId,\n      'Hor\u00e1rio alterado',\n      'Seu agendamento em ' + (after.businessName || 'o estabelecimento') + ' foi remarcado para ' +\n        formatBr(after.date) + ' \u00e0s ' + after.time + '.',\n      { appointmentId: event.params.id, screen: 'Appointments', type: 'rescheduled' },\n    );\n  }\n});\n\n// ---------- lembretes do horario (cliente e profissional) ----------\n// Roda a cada 15 minutos. Cliente: lembrete antecipado (padrao 24h antes, ou o tempo que o\n// estabelecimento configurou) e outro 1h antes. Profissional com acesso ao app: 1h antes.\nconst BRT_OFFSET_MIN = 180; // Brasilia = UTC-3\n\nconst apptEpoch = (date, time) => {\n  const [y, m, d] = String(date).split('-').map(Number);\n  const [h, mi] = String(time || '00:00').split(':').map(Number);\n  if (!y || !m || !d) {\n    return NaN;\n  }\n  return Date.UTC(y, m - 1, d, h || 0, mi || 0) + BRT_OFFSET_MIN * 60000;\n};\n\nconst addDays = (date, n) => {\n  const [y, m, d] = date.split('-').map(Number);\n  const t = new Date(Date.UTC(y, m - 1, d + n));\n  return t.toISOString().slice(0, 10);\n};\n\nconst dayLabel = (date, today) => {\n  if (date === today) {\n    return 'Hoje';\n  }\n  if (date === addDays(today, 1)) {\n    return 'Amanh\u00e3';\n  }\n  return 'Em ' + formatBr(date);\n};\n\nexports.lembretesAgendamento = onSchedule(\n  { schedule: 'every 15 minutes', timeZone: TZ, region: REGION },\n  async () => {\n    const now = Date.now();\n    const today = nowInBrazil().date;\n    const days = [today, addDays(today, 1), addDays(today, 2)];\n    const snap = await db.collection('appointments').where('date', 'in', days).get();\n    const bizCache = {};\n    const profCache = {};\n    let sent = 0;\n\n    for (const docSnap of snap.docs) {\n      const a = docSnap.data() || {};\n      if (!OPEN.includes(a.status)) {\n        continue;\n      }\n      const minutesUntil = (apptEpoch(a.date, a.time) - now) / 60000;\n      if (!(minutesUntil > 0)) {\n        continue;\n      }\n      try {\n        if (a.businessId && !(a.businessId in bizCache)) {\n          const b = await db.collection('businesses').doc(a.businessId).get();\n          bizCache[a.businessId] = b.exists ? b.data() || {} : {};\n        }\n        const biz = bizCache[a.businessId] || {};\n        const notif = biz.notifications || {};\n        const remindClient = notif.reminderEnabled !== false && a.createdBy !== 'professional' && !!a.clientId;\n        const earlyHours = Number(notif.reminderTime) > 1 ? Number(notif.reminderTime) : 24;\n        const where = (a.businessName || biz.name || 'o estabelecimento');\n        const what = (a.serviceName || 'seu atendimento');\n        const update = {};\n\n        // lembrete antecipado do cliente (janela de 1h depois de cruzar o tempo configurado)\n        if (remindClient && !a.reminderSent && minutesUntil <= earlyHours * 60 && minutesUntil > earlyHours * 60 - 60 &&\n            minutesUntil > 75) {\n          await pushToUser(a.clientId, 'Lembrete de agendamento',\n            dayLabel(a.date, today) + ' \u00e0s ' + a.time + ': ' + what + ' em ' + where +\n              (a.professionalName ? ' com ' + a.professionalName : '') + '.',\n            { appointmentId: docSnap.id, screen: 'Appointments', type: 'reminder' });\n          update.reminderSent = true;\n          sent++;\n        }\n\n        // 1h antes: cliente\n        if (remindClient && !a.reminderSoonSent && minutesUntil <= 60) {\n          await pushToUser(a.clientId, 'Seu hor\u00e1rio est\u00e1 chegando',\n            '\u00c0s ' + a.time + ': ' + what + ' em ' + where + '. N\u00e3o se atrase!',\n            { appointmentId: docSnap.id, screen: 'Appointments', type: 'reminder_soon' });\n          update.reminderSoonSent = true;\n          update.reminderSent = true;\n          sent++;\n        }\n\n        // 1h antes: profissional (se ele tem acesso ao app)\n        if (a.professionalId && !a.professionalReminderSent && minutesUntil <= 60) {\n          if (!(a.professionalId in profCache)) {\n            const p = await db.collection('professionals').doc(a.professionalId).get();\n            profCache[a.professionalId] = p.exists ? p.data() || {} : {};\n          }\n          const prof = profCache[a.professionalId] || {};\n          if (prof.appAccess === true && prof.accessUserId) {\n            await pushToUser(prof.accessUserId, 'Pr\u00f3ximo atendimento',\n              '\u00c0s ' + a.time + ': ' + (a.clientName || 'Cliente') + ' - ' + what + '.',\n              { appointmentId: docSnap.id, screen: 'ProfessionalAgenda', type: 'reminder_professional' });\n            sent++;\n          }\n          update.professionalReminderSent = true;\n        }\n\n        if (Object.keys(update).length) {\n          await docSnap.ref.update(update);\n        }\n      } catch (err) {\n        console.error('lembretesAgendamento', docSnap.id, err);\n      }\n    }\n    console.log('lembretesAgendamento', JSON.stringify({ verificados: snap.size, enviados: sent }));\n  },\n);\n\n// ---------- mensagens nao lidas do chat ----------\n// Cada mensagem nova soma 1 em chats/{id}.unread.{quem recebe}. Quem abre a conversa zera o seu.\nexports.mensagensNaoLidas = onDocumentCreated(\n  { document: 'chats/{chatId}/messages/{messageId}', region: REGION },\n  async (event) => {\n    const msg = (event.data && event.data.data()) || {};\n    const chatRef = db.collection('chats').doc(event.params.chatId);\n    const chat = await chatRef.get();\n    if (!chat.exists) {\n      return;\n    }\n    const participants = (chat.data() || {}).participants || [];\n    const recipients = participants.filter((p) => p && p !== msg.senderId);\n    if (!recipients.length) {\n      return;\n    }\n    const update = { lastMessageSenderId: msg.senderId || null };\n    recipients.forEach((r) => {\n      update['unread.' + r] = admin.firestore.FieldValue.increment(1);\n    });\n    await chatRef.update(update);\n  },\n);\n";
const HOOK_SRC = "// src/hooks/useChatUnreadCount.ts\n// Total de mensagens nao lidas nas conversas da pessoa (numero nas abas e menus).\nimport { useEffect, useState } from 'react';\nimport { collection, onSnapshot, query, where } from '@react-native-firebase/firestore';\nimport { firebaseDb } from '../config/firebase';\n\nexport const useChatUnreadCount = (uid?: string | null): number => {\n  const [count, setCount] = useState(0);\n\n  useEffect(() => {\n    if (!uid) {\n      setCount(0);\n      return;\n    }\n    const q = query(collection(firebaseDb, 'chats'), where('participants', 'array-contains', uid));\n    return onSnapshot(\n      q,\n      (snap: { docs: { data: () => Record<string, any> | undefined }[] }) => {\n        let total = 0;\n        snap.docs.forEach((d) => {\n          const unread = (d.data() || {}).unread;\n          total += Number((unread && unread[uid]) || 0);\n        });\n        setCount(total);\n      },\n      () => setCount(0),\n    );\n  }, [uid]);\n\n  return count;\n};\n\nexport default useChatUnreadCount;\n";

for (const f of [FN, CHAT, CHATSCREEN, CHATLIST, CHATMGMT, PROFILE, NAV, OWNERTAB, HUB]) {
  if (!fs.existsSync(f)) {
    console.error('ERRO: arquivo nao encontrado: ' + f + '  (rode na pasta C:\\agendmy\\agendmy-app-v2)');
    process.exit(1);
  }
}
if (!fs.readFileSync(NAV, 'utf8').includes('useClientUnreadCount')) {
  console.error('ERRO: aplique antes o patch-lote-f.js.');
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
  if (!cur.includes('mensagensNaoLidas')) {
    if (!cur.includes('lembretesAgendamento')) {
      errors.push('[' + FN + '] rode antes o atualizar-funcoes-lembretes.js');
    } else {
      out[FN] = INDEX_JS.replace(/\n/g, cur.includes('\r\n') ? '\r\n' : '\n');
      fnChanged = true;
    }
  }
}

// ---------------------------------------------------------------- services/chat.ts
apply(CHAT, [
  {
    name: 'zerar nao lidas ao abrir a conversa',
    skipIf: 'watchAndClearUnread',
    re: /(\r?\n\/\/ Alias for compatibility)/,
    to: (L, eol, m, a) => eol + L(
      '// Enquanto a conversa estiver aberta, zera as nao lidas de quem esta vendo.',
      'export const watchAndClearUnread = (chatId: string, uid: string): (() => void) => {',
      "  const chatRef = doc(firebaseDb, 'chats', chatId);",
      '  return onSnapshot(',
      '    chatRef,',
      '    (snap: FirebaseFirestoreTypes.DocumentSnapshot) => {',
      '      const unread = (snap.data() || {}).unread;',
      '      if (unread && Number(unread[uid]) > 0) {',
      '        updateDoc(chatRef, { [`unread.${uid}`]: 0 }).catch(() => undefined);',
      '      }',
      '    },',
      '    () => undefined,',
      '  );',
      '};',
    ) + a,
  },
]);

// ---------------------------------------------------------------- ChatScreen.tsx
apply(CHATSCREEN, [
  {
    name: 'import',
    skipIf: 'watchAndClearUnread',
    re: /import \{ Message, getChatMessages, sendMessage, createOrGetChat, deleteMessage \} from '\.\.\/\.\.\/services\/chat';/,
    to: () => "import { Message, getChatMessages, sendMessage, createOrGetChat, deleteMessage, watchAndClearUnread } from '../../services/chat';",
  },
  {
    name: 'zerar ao abrir',
    skipIf: 'return watchAndClearUnread',
    re: /(\r?\n)(  const handleSendMessage = async \(\) => \{)/,
    to: (L, eol, m, nl, a) => nl + L(
      '  // conversa aberta: as mensagens dela contam como lidas',
      '  useEffect(() => {',
      '    if (!chatId || !user) {',
      '      return;',
      '    }',
      '    return watchAndClearUnread(chatId, user.uid);',
      '  }, [chatId, user]);',
      '',
      a,
    ),
  },
]);

// ---------------------------------------------------------------- ChatListScreen.tsx
apply(CHATLIST, [
  {
    name: 'numero em cada conversa',
    skipIf: 'unreadForMe',
    re: /(        <Text style=\{styles\.lastMessage\} numberOfLines=\{1\}>\r?\n          \{chat\.lastMessage\?\.text \|\| 'Clique para iniciar a conversa'\}\r?\n        <\/Text>\r?\n      <\/View>)/,
    to: (L, eol, m, a) => a + eol + L(
      '      {unreadForMe(chat) > 0 ? (',
      '        <View style={styles.unreadBadge}>',
      "          <Text style={styles.unreadCount}>{unreadForMe(chat) > 99 ? '99+' : unreadForMe(chat)}</Text>",
      '        </View>',
      '      ) : null}',
    ),
  },
  {
    name: 'funcao de contagem',
    skipIf: 'const unreadForMe',
    re: /(  const renderChatItem = \(chat: Chat\) => \()/,
    to: (L, eol, m, a) => L(
      "  const unreadForMe = (chat: Chat): number => Number(((chat as any).unread || {})[user?.uid || ''] || 0);",
      '',
      a,
    ),
  },
]);

// ---------------------------------------------------------------- ProfileScreen.tsx
apply(PROFILE, [
  {
    name: 'import',
    skipIf: 'useChatUnreadCount',
    re: /(import Icon from 'react-native-vector-icons\/MaterialIcons';)/,
    to: (L, eol, m, a) => L(a, "import { useChatUnreadCount } from '../../../hooks/useChatUnreadCount';"),
  },
  {
    name: 'contador',
    skipIf: 'const chatUnread',
    re: /(  const navigation = useNavigation<ProfileScreenNavigationProp>\(\);)/,
    to: (L, eol, m, a) => L(a, '  const chatUnread = useChatUnreadCount(user?.uid);'),
  },
  {
    name: 'numero em Minhas Conversas',
    skipIf: 'styles.menuBadge',
    re: /(<Text style=\{styles\.menuText\}>Minhas Conversas<\/Text>)/,
    to: (L, eol, m, a) => a + eol + L(
      '          {chatUnread > 0 ? (',
      '            <View style={styles.menuBadge}>',
      "              <Text style={styles.menuBadgeText}>{chatUnread > 99 ? '99+' : chatUnread}</Text>",
      '            </View>',
      '          ) : null}',
    ),
  },
  {
    name: 'estilo',
    skipIf: 'menuBadge: {',
    re: /(  menuArrow: \{)/,
    to: (L, eol, m, a) => L(
      '  menuBadge: {',
      '    minWidth: 22,',
      '    height: 22,',
      '    borderRadius: 11,',
      '    paddingHorizontal: 6,',
      '    backgroundColor: colors.primary,',
      "    alignItems: 'center',",
      "    justifyContent: 'center',",
      '    marginRight: 8,',
      '  },',
      '  menuBadgeText: {',
      '    color: colors.white,',
      '    fontSize: 12,',
      "    fontWeight: 'bold',",
      '  },',
      a,
    ),
  },
]);

// ---------------------------------------------------------------- AppNavigator.tsx (aba Perfil do cliente)
apply(NAV, [
  {
    name: 'import',
    skipIf: 'useChatUnreadCount',
    re: /(import \{ useClientUnreadCount \} from '\.\.\/hooks\/useClientUnreadCount';)/,
    to: (L, eol, m, a) => L(a, "import { useChatUnreadCount } from '../hooks/useChatUnreadCount';"),
  },
  {
    name: 'contador',
    skipIf: 'const chatUnread',
    re: /(  const unread = useClientUnreadCount\(tabUser\?\.uid\);)/,
    to: (L, eol, m, a) => L(a, '  const chatUnread = useChatUnreadCount(tabUser?.uid);'),
  },
  {
    name: 'numero na aba Perfil',
    skipIf: 'tabBarBadge: chatUnread',
    re: /(            tabBarLabel: 'Perfil',\r?\n            tabBarIcon: PersonIcon,)/,
    to: (L, eol, m, a) => L(a, '            tabBarBadge: chatUnread > 0 ? chatUnread : undefined,'),
  },
]);

// ---------------------------------------------------------------- OwnerTabNavigator.tsx (aba Meu Negocio)
apply(OWNERTAB, [
  {
    name: 'imports',
    skipIf: 'useChatUnreadCount',
    re: /(import \{ OwnerTabParamList \} from '\.\.\/types\/types';)/,
    to: (L, eol, m, a) => L(
      a,
      "import { useAuth } from '../features/auth/context/AuthContext';",
      "import { useChatUnreadCount } from '../hooks/useChatUnreadCount';",
    ),
  },
  {
    name: 'contador',
    skipIf: 'const chatUnread',
    re: /(const OwnerTabNavigator: React\.FC = \(\) => \{\r?\n)(  return \()/,
    to: (L, eol, m, a, b) => a + L(
      '  const { user } = useAuth();',
      '  const chatUnread = useChatUnreadCount(user?.uid);',
      '',
    ) + eol + b,
  },
  {
    name: 'numero na aba Meu Negocio',
    skipIf: 'tabBarBadge',
    re: /(            tabBarLabel: 'Meu Negócio',\r?\n            tabBarIcon: renderBusinessHubIcon,)/,
    to: (L, eol, m, a) => L(a, '            tabBarBadge: chatUnread > 0 ? chatUnread : undefined,'),
  },
]);

// ---------------------------------------------------------------- BusinessHubScreen.tsx (item Mensagens)
apply(HUB, [
  {
    name: 'import',
    skipIf: 'useChatUnreadCount',
    re: /(import CreateBusinessCard from '\.\/components\/CreateBusinessCard';)/,
    to: (L, eol, m, a) => L(a, "import { useChatUnreadCount } from '../../hooks/useChatUnreadCount';"),
  },
  {
    name: 'contador',
    skipIf: 'const chatUnread',
    re: /(  const \{ user, refreshUser, signOut, isAdmin \} = useAuth\(\);)/,
    to: (L, eol, m, a) => L(a, '  const chatUnread = useChatUnreadCount(user?.uid);'),
  },
  {
    name: 'numero em Mensagens',
    skipIf: 'styles.menuBadge',
    re: /(            <Text style=\{styles\.menuText\}>\{item\.label\}<\/Text>)/,
    to: (L, eol, m, a) => a + eol + L(
      "            {item.id === 'chats' && chatUnread > 0 ? (",
      '              <View style={styles.menuBadge}>',
      "                <Text style={styles.menuBadgeText}>{chatUnread > 99 ? '99+' : chatUnread}</Text>",
      '              </View>',
      '            ) : null}',
    ),
  },
  {
    name: 'estilo',
    skipIf: 'menuBadge: {',
    re: /(  menuIcon: \{)/,
    to: (L, eol, m, a) => L(
      '  menuBadge: {',
      '    minWidth: 22,',
      '    height: 22,',
      '    borderRadius: 11,',
      '    paddingHorizontal: 6,',
      '    backgroundColor: colors.primary,',
      "    alignItems: 'center',",
      "    justifyContent: 'center',",
      '    marginRight: 8,',
      '  },',
      '  menuBadgeText: {',
      '    color: colors.white,',
      '    fontSize: 12,',
      "    fontWeight: 'bold',",
      '  },',
      a,
    ),
  },
]);

// ---------------------------------------------------------------- ChatManagementScreen.tsx (lista do dono)
apply(CHATMGMT, [
  {
    name: 'nao lidas de verdade',
    skipIf: 'const unreadN',
    re: /    const lastMessageTime = item\.lastMessage\?\.createdAt \? new Date\(item\.lastMessage\.createdAt\) : new Date\(\);\r?\n    const hasUnreadMessages = \(item\.unreadCount \|\| 0\) > 0;/,
    to: (L) => L(
      '    const created: any = item.lastMessage?.createdAt;',
      "    const lastMessageTime = created && typeof created.toDate === 'function' ? created.toDate() : created ? new Date(created) : new Date();",
      "    const unreadN = Number(((item as any).unread || {})[user?.uid || ''] || 0);",
      '    const hasUnreadMessages = unreadN > 0;',
    ),
  },
  {
    name: 'numero na conversa',
    skipIf: "unreadN > 99",
    re: /<Text style=\{styles\.unreadCount\}>\{item\.unreadCount \|\| 0\}<\/Text>/,
    to: () => "<Text style={styles.unreadCount}>{unreadN > 99 ? '99+' : unreadN}</Text>",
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
  console.log('Mensagens nao lidas ja aplicadas, nada a fazer.');
  process.exit(0);
}
const stamp = Date.now();
for (const f of changed) {
  if (fs.existsSync(f)) {
    fs.copyFileSync(f, f + '.bak-chat-' + stamp);
  }
  fs.writeFileSync(f, out[f], 'utf8');
  console.log('[' + f + '] OK');
}
console.log('');
console.log('Concluido sem erros.');
console.log('Proximos: npx tsc --noEmit' + (fnChanged ? ', publicar a funcao' : '') + ', commit e build.');
