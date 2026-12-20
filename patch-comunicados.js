// patch-comunicados.js
// Comunicados (Painel Admin) + registro de notificacoes:
//   1) cria a pasta functions-comunicados (Cloud Function em Node.js)
//   2) firebase.json: adiciona o codebase "comunicados" (nao mexe no Python)
//   3) App.tsx: adiciona <PushRegistrar /> (registra o celular ao abrir o app)
//   4) Painel Admin: rota AdminNotifications + secao Comunicados ativa
//
// PRE-REQUISITOS (copiar antes):
//   src/components/PushRegistrar.tsx
//   src/services/adminAnnouncements.ts
//   src/features/admin/AdminNotificationsScreen.tsx
//
// Uso: node patch-comunicados.js

const fs = require('fs');
const path = require('path');

const INDEX_JS = "// Cloud Function \"enviarComunicado\" (codebase \"comunicados\", Node.js).\n// Disparada quando o Painel Admin cria um documento em announcements/{id}.\n// Busca os celulares do publico escolhido e envia a notificacao via FCM.\n// Fica separada das funcoes em Python (pasta functions), sem afeta-las.\nconst { onDocumentCreated } = require('firebase-functions/v2/firestore');\nconst admin = require('firebase-admin');\n\nadmin.initializeApp();\n\nconst INVALID_TOKEN_CODES = [\n  'messaging/registration-token-not-registered',\n  'messaging/invalid-registration-token',\n];\n\nexports.enviarComunicado = onDocumentCreated(\n  { document: 'announcements/{id}', region: 'southamerica-east1' },\n  async (event) => {\n    const snap = event.data;\n    if (!snap) {\n      return;\n    }\n    const announcement = snap.data() || {};\n    if (announcement.status && announcement.status !== 'pending') {\n      return;\n    }\n\n    const db = admin.firestore();\n    const ref = snap.ref;\n\n    try {\n      await ref.update({ status: 'sending' });\n\n      // 1) usuarios do publico escolhido\n      const audience = announcement.audience || 'all';\n      let usersQuery = db.collection('users');\n      if (audience === 'client' || audience === 'owner') {\n        usersQuery = usersQuery.where('userType', '==', audience);\n      }\n      const usersSnap = await usersQuery.select().get();\n      const uids = new Set(usersSnap.docs.map((d) => d.id));\n\n      // 2) aparelhos (users/{uid}/tokens/{token}) desses usuarios\n      const tokensSnap = await db.collectionGroup('tokens').get();\n      const entries = [];\n      const seen = new Set();\n      tokensSnap.docs.forEach((d) => {\n        const userDoc = d.ref.parent.parent;\n        if (!userDoc || !userDoc.parent || userDoc.parent.id !== 'users') {\n          return;\n        }\n        if (!uids.has(userDoc.id)) {\n          return;\n        }\n        const token = d.get('token') || d.id;\n        if (!token || seen.has(token)) {\n          return;\n        }\n        seen.add(token);\n        entries.push({ token: token, ref: d.ref });\n      });\n\n      // 3) envio em lotes de 500\n      let successCount = 0;\n      let failureCount = 0;\n      const invalidRefs = [];\n      for (let i = 0; i < entries.length; i += 500) {\n        const chunk = entries.slice(i, i + 500);\n        const result = await admin.messaging().sendEachForMulticast({\n          tokens: chunk.map((e) => e.token),\n          notification: {\n            title: announcement.title || 'AgendMy',\n            body: announcement.body || '',\n          },\n          data: { type: 'announcement', announcementId: event.params.id },\n          android: {\n            priority: 'high',\n            notification: { channelId: 'default', sound: 'default' },\n          },\n        });\n        successCount += result.successCount;\n        failureCount += result.failureCount;\n        result.responses.forEach((r, idx) => {\n          const code = r.error && r.error.code;\n          if (!r.success && INVALID_TOKEN_CODES.includes(code)) {\n            invalidRefs.push(chunk[idx].ref);\n          }\n        });\n      }\n\n      // 4) limpa aparelhos que desinstalaram o app\n      await Promise.all(invalidRefs.map((r) => r.delete().catch(() => null)));\n\n      await ref.update({\n        status: 'sent',\n        recipients: uids.size,\n        tokens: entries.length,\n        successCount: successCount,\n        failureCount: failureCount,\n        removedTokens: invalidRefs.length,\n        sentAt: admin.firestore.FieldValue.serverTimestamp(),\n      });\n    } catch (err) {\n      console.error('Erro ao enviar comunicado:', err);\n      await ref.update({\n        status: 'error',\n        errorMessage: String((err && err.message) || err),\n      });\n    }\n  }\n);\n";
const PACKAGE_JSON = {
  "name": "agendmy-comunicados",
  "private": true,
  "main": "index.js",
  "engines": {
    "node": "22"
  },
  "dependencies": {
    "firebase-admin": "^13.0.0",
    "firebase-functions": "^6.1.0"
  }
};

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
  fs.writeFileSync(file + '.bak-comunicados-' + Date.now(), original, 'utf8');
  fs.writeFileSync(file, lines.join(eol), 'utf8');
  console.log('[' + rel + '] OK: ' + msgs.join('; '));
}

// ---------- 1) pasta da Cloud Function ----------
const fnDir = path.resolve('functions-comunicados');
fs.mkdirSync(fnDir, { recursive: true });
fs.writeFileSync(path.join(fnDir, 'index.js'), INDEX_JS, 'utf8');
fs.writeFileSync(path.join(fnDir, 'package.json'), JSON.stringify(PACKAGE_JSON, null, 2) + '\n', 'utf8');
fs.writeFileSync(path.join(fnDir, '.gitignore'), 'node_modules/\n', 'utf8');
console.log('[functions-comunicados] OK: index.js, package.json e .gitignore criados');

// ---------- 2) firebase.json ----------
(() => {
  const file = path.resolve('firebase.json');
  const original = fs.readFileSync(file, 'utf8');
  const cfg = JSON.parse(original);
  let fns = cfg.functions;
  if (!Array.isArray(fns)) {
    fns = fns ? [fns] : [];
  }
  if (fns.some((f) => f.codebase === 'comunicados')) {
    console.log('[firebase.json] (codebase comunicados ja existe)');
    return;
  }
  fns.push({
    source: 'functions-comunicados',
    codebase: 'comunicados',
    runtime: 'nodejs22',
    ignore: ['node_modules', '.git', 'firebase-debug.log', 'firebase-debug.*.log'],
  });
  cfg.functions = fns;
  fs.writeFileSync(file + '.bak-comunicados-' + Date.now(), original, 'utf8');
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
  console.log('[firebase.json] OK: codebase "comunicados" adicionado (Python intacto)');
})();

// ---------- 3) App.tsx ----------
edit('App.tsx', (lines, msgs) => {
  if (lines.some((l) => l.includes('<PushRegistrar />'))) { return true; }
  const impIdx = lines.findIndex((l) => l.trim() === "import { LocationProvider } from './src/context/LocationContext';");
  const authIdx = lines.findIndex((l) => l.trim() === '<AuthProvider>');
  if (impIdx === -1 || authIdx === -1) { msgs.push('ancoras do App.tsx nao encontradas'); return false; }
  const childIndent = indentOf(lines[authIdx + 1] || (indentOf(lines[authIdx]) + '  '));
  lines.splice(authIdx + 1, 0, childIndent + '<PushRegistrar />');
  lines.splice(impIdx + 1, 0, "import PushRegistrar from './src/components/PushRegistrar';");
  msgs.push('PushRegistrar adicionado');
  return true;
});

// ---------- 4) painel admin ----------
edit('src/types/types.ts', (lines, msgs) => {
  if (lines.some((l) => l.includes('AdminNotifications: undefined'))) { return true; }
  const idx = lines.findIndex((l) => l.trim().startsWith('AdminCategories: undefined;'));
  if (idx === -1) { msgs.push('AdminCategories no tipo nao encontrado'); return false; }
  lines.splice(idx + 1, 0, indentOf(lines[idx]) + 'AdminNotifications: undefined; // Admin: comunicados');
  msgs.push('+ AdminNotifications no AppStackParamList');
  return true;
});

edit('src/navigation/AppNavigator.tsx', (lines, msgs) => {
  if (lines.some((l) => l.includes('name="AdminNotifications"'))) { return true; }
  const impIdx = lines.findIndex((l) => l.trim() === "import AdminCategoriesScreen from '../features/admin/AdminCategoriesScreen';");
  const scrIdx = lines.findIndex((l) => l.trim() === '<Stack.Screen name="AdminCategories" component={AdminCategoriesScreen} />');
  if (impIdx === -1 || scrIdx === -1) { msgs.push('ancoras do AdminCategories nao encontradas'); return false; }
  lines.splice(scrIdx + 1, 0, indentOf(lines[scrIdx]) + '<Stack.Screen name="AdminNotifications" component={AdminNotificationsScreen} />');
  lines.splice(impIdx + 1, 0, "import AdminNotificationsScreen from '../features/admin/AdminNotificationsScreen';");
  msgs.push('+ import e Stack.Screen AdminNotifications');
  return true;
});

edit('src/features/admin/AdminPanelScreen.tsx', (lines, msgs) => {
  const idx = lines.findIndex((l) => l.includes("id: 'notifications'") && l.includes("screen: 'AdminNotifications'"));
  if (idx === -1) { msgs.push('secao notifications nao encontrada'); return false; }
  if (lines[idx].includes('ready: true')) { return true; }
  lines[idx] = lines[idx].replace('ready: false', 'ready: true');
  msgs.push('secao Comunicados ativada');
  return true;
});

console.log(errors === 0
  ? '\nConcluido sem erros. Rode npx tsc --noEmit para validar.'
  : '\nATENCAO: ' + errors + ' arquivo(s) com erro. Me mande esta saida.');
