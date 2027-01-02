// Cloud Functions do AgendMy - agendamentos (codebase "agendamentos").
//   - horariosLivres: calcula os horarios livres de um profissional num dia,
//     sem o app precisar ler os agendamentos de outras pessoas
//   - criarAgendamento: grava o agendamento do cliente com trava contra horario
//     duplo; preco, duracao e nomes vem do banco, nao do aparelho
//   - criarEncaixe, remarcarAgendamento e reabrirAgendamento: o mesmo, para a equipe
//   - notaAvaliacoes: recalcula a nota quando uma avaliacao muda (o dono nao escreve a nota)
//   - abrirSuporte: abre a conversa com o suporte sem ninguem precisar ler a lista de usuarios
// Ficam separadas das outras funcoes (Python e comunicados), sem afeta-las.
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onDocumentCreated, onDocumentUpdated, onDocumentWritten } = require('firebase-functions/v2/firestore');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { setGlobalOptions } = require('firebase-functions/v2');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');

initializeApp();
const db = getFirestore();

// teto de copias de cada funcao: um ataque nao vira uma conta alta
setGlobalOptions({ maxInstances: 20 });

const REGION = 'southamerica-east1';
const TZ = 'America/Sao_Paulo';
const DAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const OPEN = ['scheduled', 'confirmed'];
const MAX_DAYS_AHEAD = 180;

// ---------- utilitarios ----------
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const isTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const isId = (s) => typeof s === 'string' && s.length > 0 && s.length < 200 && !s.includes('/');

const toMinutes = (t) => {
  const [h, m] = String(t || '0:0').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};
const toTime = (min) =>
  String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');

// mesma regra do app: 60, "60", "60 min", "1h", "1 hora", "1h30", "1:30"
const parseDurationMin = (d, fallback = 60) => {
  if (typeof d === 'number') {
    return d > 0 ? Math.round(d) : fallback;
  }
  const s = String(d || '').toLowerCase().trim();
  if (!s) {
    return fallback;
  }
  const hm = s.match(/^(\d+):(\d{2})$/);
  if (hm) {
    return parseInt(hm[1], 10) * 60 + parseInt(hm[2], 10) || fallback;
  }
  const h = s.match(/^(\d+(?:[.,]\d+)?)\s*h(?:ora)?s?\s*(\d+)?/);
  if (h) {
    const total = Math.round(parseFloat(h[1].replace(',', '.')) * 60) + (h[2] ? parseInt(h[2], 10) : 0);
    return total > 0 ? total : fallback;
  }
  const n = s.match(/(\d+)/);
  return n && parseInt(n[1], 10) > 0 ? parseInt(n[1], 10) : fallback;
};

// data e hora atuais no horario de Brasilia (o servidor roda em UTC)
const nowInBrazil = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date());
  const get = (t) => (parts.find((p) => p.type === t) || {}).value;
  return {
    date: get('year') + '-' + get('month') + '-' + get('day'),
    minutes: parseInt(get('hour'), 10) * 60 + parseInt(get('minute'), 10),
  };
};

const weekdayKey = (date) => {
  const [y, m, d] = date.split('-').map(Number);
  return DAY_KEYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
};

const daysBetween = (a, b) => {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
};

const formatBr = (date) => {
  const [, m, d] = date.split('-');
  return d + '/' + m;
};

// horario do estabelecimento num dia ({ open, start, end })
const businessDayWindow = (wh, dayKey) => {
  const d = wh && wh[dayKey];
  if (!d || d.open === false || !d.start || !d.end) {
    return null;
  }
  return { start: d.start, end: d.end };
};

// janela de trabalho do profissional numa data (null = nao atende) - igual ao app
const resolveDayWindow = (prof, wh, date) => {
  if (Array.isArray(prof && prof.blockedDates) && prof.blockedDates.includes(date)) {
    return null;
  }
  const dayKey = weekdayKey(date);
  const schedule = prof && prof.schedule;
  if (schedule && Object.prototype.hasOwnProperty.call(schedule, dayKey)) {
    const s = schedule[dayKey];
    if (!s || !s.start || !s.end) {
      return null;
    }
    return { start: s.start, end: s.end, breakStart: s.breakStart, breakEnd: s.breakEnd };
  }
  return businessDayWindow(wh, dayKey);
};

// horarios livres: duracao, intervalo, ocupados e horarios que ja passaram
const computeFreeSlots = ({ prof, wh, date, durationMin, busy, stepMin, travelMin = 0 }) => {
  const now = nowInBrazil();
  if (date < now.date || daysBetween(now.date, date) > MAX_DAYS_AHEAD) {
    return [];
  }
  const w = resolveDayWindow(prof, wh, date);
  if (!w) {
    return [];
  }
  const step = stepMin > 0 ? stepMin : 30;
  const duration = durationMin > 0 ? durationMin : 60;
  const isToday = date === now.date;
  const out = [];
  for (let m = toMinutes(w.start); m + duration <= toMinutes(w.end); m += step) {
    if (isToday && m <= now.minutes) {
      continue;
    }
    const e = m + duration;
    if (w.breakStart && w.breakEnd && m < toMinutes(w.breakEnd) && e > toMinutes(w.breakStart)) {
      continue;
    }
    // entre dois atendimentos cabe o deslocamento de quem atende na casa do cliente
    if (busy.some(([s, f, t]) => m < f + Math.max(t, travelMin) && e + Math.max(t, travelMin) > s)) {
      continue;
    }
    out.push(toTime(m));
  }
  return out;
};

const busyFromDocs = (docs, ignoreId) =>
  docs
    .filter((d) => d.id !== ignoreId && OPEN.includes((d.data() || {}).status))
    .map((d) => {
      const a = d.data() || {};
      const s = toMinutes(a.time);
      return [s, s + parseDurationMin(a.duration), Number(a.travelMin) || 0];
    });

const appointmentsOfDay = (professionalId, date) =>
  db.collection('appointments')
    .where('professionalId', '==', professionalId)
    .where('date', '==', date);

const loadProfessionalAndHours = async (professionalId) => {
  const profSnap = await db.collection('professionals').doc(professionalId).get();
  if (!profSnap.exists) {
    throw new HttpsError('not-found', 'Profissional não encontrado.');
  }
  const prof = profSnap.data() || {};
  let biz = {};
  if (prof.businessId) {
    const bizSnap = await db.collection('businesses').doc(prof.businessId).get();
    biz = (bizSnap.exists && bizSnap.data()) || {};
  }
  return { prof, biz, wh: biz.workingHours || {} };
};

// ---------- pet shops: leva e traz e atendimento em casa ----------
// (cadastros antigos guardam o nome da categoria em vez do codigo)
const PET_CATEGORIES = ['pet-shops', 'pet', 'pet shops', 'pet shop', 'petshop'];
const isPetShop = (biz) => PET_CATEGORIES.includes(String(biz.category || '').trim().toLowerCase());

// atendimento na casa do cliente: null = so atende no proprio endereco
const homeConfig = (biz) => {
  const cfg = biz.homeService || {};
  if (!isPetShop(biz) || !['home', 'both'].includes(cfg.mode)) {
    return null;
  }
  const fee = Number(cfg.fee) > 0 ? Math.round(Number(cfg.fee) * 100) / 100 : 0;
  return { onlyHome: cfg.mode === 'home', fee: fee, travelMin: Math.min(Math.max(Math.round(Number(cfg.travelMin)) || 0, 0), 180) };
};

// trava por profissional e dia: dois agendamentos no mesmo dia passam um de cada vez
const lockRef = (professionalId, date) => db.collection('slotLocks').doc(professionalId + '_' + date);
const saveLock = (tx, ref, professionalId) => tx.set(ref, {
  professionalId: professionalId, updatedAt: FieldValue.serverTimestamp(),
}, { merge: true });

/** Dentro da transacao: trava os dias e confere se todos os horarios continuam livres. */
const reserveSlots = async (tx, { prof, wh, professionalId, sessions, duration, travelMin, ignoreId }) => {
  const dates = Array.from(new Set(sessions.map((s) => s.date)));
  const lockRefs = dates.map((d) => lockRef(professionalId, d));
  await tx.getAll(...lockRefs);
  const busyByDate = {};
  for (const d of dates) {
    const snap = await tx.get(appointmentsOfDay(professionalId, d));
    busyByDate[d] = busyFromDocs(snap.docs, ignoreId || null);
  }
  for (const s of sessions) {
    const free = computeFreeSlots({
      prof, wh, date: s.date, durationMin: duration, stepMin: 30, travelMin, busy: busyByDate[s.date],
    });
    if (!free.includes(s.time)) {
      throw new HttpsError('already-exists',
        'O horário das ' + s.time + ' em ' + formatBr(s.date) + ' não está mais disponível. Escolha outro horário.');
    }
  }
  return lockRefs;
};

// sessoes do mesmo pacote nao podem se sobrepor
const checkOverlap = (sessions, gap) => {
  for (let i = 0; i < sessions.length; i++) {
    for (let j = i + 1; j < sessions.length; j++) {
      const a = sessions[i];
      const b = sessions[j];
      if (a.date === b.date && Math.abs(toMinutes(a.time) - toMinutes(b.time)) < gap) {
        throw new HttpsError('invalid-argument', 'Duas sessões do pacote estão no mesmo horário ou muito próximas.');
      }
    }
  }
};

const byDate = (a, b) => (a.date + a.time).localeCompare(b.date + b.time);

// ---------- limite por cliente ----------
// Ninguem lota a agenda dos outros: no maximo 10 agendamentos em aberto (um pacote conta como um)
// e 10 pedidos por hora. A trava e por conta, entao pedidos ao mesmo tempo tambem contam.
const MAX_OPEN_BOOKINGS = 10;
const MAX_BOOKINGS_HOUR = 10;
const HOUR_MS = 60 * 60 * 1000;

/** Dentro da transacao, antes de gravar: confere os limites e devolve a gravacao do contador. */
const checkClientLimit = async (tx, uid) => {
  const ref = db.collection('slotLocks').doc('cliente_' + uid);
  const lock = await tx.get(ref);
  const since = Date.now() - HOUR_MS;
  const recent = ((lock.exists && lock.get('recent')) || []).filter((t) => t > since);
  if (recent.length >= MAX_BOOKINGS_HOUR) {
    throw new HttpsError('resource-exhausted', 'Você fez muitos agendamentos em pouco tempo. Espere um pouco e tente de novo.');
  }
  const today = nowInBrazil().date;
  const snap = await tx.get(db.collection('appointments').where('clientId', '==', uid).where('status', 'in', OPEN));
  const open = new Set(snap.docs
    .filter((d) => d.get('date') >= today && !['owner', 'professional'].includes(d.get('createdBy')))
    .map((d) => d.get('packageId') || d.id));
  if (open.size >= MAX_OPEN_BOOKINGS) {
    throw new HttpsError('resource-exhausted', 'Você já tem ' + MAX_OPEN_BOOKINGS + ' agendamentos em aberto. Cancele um ou espere o próximo atendimento para marcar outro.');
  }
  return () => tx.set(ref, { recent: [...recent, Date.now()], updatedAt: FieldValue.serverTimestamp() });
};

/** O profissional faz este servico? (cadastro dele e escolha do dono em Gerenciar Servicos) */
const checkDoesService = (prof, svc, professionalId, serviceId) => {
  const off = (list, id) => Array.isArray(list) && list.length > 0 && !list.includes(id);
  if (off(prof.services, serviceId) || off(svc.professionalIds, professionalId)) {
    throw new HttpsError('failed-precondition', 'Este profissional não realiza esse serviço.');
  }
};

// ---------- horarios livres ----------
exports.horariosLivres = onCall({ region: REGION }, async (req) => {
  console.log('horariosLivres chamada', JSON.stringify({ logado: !!req.auth, dados: req.data || null }));
  if (!req.auth) {
    throw new HttpsError('unauthenticated', 'Faça login para ver os horários.');
  }
  const data = req.data || {};
  const professionalId = data.professionalId;
  const date = data.date;
  if (!isId(professionalId) || !isDate(date)) {
    throw new HttpsError('invalid-argument', 'Profissional ou data inválidos.');
  }
  const durationMin = Math.min(Math.max(parseDurationMin(data.durationMin), 5), 720);
  const stepMin = [15, 30, 60].includes(Number(data.stepMin)) ? Number(data.stepMin) : 30;
  const ignoreId = isId(data.ignoreAppointmentId) ? data.ignoreAppointmentId : null;

  const { prof, biz, wh } = await loadProfessionalAndHours(professionalId);
  // deslocamento: vem do cadastro ou, ao remarcar, do proprio agendamento
  const home = homeConfig(biz);
  let travelMin = home && (home.onlyHome || data.home === true) ? home.travelMin : 0;
  if (ignoreId) {
    const old = await db.collection('appointments').doc(ignoreId).get();
    travelMin = old.exists && old.get('businessId') === prof.businessId ? Number(old.get('travelMin')) || 0 : travelMin;
  }
  const snap = await appointmentsOfDay(professionalId, date).get();
  const slots = computeFreeSlots({
    prof, wh, date, durationMin, stepMin, travelMin,
    busy: busyFromDocs(snap.docs, ignoreId),
  });
  const w = resolveDayWindow(prof, wh, date);
  console.log('horariosLivres', JSON.stringify({
    uid: req.auth.uid, professionalId: professionalId, nome: prof.name || '', date: date,
    durationMin: durationMin, livres: slots.length,
    horarioProprio: !!prof.schedule, diasNoHorario: prof.schedule ? Object.keys(prof.schedule) : [],
    diaDaSemana: weekdayKey(date), horarioDoDia: prof.schedule ? (prof.schedule[weekdayKey(date)] || null) : null,
    bloqueios: Array.isArray(prof.blockedDates) ? prof.blockedDates : [],
    janelaUsada: w,
  }));
  return { slots };
});

// ---------- criar agendamento do cliente ----------
const readAddress = (raw) => {
  const address = typeof raw.address === 'string' ? raw.address.trim() : '';
  const reference = typeof raw.reference === 'string' ? raw.reference.trim() : '';
  if (address.length < 8 || address.length > 200 || reference.length > 120) {
    throw new HttpsError('invalid-argument', 'Digite o endereço completo: rua, número e bairro.');
  }
  return { address, reference };
};

// o dono mudou o valor com a tela do cliente aberta: nao cobra diferente do que ele viu
const checkFee = (seen, fee, message) => {
  if (typeof seen !== 'number' || !isFinite(seen) || Math.abs(seen - fee) >= 0.01) {
    throw new HttpsError('failed-precondition', message);
  }
};

// leva e traz: so pet shop com a opcao ligada; a taxa vem do cadastro, nao do aparelho
const readTransport = (raw, biz) => {
  if (raw === undefined || raw === null) {
    return null;
  }
  const cfg = biz.petTransport || {};
  const home = homeConfig(biz);
  if (!isPetShop(biz) || cfg.enabled !== true || (home && home.onlyHome)) {
    throw new HttpsError('failed-precondition', 'Este estabelecimento não oferece leva e traz no momento.');
  }
  if (typeof raw !== 'object' || !['both', 'pickup', 'dropoff'].includes(raw.type)) {
    throw new HttpsError('invalid-argument', 'Escolha como o pet vai.');
  }
  const { address, reference } = readAddress(raw);
  const value = Number(raw.type === 'both' ? cfg.roundTrip : cfg.oneWay);
  const fee = value > 0 ? Math.round(value * 100) / 100 : 0;
  checkFee(raw.fee, fee, 'O valor do leva e traz mudou. Atualize a página e confira de novo.');
  return { type: raw.type, fee: fee, address: address, reference: reference };
};

// atendimento na casa do cliente: null = no endereco do pet shop
const readHomeVisit = (raw, biz) => {
  const cfg = homeConfig(biz);
  if (raw === undefined || raw === null) {
    if (cfg && cfg.onlyHome) {
      throw new HttpsError('failed-precondition', 'Este pet shop atende na casa do cliente. Agende pelo site e informe o seu endereço.');
    }
    return null;
  }
  if (!cfg) {
    throw new HttpsError('failed-precondition', 'Este estabelecimento não atende na casa do cliente no momento.');
  }
  if (typeof raw !== 'object') {
    throw new HttpsError('invalid-argument', 'Digite o seu endereço.');
  }
  const { address, reference } = readAddress(raw);
  checkFee(raw.fee, cfg.fee, 'O valor do deslocamento mudou. Atualize a página e confira de novo.');
  return { fee: cfg.fee, address: address, reference: reference };
};

// divide o preco do pacote pelas sessoes sem perder centavos: 100 em 3 = 33,34 + 33,33 + 33,33
const splitPrice = (total, n) => {
  const cents = Math.round(total * 100);
  const base = Math.floor(cents / n);
  return Array.from({ length: n }, (_, i) => (base + (i < cents - base * n ? 1 : 0)) / 100);
};

exports.criarAgendamento = onCall({ region: REGION }, async (req) => {
  console.log('criarAgendamento chamada', JSON.stringify({ logado: !!req.auth }));
  if (!req.auth) {
    throw new HttpsError('unauthenticated', 'Faça login para agendar.');
  }
  const uid = req.auth.uid;
  const data = req.data || {};
  const { businessId, serviceId, professionalId } = data;
  const sessions = Array.isArray(data.sessions) ? data.sessions : [];

  if (!isId(businessId) || !isId(serviceId) || !isId(professionalId)) {
    throw new HttpsError('invalid-argument', 'Dados do agendamento inválidos.');
  }
  if (sessions.length < 1 || sessions.length > 30 ||
      sessions.some((s) => !s || !isDate(s.date) || !isTime(s.time))) {
    throw new HttpsError('invalid-argument', 'Escolha a data e o horário do agendamento.');
  }

  const [bizSnap, svcSnap, profSnap, userSnap] = await Promise.all([
    db.collection('businesses').doc(businessId).get(),
    db.collection('businesses').doc(businessId).collection('services').doc(serviceId).get(),
    db.collection('professionals').doc(professionalId).get(),
    db.collection('users').doc(uid).get(),
  ]);

  if (!bizSnap.exists) {
    throw new HttpsError('not-found', 'Estabelecimento não encontrado.');
  }
  const biz = bizSnap.data() || {};
  if (biz.active === false || biz.suspendedForPayment === true) {
    throw new HttpsError('failed-precondition', 'Este estabelecimento não está recebendo agendamentos no momento.');
  }
  if (!svcSnap.exists || (svcSnap.data() || {}).active === false) {
    throw new HttpsError('failed-precondition', 'Este serviço não está mais disponível.');
  }
  const transport = readTransport(data.transport, biz);
  const homeVisit = readHomeVisit(data.homeVisit, biz);
  if (transport && homeVisit) {
    throw new HttpsError('invalid-argument', 'Escolha leva e traz ou atendimento em casa.');
  }
  const travelMin = homeVisit ? homeConfig(biz).travelMin : 0;
  const svc = svcSnap.data() || {};
  if (!profSnap.exists) {
    throw new HttpsError('not-found', 'Profissional não encontrado.');
  }
  const prof = profSnap.data() || {};
  if (prof.businessId !== businessId || prof.active === false) {
    throw new HttpsError('failed-precondition', 'Este profissional não está disponível.');
  }
  checkDoesService(prof, svc, professionalId, serviceId);

  const required = Number(svc.numSessions) > 1 ? Number(svc.numSessions) : 1;
  if (sessions.length !== required) {
    throw new HttpsError('invalid-argument',
      required > 1 ? 'Escolha ' + required + ' horários para este pacote.' : 'Escolha um horário.');
  }

  const duration = parseDurationMin(svc.duration);
  checkOverlap(sessions, duration + travelMin);
  sessions.sort(byDate);

  const promo = svc.isPromotionActive && Number(svc.promotionalPrice) > 0 ? Number(svc.promotionalPrice) : 0;
  const fullPrice = promo || Number(svc.price) || 0;
  // o dono mudou o preco com a tela aberta: o cliente confere de novo antes de confirmar
  // (o aplicativo ainda nao manda o preco que o cliente viu)
  if (data.price !== undefined && data.price !== null) {
    checkFee(data.price, fullPrice, 'O preço deste serviço mudou. Confira o novo valor e confirme de novo.');
  }
  const prices = splitPrice(fullPrice, sessions.length);
  // promocao guardada no agendamento: o card continua mostrando a % depois que ela acaba
  const tablePrice = Number(svc.price) || 0;
  const hasDiscount = promo > 0 && promo < tablePrice;
  const oldPrices = splitPrice(tablePrice, sessions.length);

  const user = userSnap.exists ? userSnap.data() || {} : {};
  const email = (req.auth.token && req.auth.token.email) || user.email || '';
  const clientName = user.name || user.displayName || (req.auth.token && req.auth.token.name) ||
    (email ? email.split('@')[0] : '') || 'Cliente';

  const wh = biz.workingHours || {};
  const packageId = sessions.length > 1 ? db.collection('appointments').doc().id : null;

  const ids = await db.runTransaction(async (tx) => {
    const countBooking = await checkClientLimit(tx, uid);
    const lockRefs = await reserveSlots(tx, { prof, wh, professionalId, sessions, duration, travelMin });
    countBooking();
    const now = FieldValue.serverTimestamp();
    lockRefs.forEach((r) => saveLock(tx, r, professionalId));

    const created = [];
    for (const [i, s] of sessions.entries()) {
      const ref = db.collection('appointments').doc();
      created.push(ref.id);
      const appt = {
        businessId: businessId,
        businessName: biz.name || 'Estabelecimento',
        serviceId: serviceId,
        serviceName: svc.name || 'Serviço',
        professionalId: professionalId,
        professionalName: prof.name || 'Profissional',
        clientId: uid,
        clientEmail: email,
        clientName: clientName,
        clientPhone: user.phone || '',
        date: s.date,
        time: s.time,
        price: prices[i],
        duration: String(duration),
        status: 'scheduled',
        notes: '',
        reminderSent: false,
        createdBy: 'client',
        createdAt: now,
        updatedAt: now,
      };
      if (hasDiscount) {
        appt.originalPrice = oldPrices[i];
        appt.discountPercentage = Math.round(Number(svc.discountPercentage)) || Math.round((1 - promo / tablePrice) * 100);
      }
      if (homeVisit) {
        appt.homeVisit = homeVisit;
        appt.travelMin = travelMin;
      }
      if (transport) {
        appt.transport = transport;
      }
      if (packageId) {
        appt.packageId = packageId;
        appt.sessionNumber = i + 1;
        appt.sessionCount = sessions.length;
      }
      tx.set(ref, appt);
    }
    return created;
  });

  console.log('criarAgendamento', JSON.stringify({ uid: uid, professionalId: professionalId, ids: ids }));
  return { ids: ids };
});

// ---------- equipe: encaixe, remarcar e reabrir ----------
const isAdminUser = async (uid) => {
  const u = await db.collection('users').doc(uid).get();
  return u.exists && u.get('role') === 'admin';
};

/** Quem chamou: 'owner' (dono ou admin), 'professional' (so na propria agenda) ou erro. */
const staffRole = async (uid, biz, professionalId, prof) => {
  if (biz.ownerId === uid || await isAdminUser(uid)) {
    return 'owner';
  }
  if (professionalId && prof && prof.accessUserId === uid && prof.appAccess === true) {
    return 'professional';
  }
  throw new HttpsError('permission-denied', 'Você não tem permissão para mexer nesta agenda.');
};

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

exports.criarEncaixe = onCall({ region: REGION }, async (req) => {
  if (!req.auth) {
    throw new HttpsError('unauthenticated', 'Entre na sua conta para marcar.');
  }
  const uid = req.auth.uid;
  const data = req.data || {};
  const { businessId, serviceId, professionalId } = data;
  const sessions = Array.isArray(data.sessions) ? data.sessions.map((s) => ({ date: s && s.date, time: s && s.time })) : [];
  if (!isId(businessId) || !isId(serviceId) || !isId(professionalId)) {
    throw new HttpsError('invalid-argument', 'Dados do encaixe inválidos.');
  }
  if (!sessions.length || sessions.length > 30 || sessions.some((s) => !isDate(s.date) || !isTime(s.time))) {
    throw new HttpsError('invalid-argument', 'Escolha a data e o horário.');
  }
  const clientName = text(data.clientName, 80);
  if (clientName.length < 2) {
    throw new HttpsError('invalid-argument', 'Digite o nome do cliente.');
  }
  const [{ prof, biz, wh }, svcSnap] = await Promise.all([
    loadProfessionalAndHours(professionalId),
    db.collection('businesses').doc(businessId).collection('services').doc(serviceId).get(),
  ]);
  if (prof.businessId !== businessId) {
    throw new HttpsError('failed-precondition', 'Este profissional não está disponível.');
  }
  const role = await staffRole(uid, biz, professionalId, prof);
  if (prof.active === false) {
    throw new HttpsError('failed-precondition', 'Este profissional está desativado.');
  }
  if (!svcSnap.exists || svcSnap.get('active') === false) {
    throw new HttpsError('failed-precondition', 'Este serviço não está mais disponível.');
  }
  const svc = svcSnap.data() || {};
  checkDoesService(prof, svc, professionalId, serviceId);

  const total = Math.max(1, Math.floor(Number(svc.numSessions) || 1));
  if (sessions.length > total) {
    throw new HttpsError('invalid-argument', 'Este serviço tem ' + total + (total > 1 ? ' sessões.' : ' sessão.'));
  }
  const cfg = homeConfig(biz);
  const homeVisit = cfg && data.homeVisit
    ? { fee: cfg.fee, address: text(data.homeVisit.address, 200), reference: '' } : null;
  const travelMin = cfg && (cfg.onlyHome || homeVisit) ? cfg.travelMin : 0;
  const duration = parseDurationMin(svc.duration);
  checkOverlap(sessions, duration + travelMin);
  sessions.sort(byDate);
  const promo = svc.isPromotionActive && Number(svc.promotionalPrice) > 0 ? Number(svc.promotionalPrice) : 0;
  const fullPrice = promo || Number(svc.price) || 0;
  checkFee(data.price, fullPrice, 'O preço deste serviço mudou. Confira o novo valor e salve de novo.');
  const prices = splitPrice(fullPrice, total);

  const ids = await db.runTransaction(async (tx) => {
    const lockRefs = await reserveSlots(tx, { prof, wh, professionalId, sessions, duration, travelMin });
    lockRefs.forEach((r) => saveLock(tx, r, professionalId));
    const now = FieldValue.serverTimestamp();
    const packageId = sessions.length > 1 ? db.collection('appointments').doc().id : null;
    return sessions.map((s, i) => {
      const ref = db.collection('appointments').doc();
      tx.set(ref, {
        businessId: businessId,
        businessName: biz.name || 'Estabelecimento',
        serviceId: serviceId,
        serviceName: svc.name || 'Serviço',
        professionalId: professionalId,
        professionalName: prof.name || 'Profissional',
        clientId: uid,
        clientName: clientName,
        clientPhone: text(data.clientPhone, 30),
        date: s.date,
        time: s.time,
        price: prices[i],
        duration: String(duration),
        status: 'confirmed',
        notes: '',
        ...(packageId ? { packageId: packageId, sessionNumber: i + 1, sessionCount: sessions.length } : {}),
        ...(homeVisit ? { homeVisit: homeVisit, travelMin: travelMin } : {}),
        createdBy: role,
        updatedBy: uid,
        createdAt: now,
        updatedAt: now,
      });
      return ref.id;
    });
  });
  console.log('criarEncaixe', JSON.stringify({ uid: uid, professionalId: professionalId, ids: ids }));
  return { ids: ids };
});

/** Agendamento + quem esta mexendo nele. */
const loadForStaff = async (req) => {
  if (!req.auth) {
    throw new HttpsError('unauthenticated', 'Entre na sua conta para continuar.');
  }
  const id = (req.data || {}).id;
  if (!isId(id)) {
    throw new HttpsError('invalid-argument', 'Agendamento inválido.');
  }
  const ref = db.collection('appointments').doc(id);
  const snap = await ref.get();
  if (!snap.exists) {
    throw new HttpsError('not-found', 'Agendamento não encontrado.');
  }
  const appt = snap.data() || {};
  const [bizSnap, profSnap] = await Promise.all([
    db.collection('businesses').doc(String(appt.businessId || '-')).get(),
    db.collection('professionals').doc(String(appt.professionalId || '-')).get(),
  ]);
  const biz = (bizSnap.exists && bizSnap.data()) || {};
  const prof = profSnap.exists ? profSnap.data() || {} : null;
  const role = await staffRole(req.auth.uid, biz, appt.professionalId, prof);
  return { ref, appt, biz, prof, role, uid: req.auth.uid };
};

// novo dia e horario e, se o dono quiser, outro profissional da equipe
exports.remarcarAgendamento = onCall({ region: REGION }, async (req) => {
  const { date, time } = req.data || {};
  if (!isDate(date) || !isTime(time)) {
    throw new HttpsError('invalid-argument', 'Escolha a data e o horário.');
  }
  const { ref, appt, biz, prof, role, uid } = await loadForStaff(req);
  const wanted = (req.data || {}).professionalId;
  const professionalId = isId(wanted) ? wanted : appt.professionalId;
  let target = prof;
  if (professionalId !== appt.professionalId) {
    if (role !== 'owner') {
      throw new HttpsError('permission-denied', 'Só o dono pode passar o atendimento para outro profissional.');
    }
    const [p, svc] = await Promise.all([
      db.collection('professionals').doc(professionalId).get(),
      db.collection('businesses').doc(appt.businessId).collection('services').doc(String(appt.serviceId || '-')).get(),
    ]);
    target = p.exists ? p.data() || {} : null;
    if (!target || target.businessId !== appt.businessId || target.active === false) {
      throw new HttpsError('failed-precondition', 'Este profissional não está disponível.');
    }
    checkDoesService(target, svc.exists ? svc.data() || {} : {}, professionalId, appt.serviceId);
  }
  if (!target) {
    throw new HttpsError('failed-precondition', 'O profissional deste agendamento saiu da equipe. Escolha outro.');
  }
  await db.runTransaction(async (tx) => {
    const now = await tx.get(ref);
    if (!now.exists || !OPEN.includes(now.get('status'))) {
      throw new HttpsError('failed-precondition', 'Este agendamento não está mais em aberto.');
    }
    const lockRefs = await reserveSlots(tx, {
      prof: target, wh: biz.workingHours || {}, professionalId, sessions: [{ date, time }],
      duration: parseDurationMin(appt.duration), travelMin: Number(appt.travelMin) || 0, ignoreId: ref.id,
    });
    lockRefs.forEach((r) => saveLock(tx, r, professionalId));
    tx.update(ref, {
      date: date,
      time: time,
      status: 'confirmed',
      professionalId: professionalId,
      professionalName: target.name || appt.professionalName || 'Profissional',
      rescheduledBy: role,
      // os lembretes valem de novo para o novo horario
      reminderSent: false,
      reminderSoonSent: false,
      professionalReminderSent: false,
      updatedBy: uid,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
  return { ok: true };
});

// desfaz Concluido, Nao veio ou Cancelado marcado por engano
exports.reabrirAgendamento = onCall({ region: REGION }, async (req) => {
  const { ref, uid } = await loadForStaff(req);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const a = snap.data() || {};
    if (!['completed', 'no_show', 'cancelled'].includes(a.status)) {
      throw new HttpsError('failed-precondition', 'Este agendamento já está em aberto.');
    }
    if (a.status === 'cancelled' && a.cancelledBy === 'client') {
      throw new HttpsError('failed-precondition', 'Foi o cliente que cancelou. Combine com ele e marque um novo horário.');
    }
    if (a.reviewed === true) {
      throw new HttpsError('failed-precondition', 'O cliente já avaliou este atendimento, então ele não pode ser desfeito.');
    }
    if (a.status === 'cancelled') {
      const lock = lockRef(a.professionalId, a.date);
      await tx.get(lock);
      const day = await tx.get(appointmentsOfDay(a.professionalId, a.date));
      const start = toMinutes(a.time);
      const end = start + parseDurationMin(a.duration);
      const travel = Number(a.travelMin) || 0;
      if (busyFromDocs(day.docs, ref.id).some(([s, f, t]) => start < f + Math.max(t, travel) && end + Math.max(t, travel) > s)) {
        throw new HttpsError('already-exists', 'Esse horário já foi ocupado por outro cliente. Marque em outro horário.');
      }
      saveLock(tx, lock, a.professionalId);
    }
    tx.update(ref, {
      status: 'confirmed',
      cancelledBy: FieldValue.delete(),
      cancelledAt: FieldValue.delete(),
      updatedBy: uid,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
  return { ok: true };
});

// ---------- nota do estabelecimento e do profissional ----------
// Conta todas as avaliacoes aprovadas. So esta funcao (e o admin) escreve a nota.
exports.notaAvaliacoes = onDocumentWritten({ document: 'businesses/{businessId}/reviews/{reviewId}', region: REGION }, async (event) => {
  const before = (event.data && event.data.before && event.data.before.exists && event.data.before.data()) || {};
  const after = (event.data && event.data.after && event.data.after.exists && event.data.after.data()) || {};
  if (['status', 'rating', 'professionalRating', 'professionalId'].every((k) => before[k] === after[k])) {
    return; // so mudou a resposta ou o texto
  }
  if (before.status !== 'approved' && after.status !== 'approved') {
    return;
  }
  const bizRef = db.collection('businesses').doc(event.params.businessId);
  const proIds = Array.from(new Set([before.professionalId, after.professionalId].filter(isId)));
  await db.runTransaction(async (tx) => {
    const biz = await tx.get(bizRef);
    const snap = await tx.get(bizRef.collection('reviews').where('status', '==', 'approved'));
    const pros = await Promise.all(proIds.map((id) => tx.get(db.collection('professionals').doc(id))));
    const all = snap.docs.map((d) => d.data());
    const avg = (list, k) => (list.length ? list.reduce((s, r) => s + (Number(r[k]) || 0), 0) / list.length : 0);
    if (biz.exists) {
      tx.update(bizRef, { rating: avg(all, 'rating'), reviewCount: all.length });
    }
    pros.forEach((p) => {
      if (!p.exists) return;
      const mine = all.filter((r) => r.professionalId === p.id && Number(r.professionalRating) > 0);
      tx.update(p.ref, { rating: avg(mine, 'professionalRating'), reviewsCount: mine.length });
    });
  });
});

// ---------- conversa com o suporte ----------
// A propria pessoa abre a dela; o admin abre a de qualquer pessoa (data.target).
exports.abrirSuporte = onCall({ region: REGION }, async (req) => {
  if (!req.auth) {
    throw new HttpsError('unauthenticated', 'Entre na sua conta para falar com o suporte.');
  }
  const data = req.data || {};
  const target = isId(data.target) ? data.target : req.auth.uid;
  if (target !== req.auth.uid && !(await isAdminUser(req.auth.uid))) {
    throw new HttpsError('permission-denied', 'Você não pode abrir esta conversa.');
  }
  const id = 'suporte_' + target;
  const ref = db.collection('chats').doc(id);
  if ((await ref.get()).exists) {
    return { id: id };
  }
  const admins = (await db.collection('users').where('role', '==', 'admin').get()).docs.map((d) => d.id).filter((u) => u !== target);
  if (!admins.length) {
    throw new HttpsError('failed-precondition', 'Não foi possível abrir a conversa com o suporte.');
  }
  // a pessoa vem primeiro: a notificacao vai para o primeiro participante que nao e quem enviou
  const chat = {
    participants: [target, ...admins], ownerId: target, clientId: admins[0], support: true, lastMessage: null,
    updatedAt: FieldValue.serverTimestamp(),
  };
  if (isId(data.businessId)) {
    chat.businessId = data.businessId;
  }
  if (text(data.businessName, 120)) {
    chat.businessName = text(data.businessName, 120);
  }
  await ref.create(chat).catch((err) => {
    if (err.code !== 6) throw err; // aberta ao mesmo tempo em outro aparelho
  });
  return { id: id };
});

// ---------- avisos ao cliente quando o agendamento muda ----------
const NOTICE_TYPES = ['confirmed', 'cancelled', 'completed', 'no_show'];
const INVALID_TOKEN_CODES = [
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
];

const pushToUser = async (uid, title, body, data) => {
  try {
    const snap = await db.collection('users').doc(uid).collection('tokens').get();
    const entries = snap.docs
      .map((d) => ({ token: d.get('token') || d.id, ref: d.ref }))
      .filter((e) => !!e.token);
    if (!entries.length) {
      console.log('pushToUser', JSON.stringify({ uid: uid, titulo: title, aparelhos: 0 }));
      return;
    }
    const res = await getMessaging().sendEachForMulticast({
      tokens: entries.map((e) => e.token),
      notification: { title: title, body: body },
      data: data || {},
      android: { priority: 'high', notification: { channelId: 'default', sound: 'default' } },
    });
    console.log('pushToUser', JSON.stringify({
      uid: uid, titulo: title, aparelhos: entries.length,
      entregues: res.successCount, falhas: res.failureCount,
      erros: res.responses.filter((r) => !r.success).map((r) => (r.error && r.error.code) || '?'),
    }));
    await Promise.all(res.responses.map((r, i) =>
      (!r.success && r.error && INVALID_TOKEN_CODES.includes(r.error.code)
        ? entries[i].ref.delete().catch(() => null)
        : null)));
  } catch (err) {
    console.error('pushToUser', uid, err);
  }
};

const proUser = async (professionalId) => {
  if (!isId(professionalId)) return null;
  const p = await db.collection('professionals').doc(professionalId).get();
  return p.exists && p.get('appAccess') === true ? p.get('accessUserId') || null : null;
};

const notifyProfessionals = async (before, after, id) => {
  const data = { appointmentId: id, screen: 'ProfessionalAgenda', type: 'rescheduled' };
  const who = (after.clientName || 'Cliente') + ', ' + (after.serviceName || 'atendimento');
  const when = formatBr(after.date) + ' às ' + after.time;
  const now = await proUser(after.professionalId);
  const changed = before.professionalId !== after.professionalId;
  if (now && now !== after.updatedBy) {
    await pushToUser(now, changed ? 'Atendimento passado para você' : 'Horário alterado', who + ': ' + when + '.', data);
  }
  if (changed) {
    const old = await proUser(before.professionalId);
    if (old && old !== after.updatedBy) {
      await pushToUser(old, 'Atendimento saiu da sua agenda',
        who + ' (' + formatBr(before.date) + ' às ' + before.time + ') agora é com ' + (after.professionalName || 'outro profissional') + '.', data);
    }
  }
};

exports.avisosAgendamento = onDocumentUpdated({ document: 'appointments/{id}', region: REGION }, async (event) => {
  const before = (event.data && event.data.before && event.data.before.data()) || {};
  const after = (event.data && event.data.after && event.data.after.data()) || {};
  const statusChanged = before.status !== after.status;
  const proChanged = before.professionalId !== after.professionalId;
  const timeChanged = before.date !== after.date || before.time !== after.time;
  // so interessa mudanca de status ou de horario (as gravacoes desta funcao nao mexem nisso)
  if (!statusChanged && !timeChanged && !proChanged) {
    return;
  }
  // troca de horario ou de profissional: avisa quem atende, menos quem fez a mudanca
  if (timeChanged || proChanged) {
    await notifyProfessionals(before, after, event.params.id);
  }
  // encaixe do profissional ou agendamento manual do dono: o "cliente" e quem marcou
  if (!after.clientId || after.createdBy === 'professional' || after.createdBy === 'owner') {
    return;
  }
  // o proprio cliente cancelou: nao precisa avisar ele
  if (statusChanged && after.status === 'cancelled' && after.cancelledBy === 'client' && !timeChanged) {
    return;
  }
  const moved = timeChanged || proChanged;
  const type = moved ? 'rescheduled' : after.status;
  if (!moved && !NOTICE_TYPES.includes(type)) {
    return;
  }
  // concluido ou falta desfeito pela equipe: some o aviso antigo e nao manda outro
  if (!moved && type === 'confirmed' && ['completed', 'no_show'].includes(before.status)) {
    await event.data.after.ref.update({ clientUnread: false });
    return;
  }

  const now = FieldValue.serverTimestamp();
  const update = { clientUnread: true, clientNotice: { type: type, at: now } };
  if (timeChanged) {
    update.previousDate = before.date || null;
    update.previousTime = before.time || null;
    update.rescheduledAt = now;
  }
  await event.data.after.ref.update(update);
  console.log('avisosAgendamento', JSON.stringify({ id: event.params.id, type: type }));

  if (moved) {
    await pushToUser(
      after.clientId,
      timeChanged ? 'Horário alterado' : 'Profissional alterado',
      'Seu agendamento em ' + (after.businessName || 'o estabelecimento') + (timeChanged ? ' foi remarcado para ' : ' continua em ') +
        formatBr(after.date) + ' às ' + after.time + (proChanged ? ', agora com ' + (after.professionalName || 'outro profissional') : '') + '.',
      { appointmentId: event.params.id, screen: 'Appointments', type: 'rescheduled' },
    );
  }
});

// ---------- lembretes do horario (cliente e profissional) ----------
// Roda a cada 15 minutos. Cliente: lembrete antecipado (padrao 24h antes, ou o tempo que o
// estabelecimento configurou) e outro 1h antes. Profissional com acesso ao app: 1h antes.
// So vale para agendamento ja confirmado.
const BRT_OFFSET_MIN = 180; // Brasilia = UTC-3

const apptEpoch = (date, time) => {
  const [y, m, d] = String(date).split('-').map(Number);
  const [h, mi] = String(time || '00:00').split(':').map(Number);
  if (!y || !m || !d) {
    return NaN;
  }
  return Date.UTC(y, m - 1, d, h || 0, mi || 0) + BRT_OFFSET_MIN * 60000;
};

const addDays = (date, n) => {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
};

const dayLabel = (date, today) => {
  if (date === today) {
    return 'Hoje';
  }
  if (date === addDays(today, 1)) {
    return 'Amanhã';
  }
  return 'Em ' + formatBr(date);
};

exports.lembretesAgendamento = onSchedule(
  { schedule: 'every 15 minutes', timeZone: TZ, region: REGION },
  async () => {
    const now = Date.now();
    const today = nowInBrazil().date;
    const days = [today, addDays(today, 1), addDays(today, 2)];
    const snap = await db.collection('appointments').where('date', 'in', days).get();
    const bizCache = {};
    const profCache = {};
    let sent = 0;

    for (const docSnap of snap.docs) {
      const a = docSnap.data() || {};
      // pedido que o estabelecimento ainda nao aceitou nao tem lembrete para ninguem
      if (a.status !== 'confirmed') {
        continue;
      }
      const minutesUntil = (apptEpoch(a.date, a.time) - now) / 60000;
      if (!(minutesUntil > 0)) {
        continue;
      }
      try {
        if (a.businessId && !(a.businessId in bizCache)) {
          const b = await db.collection('businesses').doc(a.businessId).get();
          bizCache[a.businessId] = b.exists ? b.data() || {} : {};
        }
        const biz = bizCache[a.businessId] || {};
        const notif = biz.notifications || {};
        const remindClient = notif.reminderEnabled !== false && a.createdBy !== 'professional' && a.createdBy !== 'owner' && !!a.clientId;
        // cadastros antigos nasceram com 60, pensado em minutos: vale o padrao de 1 dia
        const chosen = Number(notif.reminderTime);
        const earlyHours = chosen > 1 && chosen <= 48 ? chosen : 24;
        const where = (a.businessName || biz.name || 'o estabelecimento');
        const what = (a.serviceName || 'seu atendimento');
        const update = {};

        // lembrete antecipado do cliente (janela de 1h depois de cruzar o tempo configurado)
        if (remindClient && !a.reminderSent && minutesUntil <= earlyHours * 60 && minutesUntil > earlyHours * 60 - 60 &&
            minutesUntil > 75) {
          await pushToUser(a.clientId, 'Lembrete de agendamento',
            dayLabel(a.date, today) + ' às ' + a.time + ': ' + what + ' em ' + where +
              (a.professionalName ? ' com ' + a.professionalName : '') + '.',
            { appointmentId: docSnap.id, screen: 'Appointments', type: 'reminder' });
          update.reminderSent = true;
          sent++;
        }

        // 1h antes: cliente
        if (remindClient && !a.reminderSoonSent && minutesUntil <= 60) {
          await pushToUser(a.clientId, 'Seu horário está chegando',
            'Às ' + a.time + ': ' + what + ' em ' + where + '. Não se atrase!',
            { appointmentId: docSnap.id, screen: 'Appointments', type: 'reminder_soon' });
          update.reminderSoonSent = true;
          update.reminderSent = true;
          sent++;
        }

        // 1h antes: profissional (se ele tem acesso ao app)
        if (a.professionalId && !a.professionalReminderSent && minutesUntil <= 60) {
          if (!(a.professionalId in profCache)) {
            const p = await db.collection('professionals').doc(a.professionalId).get();
            profCache[a.professionalId] = p.exists ? p.data() || {} : {};
          }
          const prof = profCache[a.professionalId] || {};
          if (prof.appAccess === true && prof.accessUserId) {
            await pushToUser(prof.accessUserId, 'Próximo atendimento',
              'Às ' + a.time + ': ' + (a.clientName || 'Cliente') + ' - ' + what + '.',
              { appointmentId: docSnap.id, screen: 'ProfessionalAgenda', type: 'reminder_professional' });
            sent++;
          }
          update.professionalReminderSent = true;
        }

        if (Object.keys(update).length) {
          await docSnap.ref.update(update);
        }
      } catch (err) {
        console.error('lembretesAgendamento', docSnap.id, err);
      }
    }
    console.log('lembretesAgendamento', JSON.stringify({ verificados: snap.size, enviados: sent }));
  },
);

// ---------- mensagens nao lidas do chat ----------
// Cada mensagem nova soma 1 em chats/{id}.unread.{quem recebe}. Quem abre a conversa zera o seu.
exports.mensagensNaoLidas = onDocumentCreated(
  { document: 'chats/{chatId}/messages/{messageId}', region: REGION },
  async (event) => {
    const msg = (event.data && event.data.data()) || {};
    const chatRef = db.collection('chats').doc(event.params.chatId);
    const chat = await chatRef.get();
    if (!chat.exists) {
      return;
    }
    const participants = (chat.data() || {}).participants || [];
    const recipients = participants.filter((p) => p && p !== msg.senderId);
    if (!recipients.length) {
      return;
    }
    const update = { lastMessageSenderId: msg.senderId || null };
    recipients.forEach((r) => {
      update['unread.' + r] = FieldValue.increment(1);
    });
    // guarda o nome de quem escreveu: o outro lado nao le o cadastro (telefone e e-mail) dele
    if (isId(msg.senderId) && !((chat.data() || {}).names || {})[msg.senderId]) {
      const u = await db.collection('users').doc(msg.senderId).get();
      if (u.exists && u.get('name')) {
        update['names.' + msg.senderId] = u.get('name');
      }
    }
    await chatRef.update(update);
  },
);

// ---------- contador de agendamentos do estabelecimento ----------
// Mantem businesses/{id}.appointmentsCount, mostrado nos cards do site. Conta tudo que
// nao foi cancelado, recusado, falta ou pendente (mesma regra do selo AgendMy).
// O Admin > Selo AgendMy recalcula o valor exato ao abrir.
const NAO_CONTA = ['cancelled', 'canceled', 'rejected', 'no_show', 'pending'];
const contaAgendamento = (a) => !!(a && a.businessId && !NAO_CONTA.includes(String(a.status || '')));

exports.contarAgendamentos = onDocumentWritten({ document: 'appointments/{id}', region: REGION }, async (event) => {
  const before = event.data && event.data.before && event.data.before.exists ? event.data.before.data() : null;
  const after = event.data && event.data.after && event.data.after.exists ? event.data.after.data() : null;
  const delta = new Map();
  if (contaAgendamento(before)) delta.set(before.businessId, (delta.get(before.businessId) || 0) - 1);
  if (contaAgendamento(after)) delta.set(after.businessId, (delta.get(after.businessId) || 0) + 1);
  for (const [businessId, n] of delta) {
    if (!n) continue;
    try {
      await db.doc(`businesses/${businessId}`).update({ appointmentsCount: FieldValue.increment(n) });
    } catch (e) {
      console.warn('contarAgendamentos: nao atualizou', businessId, e && e.message);
    }
  }
});

// ---------- contas (Painel Admin) ----------
// Ajuda o cliente ou o dono com o login: ver o e-mail de acesso, trocar o e-mail e criar uma
// senha nova. A senha atual nao pode ser vista por ninguem (o Firebase guarda so o hash dela).
// So admin chama; cada alteracao fica registrada em adminLog, sem a senha.
const isEmail = (s) => typeof s === 'string' && s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

const AUTH_ERRORS = {
  'auth/email-already-exists': ['already-exists', 'Esse e-mail já está em uso em outra conta.'],
  'auth/invalid-email': ['invalid-argument', 'E-mail inválido.'],
  'auth/invalid-password': ['invalid-argument', 'Senha inválida. Use pelo menos 8 caracteres.'],
  'auth/user-not-found': ['not-found', 'Esta pessoa não tem mais uma conta de acesso.'],
};
const authFail = (err) => {
  const known = AUTH_ERRORS[err && err.code];
  if (known) {
    return new HttpsError(known[0], known[1]);
  }
  console.error('adminConta', err);
  return new HttpsError('internal', 'Não foi possível concluir. Tente de novo.');
};

exports.adminConta = onCall({ region: REGION }, async (req) => {
  if (!req.auth) {
    throw new HttpsError('unauthenticated', 'Faça login para continuar.');
  }
  const adminUid = req.auth.uid;
  const me = await db.collection('users').doc(adminUid).get();
  if (!me.exists || me.get('role') !== 'admin') {
    throw new HttpsError('permission-denied', 'Só o administrador pode fazer isso.');
  }
  const { uid, action } = req.data || {};
  if (!isId(uid) || !['ver', 'email', 'senha'].includes(action)) {
    throw new HttpsError('invalid-argument', 'Pedido inválido.');
  }

  const userRef = db.collection('users').doc(uid);
  const [account, userSnap] = await Promise.all([
    getAuth().getUser(uid).catch((e) => { throw authFail(e); }),
    userRef.get(),
  ]);

  if (action === 'ver') {
    return {
      email: account.email || '',
      disabled: account.disabled === true,
      lastLogin: account.metadata.lastSignInTime || null,
      createdAt: account.metadata.creationTime || null,
    };
  }

  // a conta de um administrador so muda por ele mesmo, em Editar Perfil
  if (userSnap.exists && userSnap.get('role') === 'admin') {
    throw new HttpsError('failed-precondition', 'Contas de administrador só podem ser alteradas em Editar Perfil.');
  }

  const now = FieldValue.serverTimestamp();
  const log = { action, targetUid: uid, targetName: (userSnap.exists && userSnap.get('name')) || '', adminUid, at: now };

  if (action === 'email') {
    const email = String((req.data || {}).email || '').trim().toLowerCase();
    if (!isEmail(email)) {
      throw new HttpsError('invalid-argument', 'E-mail inválido.');
    }
    await getAuth().updateUser(uid, { email, emailVerified: false }).catch((e) => { throw authFail(e); });
    if (userSnap.exists) {
      await userRef.update({ email });
    }
    await db.collection('adminLog').add({ ...log, oldEmail: account.email || '', newEmail: email });
    await pushToUser(uid, 'Seu e-mail de acesso mudou', 'O suporte do AgendMy trocou o e-mail da sua conta. Se não foi você que pediu, fale com o suporte.', { type: 'account' });
    return { email };
  }

  const password = (req.data || {}).password;
  if (typeof password !== 'string' || password.length < 8 || password.length > 100) {
    throw new HttpsError('invalid-argument', 'A senha precisa ter pelo menos 8 caracteres.');
  }
  await getAuth().updateUser(uid, { password }).catch((e) => { throw authFail(e); });
  // sai dos aparelhos que estavam conectados com a senha antiga
  await getAuth().revokeRefreshTokens(uid).catch((e) => console.warn('adminConta: revogar', uid, e && e.message));
  await db.collection('adminLog').add(log);
  await pushToUser(uid, 'Sua senha foi alterada', 'O suporte do AgendMy criou uma senha nova para a sua conta. Se não foi você que pediu, fale com o suporte.', { type: 'account' });
  return { email: account.email || '' };
});
