// patch-subscription.js
// Fase A da assinatura dos donos (Inadimplentes):
//   1) functions-comunicados/index.js: + rotina diaria "rotinaAssinaturas"
//   2) firestore.rules: dono nao altera a propria assinatura nem se reativa
//   3) rotas OwnerSubscription e AdminOverdue
//   4) Painel Admin: secao Inadimplentes ativa
//   5) Meu Negocio: item "Minha Assinatura"
//   6) Tela inicial do dono: aviso da assinatura
//
// PRE-REQUISITOS (copiar antes):
//   src/services/subscription.ts
//   src/hooks/useMyBusiness.ts
//   src/components/SubscriptionBanner.tsx
//   src/features/subscription/OwnerSubscriptionScreen.tsx
//   src/features/admin/AdminOverdueScreen.tsx
//
// Uso: node patch-subscription.js

const fs = require('fs');
const path = require('path');

const INDEX_JS = "// Cloud Functions do AgendMy em Node.js (codebase \"comunicados\").\n//   - enviarComunicado: envia os comunicados do Painel Admin (push)\n//   - rotinaAssinaturas: todo dia as 8h cuida do teste gratis, lembretes,\n//     atraso e suspensao dos negocios\n// Ficam separadas das funcoes em Python (pasta functions), sem afeta-las.\nconst { onDocumentCreated } = require('firebase-functions/v2/firestore');\nconst { onSchedule } = require('firebase-functions/v2/scheduler');\nconst admin = require('firebase-admin');\n\nadmin.initializeApp();\n\nconst REGION = 'southamerica-east1';\nconst DAY_MS = 24 * 60 * 60 * 1000;\nconst PLAN = { trialDays: 30, graceDays: 5 };\n\nconst INVALID_TOKEN_CODES = [\n  'messaging/registration-token-not-registered',\n  'messaging/invalid-registration-token',\n];\n\n// ---------- envio de push ----------\nasync function sendToTokens(entries, title, body, data) {\n  let successCount = 0;\n  let failureCount = 0;\n  const invalidRefs = [];\n  for (let i = 0; i < entries.length; i += 500) {\n    const chunk = entries.slice(i, i + 500);\n    const result = await admin.messaging().sendEachForMulticast({\n      tokens: chunk.map((e) => e.token),\n      notification: { title: title, body: body },\n      data: data || {},\n      android: { priority: 'high', notification: { channelId: 'default', sound: 'default' } },\n    });\n    successCount += result.successCount;\n    failureCount += result.failureCount;\n    result.responses.forEach((r, idx) => {\n      const code = r.error && r.error.code;\n      if (!r.success && INVALID_TOKEN_CODES.includes(code)) {\n        invalidRefs.push(chunk[idx].ref);\n      }\n    });\n  }\n  await Promise.all(invalidRefs.map((r) => r.delete().catch(() => null)));\n  return { successCount: successCount, failureCount: failureCount, removed: invalidRefs.length };\n}\n\nasync function tokensOfUser(uid) {\n  const snap = await admin.firestore().collection('users').doc(uid).collection('tokens').get();\n  return snap.docs\n    .map((d) => ({ token: d.get('token') || d.id, ref: d.ref }))\n    .filter((e) => !!e.token);\n}\n\nasync function notifyUser(uid, title, body) {\n  if (!uid) {\n    return;\n  }\n  try {\n    const entries = await tokensOfUser(uid);\n    if (entries.length > 0) {\n      await sendToTokens(entries, title, body, { type: 'subscription' });\n    }\n  } catch (err) {\n    console.error('Erro ao notificar ' + uid + ':', err);\n  }\n}\n\n// ---------- comunicados ----------\nexports.enviarComunicado = onDocumentCreated(\n  { document: 'announcements/{id}', region: REGION },\n  async (event) => {\n    const snap = event.data;\n    if (!snap) {\n      return;\n    }\n    const announcement = snap.data() || {};\n    if (announcement.status && announcement.status !== 'pending') {\n      return;\n    }\n    const db = admin.firestore();\n    const ref = snap.ref;\n    try {\n      await ref.update({ status: 'sending' });\n\n      const audience = announcement.audience || 'all';\n      let usersQuery = db.collection('users');\n      if (audience === 'client' || audience === 'owner') {\n        usersQuery = usersQuery.where('userType', '==', audience);\n      }\n      const usersSnap = await usersQuery.select().get();\n      const uids = new Set(usersSnap.docs.map((d) => d.id));\n\n      const tokensSnap = await db.collectionGroup('tokens').get();\n      const entries = [];\n      const seen = new Set();\n      tokensSnap.docs.forEach((d) => {\n        const userDoc = d.ref.parent.parent;\n        if (!userDoc || !userDoc.parent || userDoc.parent.id !== 'users') {\n          return;\n        }\n        if (!uids.has(userDoc.id)) {\n          return;\n        }\n        const token = d.get('token') || d.id;\n        if (!token || seen.has(token)) {\n          return;\n        }\n        seen.add(token);\n        entries.push({ token: token, ref: d.ref });\n      });\n\n      const result = await sendToTokens(\n        entries,\n        announcement.title || 'AgendMy',\n        announcement.body || '',\n        { type: 'announcement', announcementId: event.params.id }\n      );\n\n      await ref.update({\n        status: 'sent',\n        recipients: uids.size,\n        tokens: entries.length,\n        successCount: result.successCount,\n        failureCount: result.failureCount,\n        removedTokens: result.removed,\n        sentAt: admin.firestore.FieldValue.serverTimestamp(),\n      });\n    } catch (err) {\n      console.error('Erro ao enviar comunicado:', err);\n      await ref.update({ status: 'error', errorMessage: String((err && err.message) || err) });\n    }\n  }\n);\n\n// ---------- assinaturas: rotina diaria ----------\nconst toMillis = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : null);\n\nexports.rotinaAssinaturas = onSchedule(\n  { schedule: 'every day 08:00', timeZone: 'America/Sao_Paulo', region: REGION },\n  async () => {\n    const db = admin.firestore();\n    const Timestamp = admin.firestore.Timestamp;\n    const now = Date.now();\n    const snap = await db.collection('businesses').get();\n    let changed = 0;\n\n    for (const docSnap of snap.docs) {\n      const b = docSnap.data() || {};\n      const sub = b.subscription || null;\n      const ownerId = b.ownerId;\n      const name = b.name || 'seu negocio';\n\n      try {\n        // 1) negocio sem assinatura: comeca o teste gratis agora\n        if (!sub || !sub.status) {\n          await docSnap.ref.update({\n            subscription: {\n              status: 'trial',\n              trialEndsAt: Timestamp.fromMillis(now + PLAN.trialDays * DAY_MS),\n              startedAt: Timestamp.fromMillis(now),\n              paidCount: 0,\n            },\n          });\n          changed++;\n          continue;\n        }\n\n        if (sub.exempt === true) {\n          continue;\n        }\n\n        const lastNotice = sub.lastNotice || '';\n        const setNotice = (key) => (key !== lastNotice ? { 'subscription.lastNotice': key } : null);\n\n        // 2) teste gratis\n        if (sub.status === 'trial') {\n          const end = toMillis(sub.trialEndsAt) || now;\n          const daysLeft = Math.ceil((end - now) / DAY_MS);\n          if (now >= end) {\n            await docSnap.ref.update({\n              'subscription.status': 'past_due',\n              'subscription.overdueSince': Timestamp.fromMillis(end),\n              'subscription.lastNotice': 'trial-ended',\n            });\n            await notifyUser(ownerId, 'Seu teste gratis terminou',\n              'Ative sua assinatura do AgendMy para ' + name + ' continuar aparecendo para os clientes.');\n            changed++;\n          } else if ([7, 3, 1].includes(daysLeft)) {\n            const upd = setNotice('trial-' + daysLeft);\n            if (upd) {\n              await docSnap.ref.update(upd);\n              await notifyUser(ownerId, 'Seu teste gratis termina em ' + daysLeft + ' dia(s)',\n                'Ative sua assinatura do AgendMy para nao perder nenhum agendamento.');\n            }\n          }\n          continue;\n        }\n\n        // 3) liberacao manual do admin que venceu\n        if (sub.status === 'active') {\n          const manualUntil = toMillis(sub.manualUntil);\n          if (manualUntil && now > manualUntil && !sub.preapprovalId) {\n            await docSnap.ref.update({\n              'subscription.status': 'past_due',\n              'subscription.overdueSince': Timestamp.fromMillis(manualUntil),\n              'subscription.manualUntil': null,\n            });\n            changed++;\n          }\n          continue;\n        }\n\n        // 4) pagamento pendente: lembretes e suspensao\n        if (sub.status === 'past_due') {\n          const since = toMillis(sub.overdueSince) || now;\n          const overdueDays = Math.floor((now - since) / DAY_MS);\n          if (overdueDays >= PLAN.graceDays) {\n            await docSnap.ref.update({\n              'subscription.status': 'suspended',\n              'subscription.suspendedAt': Timestamp.fromMillis(now),\n              'subscription.lastNotice': 'suspended',\n              suspendedForPayment: true,\n              active: false,\n            });\n            await notifyUser(ownerId, name + ' foi suspenso',\n              'Seu negocio nao esta mais aparecendo para os clientes. Ative a assinatura para voltar.');\n            changed++;\n          } else if ([1, 3].includes(overdueDays)) {\n            const left = PLAN.graceDays - overdueDays;\n            const upd = setNotice('overdue-' + overdueDays);\n            if (upd) {\n              await docSnap.ref.update(upd);\n              await notifyUser(ownerId, 'Pagamento pendente',\n                'Faltam ' + left + ' dia(s) para ' + name + ' ser suspenso. Ative sua assinatura no app.');\n            }\n          }\n        }\n      } catch (err) {\n        console.error('Erro na rotina do negocio ' + docSnap.id + ':', err);\n      }\n    }\n\n    console.log('rotinaAssinaturas: ' + snap.size + ' negocios verificados, ' + changed + ' atualizados');\n  }\n);\n";

let errors = 0;
const indentOf = (l) => l.match(/^(\s*)/)[1];

function edit(rel, fn) {
  const file = path.resolve(rel);
  if (!fs.existsSync(file)) {
    console.error('[' + rel + '] ERRO: arquivo nao encontrado');
    errors++;
    return;
  }
  const original = fs.readFileSync(file, 'utf8');
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  const lines = original.split(/\r?\n/);
  const msgs = [];
  const ok = fn(lines, msgs);
  if (!ok) {
    console.error('[' + rel + '] ERRO: ' + msgs.join('; ') + ' -- nada alterado neste arquivo');
    errors++;
    return;
  }
  if (msgs.length === 0) {
    console.log('[' + rel + '] (ja estava ok)');
    return;
  }
  fs.writeFileSync(file + '.bak-subscription-' + Date.now(), original, 'utf8');
  fs.writeFileSync(file, lines.join(eol), 'utf8');
  console.log('[' + rel + '] OK: ' + msgs.join('; '));
}

// ---------- 1) Cloud Functions ----------
(() => {
  const file = path.resolve('functions-comunicados/index.js');
  const original = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (original.includes('rotinaAssinaturas')) {
    console.log('[functions-comunicados/index.js] (ja estava ok)');
    return;
  }
  if (original) {
    fs.writeFileSync(file + '.bak-subscription-' + Date.now(), original, 'utf8');
  }
  fs.writeFileSync(file, INDEX_JS, 'utf8');
  console.log('[functions-comunicados/index.js] OK: + rotinaAssinaturas (comunicados mantidos)');
})();

// ---------- 2) regras ----------
edit('firestore.rules', (lines, msgs) => {
  const text = lines.join('\n');
  if (text.includes("affectedKeys().hasAny(['subscription', 'suspendedForPayment'])")) { return true; }
  const idx = lines.findIndex((l, i) =>
    l.trim() === 'allow update: if isAdmin() ||' &&
    (lines[i + 1] || '').trim() === '(signedIn() && resource.data.ownerId == request.auth.uid &&' &&
    (lines[i + 2] || '').trim() === 'request.resource.data.ownerId == resource.data.ownerId);'
  );
  if (idx === -1) { msgs.push('regra de update dos negocios nao encontrada'); return false; }
  const ind = indentOf(lines[idx]);
  lines.splice(idx, 3,
    ind + 'allow update: if isAdmin() ||',
    ind + '  (signedIn() && resource.data.ownerId == request.auth.uid &&',
    ind + '   request.resource.data.ownerId == resource.data.ownerId &&',
    ind + '   // o dono nao mexe na propria assinatura',
    ind + "   !request.resource.data.diff(resource.data).affectedKeys().hasAny(['subscription', 'suspendedForPayment']) &&",
    ind + '   // suspenso por falta de pagamento nao se reativa sozinho',
    ind + "   (resource.data.get('suspendedForPayment', false) != true ||",
    ind + "    request.resource.data.get('active', false) == resource.data.get('active', false)));"
  );
  msgs.push('dono nao altera assinatura nem se reativa');
  return true;
});

// ---------- 3) rotas ----------
edit('src/types/types.ts', (lines, msgs) => {
  if (lines.some((l) => l.trim().startsWith('OwnerSubscription: undefined'))) { return true; }
  const idx = lines.findIndex((l) => l.trim().startsWith('Announcements: undefined;'));
  if (idx === -1) { msgs.push('Announcements no tipo nao encontrado'); return false; }
  const ind = indentOf(lines[idx]);
  lines.splice(idx + 1, 0,
    ind + 'OwnerSubscription: undefined; // Dono: minha assinatura',
    ind + 'AdminOverdue: undefined; // Admin: inadimplentes');
  msgs.push('+ rotas OwnerSubscription e AdminOverdue');
  return true;
});

edit('src/navigation/AppNavigator.tsx', (lines, msgs) => {
  if (lines.some((l) => l.includes('name="OwnerSubscription"'))) { return true; }
  const impIdx = lines.findIndex((l) => l.trim() === "import AnnouncementsScreen from '../features/announcements/AnnouncementsScreen';");
  const scrIdx = lines.findIndex((l) => l.trim() === '<Stack.Screen name="AdminNotifications" component={AdminNotificationsScreen} />');
  if (impIdx === -1 || scrIdx === -1) { msgs.push('ancoras da navegacao nao encontradas'); return false; }
  const ind = indentOf(lines[scrIdx]);
  lines.splice(scrIdx + 1, 0,
    ind + '<Stack.Screen name="OwnerSubscription" component={OwnerSubscriptionScreen} />',
    ind + '<Stack.Screen name="AdminOverdue" component={AdminOverdueScreen} />');
  lines.splice(impIdx + 1, 0,
    "import OwnerSubscriptionScreen from '../features/subscription/OwnerSubscriptionScreen';",
    "import AdminOverdueScreen from '../features/admin/AdminOverdueScreen';");
  msgs.push('telas no fluxo do dono');
  return true;
});

// ---------- 4) painel admin ----------
edit('src/features/admin/AdminPanelScreen.tsx', (lines, msgs) => {
  const idx = lines.findIndex((l) => l.includes("id: 'overdue'") && l.includes("screen: 'AdminOverdue'"));
  if (idx === -1) { msgs.push('secao overdue nao encontrada'); return false; }
  if (lines[idx].includes('ready: true')) { return true; }
  lines[idx] = lines[idx].replace('ready: false', 'ready: true');
  msgs.push('secao Inadimplentes ativada');
  return true;
});

// ---------- 5) Meu Negocio ----------
edit('src/features/business/BusinessHubScreen.tsx', (lines, msgs) => {
  if (lines.some((l) => l.includes("screen: 'OwnerSubscription'"))) { return true; }
  const idx = lines.findIndex((l) => l.includes("id: 'settings'") && l.includes("screen: 'BusinessSettingsScreen'"));
  if (idx === -1) { msgs.push('item Configuracoes do menu nao encontrado'); return false; }
  lines.splice(idx + 1, 0,
    indentOf(lines[idx]) + "{ id: 'subscription', label: 'Minha Assinatura', icon: 'card-membership', screen: 'OwnerSubscription' },");
  msgs.push('+ item Minha Assinatura');
  return true;
});

// ---------- 6) tela inicial do dono ----------
edit('src/screens/OwnerHomeScreen.tsx', (lines, msgs) => {
  if (lines.some((l) => l.includes('<SubscriptionBanner />'))) { return true; }
  const impIdx = lines.findIndex((l) => l.trim() === "import AnnouncementsBell from '../components/AnnouncementsBell';");
  const scrollIdx = lines.findIndex((l) =>
    l.trim() === '<ScrollView style={styles.scrollContent} showsVerticalScrollIndicator={false}>');
  if (impIdx === -1 || scrollIdx === -1) { msgs.push('ancoras da tela inicial nao encontradas'); return false; }
  const childInd = indentOf(lines[scrollIdx + 1] || (indentOf(lines[scrollIdx]) + '  '));
  lines.splice(scrollIdx + 1, 0, childInd + '<SubscriptionBanner />');
  lines.splice(impIdx + 1, 0, "import SubscriptionBanner from '../components/SubscriptionBanner';");
  msgs.push('aviso da assinatura no topo');
  return true;
});

console.log(errors === 0
  ? '\nConcluido sem erros. Rode npx tsc --noEmit para validar.'
  : '\nATENCAO: ' + errors + ' arquivo(s) com erro. Me mande esta saida.');
