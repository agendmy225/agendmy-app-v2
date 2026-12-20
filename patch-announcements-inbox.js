// patch-announcements-inbox.js
// Caixa de comunicados para clientes e donos:
//   1) types.ts: + rota Announcements
//   2) AppNavigator: tela Announcements nos dois fluxos (dono e cliente)
//   3) HomeScreen e OwnerHomeScreen: sino com contador ao lado do logo
//
// PRE-REQUISITOS (copiar antes):
//   src/services/announcements.ts
//   src/components/AnnouncementsBell.tsx
//   src/features/announcements/AnnouncementsScreen.tsx
//
// Uso: node patch-announcements-inbox.js

const fs = require('fs');
const path = require('path');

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
  fs.writeFileSync(file + '.bak-inbox-' + Date.now(), original, 'utf8');
  fs.writeFileSync(file, lines.join(eol), 'utf8');
  console.log('[' + rel + '] OK: ' + msgs.join('; '));
}

// ---------- 1) tipos ----------
edit('src/types/types.ts', (lines, msgs) => {
  if (lines.some((l) => l.trim().startsWith('Announcements: undefined'))) { return true; }
  const idx = lines.findIndex((l) => l.trim().startsWith('AdminNotifications: undefined;'));
  if (idx === -1) { msgs.push('AdminNotifications no tipo nao encontrado'); return false; }
  lines.splice(idx + 1, 0, indentOf(lines[idx]) + 'Announcements: undefined; // Caixa de comunicados (cliente e dono)');
  msgs.push('+ rota Announcements');
  return true;
});

// ---------- 2) navegacao ----------
edit('src/navigation/AppNavigator.tsx', (lines, msgs) => {
  if (lines.some((l) => l.includes('name="Announcements"'))) { return true; }
  const impIdx = lines.findIndex((l) => l.trim() === "import AdminNotificationsScreen from '../features/admin/AdminNotificationsScreen';");
  const ownerIdx = lines.findIndex((l) => l.trim() === '<Stack.Screen name="AdminNotifications" component={AdminNotificationsScreen} />');
  const clientIdx = lines.findIndex((l) => l.trim() === '<Stack.Screen name="ClientTabs" component={ClientTabNavigator} />');
  if (impIdx === -1 || ownerIdx === -1 || clientIdx === -1) {
    msgs.push('ancoras da navegacao nao encontradas');
    return false;
  }
  // de baixo para cima
  const ops = [
    { at: clientIdx, line: indentOf(lines[clientIdx]) + '<Stack.Screen name="Announcements" component={AnnouncementsScreen} />' },
    { at: ownerIdx, line: indentOf(lines[ownerIdx]) + '<Stack.Screen name="Announcements" component={AnnouncementsScreen} />' },
    { at: impIdx, line: "import AnnouncementsScreen from '../features/announcements/AnnouncementsScreen';" },
  ].sort((a, b) => b.at - a.at);
  ops.forEach((op) => lines.splice(op.at + 1, 0, op.line));
  msgs.push('tela Announcements no fluxo do dono e do cliente');
  return true;
});

// ---------- 3) sino nas telas iniciais ----------
function addBell(lines, msgs) {
  if (lines.some((l) => l.includes('<AnnouncementsBell />'))) { return true; }
  const impIdx = lines.findIndex((l) => l.includes("from '../services/categories';"));
  const logoIdx = lines.findIndex((l) =>
    l.includes("require('../assets/images/logo.png')") && l.includes('styles.headerLogo')
  );
  if (impIdx === -1 || logoIdx === -1) {
    msgs.push('import de categorias ou logo do topo nao encontrado');
    return false;
  }
  const ind = indentOf(lines[logoIdx]);
  const logoLine = lines[logoIdx].trim();
  lines.splice(
    logoIdx, 1,
    ind + "<View style={{ flexDirection: 'row', alignItems: 'center' }}>",
    ind + '  <AnnouncementsBell />',
    ind + '  ' + logoLine,
    ind + '</View>'
  );
  lines.splice(impIdx + 1, 0, "import AnnouncementsBell from '../components/AnnouncementsBell';");
  msgs.push('sino de comunicados ao lado do logo');
  return true;
}

edit('src/screens/HomeScreen.tsx', addBell);
edit('src/screens/OwnerHomeScreen.tsx', addBell);

console.log(errors === 0
  ? '\nConcluido sem erros. Rode npx tsc --noEmit para validar.'
  : '\nATENCAO: ' + errors + ' arquivo(s) com erro. Me mande esta saida.');
