// Cloud Functions do AgendMy - mensalidade dos estabelecimentos (codebase "pagamentos").
//   - assinaturaMensal: o dono assina no cartao, gera o Pix do mes, cancela e consulta;
//     o admin liga e desliga a cobranca
//   - mercadoPagoAviso: endereco que o Mercado Pago chama quando algo muda
//   - cobrancaDiaria: todo dia as 7h confere o que o aviso possa ter perdido, lembra
//     do Pix e marca atraso (a suspensao continua na rotinaAssinaturas, as 8h)
// Os dados do cartao ficam so no Mercado Pago. As colecoes cobrancas, cobrancaPagamentos
// e cobrancaConfig nao tem regra no firestore.rules: so estas funcoes leem e escrevem.
const crypto = require('crypto');
const { onCall, onRequest, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { defineSecret } = require('firebase-functions/params');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getMessaging } = require('firebase-admin/messaging');
const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore');

initializeApp();
const db = getFirestore();

const MP_ACCESS_TOKEN = defineSecret('MP_ACCESS_TOKEN');
const MP_WEBHOOK_SECRET = defineSecret('MP_WEBHOOK_SECRET');

const REGION = 'southamerica-east1';
const SITE = 'https://agendmy.com.br';
const API = (process.env.FUNCTIONS_EMULATOR === 'true' && process.env.MP_API_BASE) || 'https://api.mercadopago.com';
const DAY_MS = 24 * 60 * 60 * 1000;
// PRECO: este e o unico lugar para trocar (a tela do site mostra o que esta aqui).
// introMonths = 0 cobra fullPrice desde o primeiro mes. Quem ja assina no cartao passa
// para o preco novo na conferencia diaria: avise os donos antes de publicar a troca.
const PLAN = { introPrice: 39.9, introMonths: 2, fullPrice: 59.9 };
const PIX_VALID_MS = 3 * DAY_MS;
// o cartao e cobrado algumas horas depois do vencimento: espera antes de marcar atraso
const CARD_SLACK_MS = 2 * DAY_MS;
const DEAD = ['cancelled', 'finished'];

// ---------- utilitarios ----------
const isId = (s) => typeof s === 'string' && s.length > 0 && s.length < 200 && !s.includes('/');
const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 254;
const millis = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : 0);
const money = (v) => 'R$ ' + v.toFixed(2).replace('.', ',');
const priceFor = (paidCount) => (paidCount < PLAN.introMonths ? PLAN.introPrice : PLAN.fullPrice);
const cobrancaRef = (businessId) => db.collection('cobrancas').doc(businessId);
const businessRef = (businessId) => db.collection('businesses').doc(businessId);

// mesmo dia do mes seguinte; 31 vira o ultimo dia quando o mes e mais curto
const addMonth = (ms) => {
  const d = new Date(ms);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return d.getTime();
};

// data no horario de Brasilia, no formato que o Mercado Pago pede
const mpDate = (ms) => new Date(ms - 3 * 60 * 60 * 1000).toISOString().replace('Z', '-03:00');

const checkDigits = (n, weights) => {
  const sum = weights.reduce((s, w, i) => s + w * Number(n[i]), 0);
  return sum % 11 < 2 ? 0 : 11 - (sum % 11);
};
const docType = (n) => {
  if (/^(\d)\1+$/.test(n)) return null;
  if (n.length === 11) {
    const w = [10, 9, 8, 7, 6, 5, 4, 3, 2];
    return checkDigits(n, w) === Number(n[9]) && checkDigits(n, [11, ...w]) === Number(n[10]) ? 'CPF' : null;
  }
  if (n.length === 14) {
    const w = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    return checkDigits(n, w) === Number(n[12]) && checkDigits(n, [6, ...w]) === Number(n[13]) ? 'CNPJ' : null;
  }
  return null;
};

class MpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const mp = async (method, path, body) => {
  const headers = { Authorization: 'Bearer ' + MP_ACCESS_TOKEN.value().trim(), 'Content-Type': 'application/json' };
  if (method === 'POST') headers['X-Idempotency-Key'] = crypto.randomUUID();
  const res = await fetch(API + path, {
    method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new MpError(res.status, String(data.message || data.error || 'erro'));
  return data;
};

const notify = async (uid, title, body) => {
  if (!uid) return;
  try {
    const snap = await db.collection('users').doc(uid).collection('tokens').get();
    const tokens = snap.docs.map((d) => d.get('token') || d.id).filter(Boolean);
    if (!tokens.length) return;
    await getMessaging().sendEachForMulticast({
      tokens,
      notification: { title, body },
      data: { type: 'subscription' },
      android: { priority: 'high', notification: { channelId: 'default', sound: 'default' } },
    });
  } catch (err) {
    console.error('notify', uid, err);
  }
};

// ---------- pagamento confirmado ou devolvido ----------
// Grava cada pagamento uma vez so (o mesmo aviso pode chegar varias vezes).
const applyPayment = async (businessId, { id, method, amount, paidAt, nextAt }) => {
  const payRef = db.collection('cobrancaPagamentos').doc(String(id));
  const bizRef = businessRef(businessId);
  const done = await db.runTransaction(async (tx) => {
    const [pay, biz] = await Promise.all([tx.get(payRef), tx.get(bizRef)]);
    if (pay.exists || !biz.exists) return null;
    const sub = biz.get('subscription') || {};
    const start = Math.max(paidAt, millis(sub.paidUntil), sub.status === 'trial' ? millis(sub.trialEndsAt) : 0);
    // no cartao, vale a data da proxima cobranca que o Mercado Pago informa
    const until = nextAt && nextAt > paidAt + 20 * DAY_MS ? nextAt : addMonth(start);
    const paidCount = (Number(sub.paidCount) || 0) + 1;
    tx.set(payRef, {
      businessId, method, amount, status: 'approved', paidAt: Timestamp.fromMillis(paidAt), createdAt: FieldValue.serverTimestamp(),
    });
    tx.update(bizRef, {
      'subscription.status': 'active',
      'subscription.method': method,
      'subscription.paidCount': paidCount,
      'subscription.paidUntil': Timestamp.fromMillis(until),
      'subscription.overdueSince': null,
      'subscription.manualUntil': null,
      'subscription.lastNotice': '',
      ...(biz.get('suspendedForPayment') === true ? { suspendedForPayment: false, active: true } : {}),
    });
    return { paidCount, ownerId: biz.get('ownerId') };
  });
  if (!done) return null;
  const next = priceFor(done.paidCount);
  await notify(done.ownerId, 'Mensalidade paga', next !== priceFor(done.paidCount - 1)
    ? `Recebemos seu pagamento de ${money(amount)}. A partir da próxima, a mensalidade passa para ${money(next)}.`
    : `Recebemos seu pagamento de ${money(amount)}. Obrigado!`);
  return done;
};

// dinheiro devolvido ou contestado: a mensalidade deixa de valer
const revertPayment = async (id, status) => {
  const payRef = db.collection('cobrancaPagamentos').doc(String(id));
  await db.runTransaction(async (tx) => {
    const pay = await tx.get(payRef);
    if (!pay.exists || pay.get('status') !== 'approved') return;
    const bizRef = businessRef(pay.get('businessId'));
    const biz = await tx.get(bizRef);
    tx.update(payRef, { status, updatedAt: FieldValue.serverTimestamp() });
    if (!biz.exists) return;
    const sub = biz.get('subscription') || {};
    tx.update(bizRef, {
      'subscription.status': 'past_due',
      'subscription.overdueSince': Timestamp.now(),
      'subscription.paidUntil': null,
      'subscription.paidCount': Math.max(0, (Number(sub.paidCount) || 0) - 1),
    });
  });
};

// ---------- pix ----------
const handlePayment = async (payment) => {
  if (['refunded', 'charged_back'].includes(payment.status)) {
    await revertPayment(payment.id, payment.status);
    return;
  }
  // os pagamentos do cartao entram pelas faturas da assinatura (syncInvoice)
  const ref = String(payment.external_reference || '');
  if (payment.payment_method_id !== 'pix' || !ref.startsWith('pix:') || payment.status !== 'approved') return;
  const businessId = ref.slice(4);
  if (!isId(businessId)) return;
  await applyPayment(businessId, {
    id: payment.id, method: 'pix', amount: Number(payment.transaction_amount) || 0,
    paidAt: Date.parse(payment.date_approved) || Date.now(),
  });
  const snap = await cobrancaRef(businessId).get();
  if (snap.exists && String((snap.get('pix') || {}).id) === String(payment.id)) {
    await cobrancaRef(businessId).update({ pix: null });
  }
};

// ---------- cartao ----------
const cancelPreapproval = async (id) => {
  try {
    await mp('PUT', '/preapproval/' + id, { status: 'cancelled' });
  } catch (err) {
    // ja cancelada ou inexistente: segue
    const now = await mp('GET', '/preapproval/' + id).catch((e) => (e.status === 404 ? { status: 'cancelled' } : null));
    if (!now || !DEAD.includes(now.status)) throw err;
  }
};

const syncPreapproval = async (pre) => {
  const businessId = String(pre.external_reference || '');
  if (!isId(businessId)) return;
  const [cobSnap, bizSnap] = await Promise.all([cobrancaRef(businessId).get(), businessRef(businessId).get()]);
  const cob = cobSnap.data() || {};
  if (cob.preapprovalId !== pre.id) {
    if (pre.status !== 'authorized') return;
    // link antigo usado depois de gerar outro: nunca deixa duas assinaturas cobrando
    if (cob.cardStatus === 'authorized') {
      await cancelPreapproval(pre.id);
      return;
    }
    if (cob.preapprovalId) await cancelPreapproval(cob.preapprovalId);
  }
  if (!bizSnap.exists) {
    if (!DEAD.includes(pre.status)) await cancelPreapproval(pre.id);
    return;
  }
  const nextAt = Date.parse(pre.next_payment_date) || 0;
  await cobrancaRef(businessId).set({
    preapprovalId: pre.id,
    cardStatus: pre.status,
    cardAmount: Number((pre.auto_recurring || {}).transaction_amount) || null,
    nextPaymentAt: nextAt ? Timestamp.fromMillis(nextAt) : null,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });

  const sub = bizSnap.get('subscription') || {};
  if (pre.status === 'authorized' && cob.cardStatus !== 'authorized') {
    // no teste gratis o cartao ja fica valendo e a primeira cobranca e no fim do teste
    const trialEnd = sub.status === 'trial' ? millis(sub.trialEndsAt) : 0;
    await businessRef(businessId).update({
      'subscription.method': 'card',
      ...(trialEnd > Date.now() ? { 'subscription.status': 'active', 'subscription.paidUntil': Timestamp.fromMillis(trialEnd) } : {}),
    });
    await notify(bizSnap.get('ownerId'), 'Cartão cadastrado', 'A mensalidade do AgendMy será cobrada no seu cartão todo mês.');
  } else if (DEAD.includes(pre.status) && cob.cardStatus === 'authorized' && !cob.cancelRequested) {
    await businessRef(businessId).update({ 'subscription.method': null });
    await notify(bizSnap.get('ownerId'), 'Cobrança no cartão encerrada', 'Cadastre outro cartão ou pague com Pix em Minha Assinatura para continuar aparecendo.');
  }
};

// deixa o valor da assinatura igual ao preco do momento (muda depois do 3o pagamento)
const syncPrice = async (pre, paidCount) => {
  const price = priceFor(paidCount);
  if (pre.status !== 'authorized' || Number((pre.auto_recurring || {}).transaction_amount) === price) return;
  await mp('PUT', '/preapproval/' + pre.id, { auto_recurring: { transaction_amount: price, currency_id: 'BRL' } });
  await cobrancaRef(String(pre.external_reference)).set({ cardAmount: price }, { merge: true });
};

const syncInvoice = async (invoice, known) => {
  const payment = invoice.payment || {};
  if (payment.status !== 'approved' || !payment.id || !invoice.preapproval_id) return;
  const pre = known || await mp('GET', '/preapproval/' + invoice.preapproval_id);
  const businessId = String(pre.external_reference || '');
  if (!isId(businessId)) return;
  const done = await applyPayment(businessId, {
    id: payment.id, method: 'card', amount: Number(invoice.transaction_amount) || 0,
    paidAt: Date.parse(invoice.last_modified || invoice.debit_date) || Date.now(),
    nextAt: Date.parse(pre.next_payment_date) || 0,
  });
  if (done) await syncPrice(pre, done.paidCount);
};

// confere tudo de um negocio direto no Mercado Pago
const refresh = async (businessId) => {
  const cob = (await cobrancaRef(businessId).get()).data() || {};
  if (cob.pix && cob.pix.id) {
    await handlePayment(await mp('GET', '/v1/payments/' + cob.pix.id));
  }
  if (cob.preapprovalId && !DEAD.includes(cob.cardStatus)) {
    const pre = await mp('GET', '/preapproval/' + cob.preapprovalId);
    await syncPreapproval(pre);
    if (pre.status !== 'pending') {
      const list = await mp('GET', '/authorized_payments/search?preapproval_id=' + encodeURIComponent(pre.id));
      for (const invoice of list.results || []) await syncInvoice(invoice, pre);
      const paidCount = Number(((await businessRef(businessId).get()).get('subscription') || {}).paidCount) || 0;
      await syncPrice(pre, paidCount);
    }
  }
};

// ---------- tela do dono ----------
const isAdminUid = async (uid) => (await db.collection('users').doc(uid).get()).get('role') === 'admin';
const isOpen = async () => (await db.collection('cobrancaConfig').doc('geral').get()).get('aberta') === true;

const view = async (businessId, open) => {
  const [cobSnap, bizSnap, pays] = await Promise.all([
    cobrancaRef(businessId).get(), businessRef(businessId).get(),
    db.collection('cobrancaPagamentos').where('businessId', '==', businessId).get(),
  ]);
  const cob = cobSnap.data() || {};
  const sub = bizSnap.get('subscription') || {};
  const card = cob.cardStatus === 'authorized';
  const pix = cob.pix && cob.pix.expiresAt > Date.now() ? cob.pix : null;
  return {
    open,
    plan: PLAN,
    price: priceFor(Number(sub.paidCount) || 0),
    card,
    nextPaymentAt: card ? millis(cob.nextPaymentAt) || null : null,
    pix: pix ? { code: pix.code, image: pix.image, amount: pix.amount, expiresAt: pix.expiresAt } : null,
    payments: pays.docs
      .map((d) => ({ id: d.id, method: d.get('method'), amount: d.get('amount'), status: d.get('status'), paidAt: millis(d.get('paidAt')) }))
      .sort((a, b) => b.paidAt - a.paidAt).slice(0, 12),
  };
};

const newCard = async (businessId, sub, email) => {
  const cob = (await cobrancaRef(businessId).get()).data() || {};
  if (cob.cardStatus === 'authorized') {
    throw new HttpsError('failed-precondition', 'Você já tem um cartão cadastrado.');
  }
  if (cob.preapprovalId && !DEAD.includes(cob.cardStatus)) await cancelPreapproval(cob.preapprovalId);
  const price = priceFor(Number(sub.paidCount) || 0);
  // quem ainda esta no teste ou ja pagou o mes so e cobrado depois
  const start = Math.max(
    sub.status === 'trial' ? millis(sub.trialEndsAt) : 0,
    sub.status === 'active' ? Math.max(millis(sub.paidUntil), millis(sub.manualUntil)) : 0
  );
  const pre = await mp('POST', '/preapproval', {
    reason: 'AgendMy - mensalidade',
    external_reference: businessId,
    payer_email: email,
    back_url: SITE + '/negocio/assinatura',
    status: 'pending',
    auto_recurring: {
      frequency: 1, frequency_type: 'months', transaction_amount: price, currency_id: 'BRL',
      ...(start > Date.now() + 60 * 60 * 1000 ? { start_date: mpDate(start) } : {}),
    },
  });
  await cobrancaRef(businessId).set({
    preapprovalId: pre.id, cardStatus: pre.status || 'pending', cardAmount: price, nextPaymentAt: null, cancelRequested: false,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  return pre.init_point;
};

const newPix = async (businessId, sub, uid, documentNumber) => {
  const cob = (await cobrancaRef(businessId).get()).data() || {};
  if (cob.cardStatus === 'authorized') {
    throw new HttpsError('failed-precondition', 'Sua mensalidade está no cartão. Para pagar com Pix, cancele o cartão primeiro.');
  }
  if (sub.status === 'active' && millis(sub.paidUntil) > Date.now() + 10 * DAY_MS) {
    throw new HttpsError('failed-precondition', 'Sua mensalidade já está paga. O próximo Pix fica disponível 10 dias antes do vencimento.');
  }
  const price = priceFor(Number(sub.paidCount) || 0);
  if (cob.pix && cob.pix.amount === price && cob.pix.expiresAt > Date.now() + 60 * 60 * 1000) return;
  const number = String(documentNumber || '').replace(/\D/g, '');
  const type = docType(number);
  if (!type) throw new HttpsError('invalid-argument', 'Confira o CPF ou CNPJ.');
  const account = await getAuth().getUser(uid);
  const expiresAt = Date.now() + PIX_VALID_MS;
  const payment = await mp('POST', '/v1/payments', {
    transaction_amount: price,
    description: 'AgendMy - mensalidade',
    payment_method_id: 'pix',
    external_reference: 'pix:' + businessId,
    date_of_expiration: mpDate(expiresAt),
    payer: { email: account.email, identification: { type, number } },
  });
  const data = (payment.point_of_interaction || {}).transaction_data || {};
  if (!data.qr_code) throw new MpError(500, 'pix sem codigo');
  // o CPF/CNPJ vai so para o Mercado Pago, nao fica guardado aqui
  await cobrancaRef(businessId).set({
    pix: { id: String(payment.id), code: data.qr_code, image: data.qr_code_base64 || '', amount: price, expiresAt },
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
};

exports.assinaturaMensal = onCall({ region: REGION, secrets: [MP_ACCESS_TOKEN], timeoutSeconds: 60 }, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Faça login para continuar.');
  const uid = req.auth.uid;
  const { action, businessId, email, document: documentNumber, aberta } = req.data || {};
  const adminUser = await isAdminUid(uid);

  if (action === 'config') {
    if (!adminUser) throw new HttpsError('permission-denied', 'Só o administrador pode fazer isso.');
    if (typeof aberta === 'boolean') {
      await db.collection('cobrancaConfig').doc('geral').set({ aberta, by: uid, at: FieldValue.serverTimestamp() });
      await db.collection('adminLog').add({ action: aberta ? 'cobranca-ligada' : 'cobranca-desligada', adminUid: uid, at: FieldValue.serverTimestamp() });
    }
    return { open: await isOpen() };
  }

  if (!isId(businessId) || !['ver', 'cartao', 'pix', 'cancelar'].includes(action)) {
    throw new HttpsError('invalid-argument', 'Pedido inválido.');
  }
  const biz = await businessRef(businessId).get();
  const owner = biz.exists && biz.get('ownerId') === uid;
  if (!owner && !(adminUser && action === 'ver')) {
    throw new HttpsError('permission-denied', 'Só o dono do estabelecimento pode pagar a mensalidade.');
  }
  // com a cobranca desligada, so o administrador testa
  const open = adminUser || await isOpen();

  if (action === 'ver') {
    if (open) await refresh(businessId).catch((err) => console.error('refresh', businessId, err.status, err.message));
    return view(businessId, open);
  }

  const sub = biz.get('subscription') || {};
  try {
    if (action === 'cancelar') {
      const cob = (await cobrancaRef(businessId).get()).data() || {};
      if (cob.preapprovalId && !DEAD.includes(cob.cardStatus)) {
        await cancelPreapproval(cob.preapprovalId);
        await cobrancaRef(businessId).set({ cardStatus: 'cancelled', cancelRequested: true, nextPaymentAt: null }, { merge: true });
        await businessRef(businessId).update({ 'subscription.method': null });
      }
      return view(businessId, open);
    }
    if (!open) throw new HttpsError('failed-precondition', 'O pagamento da assinatura ainda não foi liberado.');
    if (sub.exempt === true) throw new HttpsError('failed-precondition', 'Este negócio não paga mensalidade.');
    if (action === 'cartao') {
      const payer = String(email || '').trim().toLowerCase();
      if (!isEmail(payer)) throw new HttpsError('invalid-argument', 'E-mail inválido.');
      return { url: await newCard(businessId, sub, payer) };
    }
    await newPix(businessId, sub, uid, documentNumber);
    return view(businessId, open);
  } catch (err) {
    if (err instanceof HttpsError) throw err;
    console.error('assinaturaMensal', action, businessId, err.status, err.message);
    throw new HttpsError('unavailable', 'O Mercado Pago não respondeu como esperado. Tente de novo em alguns minutos.');
  }
});

// ---------- avisos do Mercado Pago ----------
const validSignature = (req, dataId) => {
  const parts = Object.fromEntries(String(req.get('x-signature') || '').split(',').map((p) => p.trim().split('=')));
  if (!parts.ts || !parts.v1) return false;
  const requestId = req.get('x-request-id');
  const manifest = (dataId ? `id:${dataId.toLowerCase()};` : '') + (requestId ? `request-id:${requestId};` : '') + `ts:${parts.ts};`;
  const expected = crypto.createHmac('sha256', MP_WEBHOOK_SECRET.value().trim()).update(manifest).digest();
  const received = Buffer.from(parts.v1, 'hex');
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
};

exports.mercadoPagoAviso = onRequest(
  { region: REGION, secrets: [MP_ACCESS_TOKEN, MP_WEBHOOK_SECRET], maxInstances: 5 },
  async (req, res) => {
    const id = String(req.query['data.id'] || '');
    if (req.method !== 'POST' || !validSignature(req, id)) {
      res.status(401).send('assinatura invalida');
      return;
    }
    const type = String((req.body || {}).type || req.query.type || '');
    try {
      // o aviso so diz o que mudou; o estado de verdade e buscado no Mercado Pago
      if (/^[A-Za-z0-9-]+$/.test(id)) {
        if (type === 'payment') await handlePayment(await mp('GET', '/v1/payments/' + id));
        else if (type === 'subscription_preapproval') await syncPreapproval(await mp('GET', '/preapproval/' + id));
        else if (type === 'subscription_authorized_payment') await syncInvoice(await mp('GET', '/authorized_payments/' + id));
      }
      res.status(200).send('ok');
    } catch (err) {
      if (err.status === 404) {
        res.status(200).send('nao encontrado');
        return;
      }
      console.error('mercadoPagoAviso', type, id, err.status, err.message);
      res.status(500).send('erro'); // o Mercado Pago tenta de novo
    }
  }
);

// ---------- conferencia diaria ----------
const daily = async (docSnap) => {
  const b = docSnap.data() || {};
  const id = docSnap.id;
  const cob = (await cobrancaRef(id).get()).data() || {};
  const cardOn = cob.preapprovalId && !DEAD.includes(cob.cardStatus);

  if ((b.subscription || {}).exempt === true) {
    if (cardOn) {
      await cancelPreapproval(cob.preapprovalId);
      await cobrancaRef(id).set({ cardStatus: 'cancelled', cancelRequested: true, nextPaymentAt: null }, { merge: true });
      await docSnap.ref.update({ 'subscription.method': null });
    }
    return;
  }
  // sem conseguir falar com o Mercado Pago, nao marca ninguem como atrasado
  if (cardOn || cob.pix) await refresh(id);

  const sub = (await docSnap.ref.get()).get('subscription') || {};
  const until = millis(sub.paidUntil);
  if (sub.status !== 'active' || !until || millis(sub.manualUntil)) return;
  const now = Date.now();
  const card = sub.method === 'card';
  const due = until + (card ? CARD_SLACK_MS : 0);
  if (now >= due) {
    await docSnap.ref.update({ 'subscription.status': 'past_due', 'subscription.overdueSince': Timestamp.fromMillis(due), 'subscription.lastNotice': 'unpaid' });
    await notify(b.ownerId, 'Mensalidade vencida', card
      ? 'Não conseguimos cobrar o seu cartão. Confira o cartão ou pague com Pix em Minha Assinatura.'
      : 'Pague com Pix ou cartão em Minha Assinatura para continuar aparecendo para os clientes.');
    return;
  }
  const daysLeft = Math.ceil((until - now) / DAY_MS);
  const key = 'pix-' + until + '-' + daysLeft;
  if (!card && [3, 1].includes(daysLeft) && sub.lastNotice !== key) {
    await docSnap.ref.update({ 'subscription.lastNotice': key });
    await notify(b.ownerId, 'Sua mensalidade vence em ' + daysLeft + (daysLeft === 1 ? ' dia' : ' dias'),
      'O Pix de ' + money(priceFor(Number(sub.paidCount) || 0)) + ' já está disponível em Minha Assinatura.');
  }
};

exports.cobrancaDiaria = onSchedule(
  { schedule: 'every day 07:00', timeZone: 'America/Sao_Paulo', region: REGION, secrets: [MP_ACCESS_TOKEN], timeoutSeconds: 540 },
  async () => {
    const snap = await db.collection('businesses').get();
    const known = new Set(snap.docs.map((d) => d.id));
    for (const docSnap of snap.docs) {
      try {
        await daily(docSnap);
      } catch (err) {
        console.error('cobrancaDiaria', docSnap.id, err.status, err.message);
      }
    }
    // negocio apagado: para de cobrar o cartao
    const cobs = await db.collection('cobrancas').where('cardStatus', '==', 'authorized').get();
    for (const c of cobs.docs.filter((d) => !known.has(d.id))) {
      try {
        await cancelPreapproval(c.get('preapprovalId'));
        await c.ref.update({ cardStatus: 'cancelled', cancelRequested: true });
      } catch (err) {
        console.error('cobrancaDiaria apagado', c.id, err.status, err.message);
      }
    }
  }
);
