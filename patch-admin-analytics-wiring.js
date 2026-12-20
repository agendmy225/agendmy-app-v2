// patch-admin-analytics-wiring.js
// Liga a tela AdminAnalyticsScreen:
//   1) types.ts: + AdminAnalytics no AppStackParamList
//   2) AppNavigator.tsx: import + <Stack.Screen name="AdminAnalytics">
//   3) AdminPanelScreen.tsx: secao 'analytics' -> ready: true
//
// PRE-REQUISITOS:
//   src/services/adminAnalytics.ts
//   src/features/admin/AdminAnalyticsScreen.tsx
//
// Uso: node patch-admin-analytics-wiring.js

const fs = require('fs');
const path = require('path');

function patchFile(file, fn) {
  const abs = path.resolve(file);
  let content = fs.readFileSync(abs, 'utf8');
  const original = content;
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  content = fn(content, eol);
  if (content === original) {
    console.log('  (sem mudancas em ' + file + ')');
    return;
  }
  fs.writeFileSync(abs + '.bak-admanalytics-' + Date.now(), original, 'utf8');
  fs.writeFileSync(abs, content, 'utf8');
}

// 1) types.ts
console.log('\n[1] src/types/types.ts');
patchFile('src/types/types.ts', (content, eol) => {
  if (content.includes('AdminAnalytics: undefined')) {
    console.log('  (AdminAnalytics ja no tipo)');
    return content;
  }
  const anchor = '  AdminUsers: undefined; // Admin: lista de usuarios';
  if (content.includes(anchor)) {
    console.log('  + AdminAnalytics no AppStackParamList');
    return content.replace(anchor, anchor + eol + '  AdminAnalytics: undefined; // Admin: analytics');
  }
  console.warn('  AVISO: anchor (AdminUsers) nao bateu');
  return content;
});

// 2) AppNavigator.tsx
console.log('\n[2] src/navigation/AppNavigator.tsx');
patchFile('src/navigation/AppNavigator.tsx', (content, eol) => {
  let out = content;
  if (!out.includes('import AdminAnalyticsScreen')) {
    const impAnchor = "import AdminUsersScreen from '../features/admin/AdminUsersScreen';";
    if (out.includes(impAnchor)) {
      out = out.replace(impAnchor, impAnchor + eol + "import AdminAnalyticsScreen from '../features/admin/AdminAnalyticsScreen';");
      console.log('  + import AdminAnalyticsScreen');
    } else {
      console.warn('  AVISO: anchor do import nao bateu');
    }
  } else {
    console.log('  (import ja presente)');
  }
  if (!out.includes('name="AdminAnalytics"')) {
    const scrAnchor = '              <Stack.Screen name="AdminUsers" component={AdminUsersScreen} />';
    if (out.includes(scrAnchor)) {
      out = out.replace(scrAnchor, scrAnchor + eol + '              <Stack.Screen name="AdminAnalytics" component={AdminAnalyticsScreen} />');
      console.log('  + <Stack.Screen name="AdminAnalytics">');
    } else {
      console.warn('  AVISO: anchor do Stack.Screen nao bateu');
    }
  } else {
    console.log('  (Stack.Screen ja presente)');
  }
  return out;
});

// 3) AdminPanelScreen.tsx
console.log('\n[3] src/features/admin/AdminPanelScreen.tsx');
patchFile('src/features/admin/AdminPanelScreen.tsx', (content) => {
  const anchor = "{ id: 'analytics', label: 'Analytics', description: 'Por cidade e estado', icon: 'insights', screen: 'AdminAnalytics', ready: false },";
  const replacement = "{ id: 'analytics', label: 'Analytics', description: 'Por cidade e estado', icon: 'insights', screen: 'AdminAnalytics', ready: true },";
  if (content.includes(replacement)) {
    console.log('  (secao analytics ja ready: true)');
    return content;
  }
  if (content.includes(anchor)) {
    console.log('  + secao analytics -> ready: true');
    return content.replace(anchor, replacement);
  }
  console.warn('  AVISO: anchor da secao analytics nao bateu');
  return content;
});

console.log('\nConcluido. Rode npx tsc --noEmit para validar.');
