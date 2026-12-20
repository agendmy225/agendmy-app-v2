// patch-admin-users-wiring.js
// Liga a tela AdminUsersScreen:
//   1) types.ts: + AdminUsers no AppStackParamList
//   2) AppNavigator.tsx: import + <Stack.Screen name="AdminUsers">
//   3) AdminPanelScreen.tsx: secao 'users' -> ready: true
//      (+ remove o @ts-expect-error sem uso, se ainda existir)
//
// PRE-REQUISITOS:
//   src/services/adminUsers.ts
//   src/features/admin/AdminUsersScreen.tsx
//
// Uso: node patch-admin-users-wiring.js

const fs = require('fs');
const path = require('path');

function patchFile(file, fn) {
  const abs = path.resolve(file);
  let content = fs.readFileSync(abs, 'utf8');
  const original = content;
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  fs.writeFileSync(abs + '.bak-admusers-' + Date.now(), original, 'utf8');
  content = fn(content, eol);
  if (content === original) {
    console.log('  (sem mudancas em ' + file + ')');
    return;
  }
  fs.writeFileSync(abs, content, 'utf8');
}

// 1) types.ts
console.log('\n[1] src/types/types.ts');
patchFile('src/types/types.ts', (content, eol) => {
  if (content.includes('AdminUsers: undefined')) {
    console.log('  (AdminUsers ja no tipo)');
    return content;
  }
  const anchor = '  AdminEstablishments: undefined; // Admin: lista de estabelecimentos';
  if (content.includes(anchor)) {
    console.log('  + AdminUsers no AppStackParamList');
    return content.replace(anchor, anchor + eol + '  AdminUsers: undefined; // Admin: lista de usuarios');
  }
  console.warn('  AVISO: anchor (AdminEstablishments) nao bateu');
  return content;
});

// 2) AppNavigator.tsx
console.log('\n[2] src/navigation/AppNavigator.tsx');
patchFile('src/navigation/AppNavigator.tsx', (content, eol) => {
  let out = content;
  if (!out.includes('import AdminUsersScreen')) {
    const impAnchor = "import AdminEstablishmentsScreen from '../features/admin/AdminEstablishmentsScreen';";
    if (out.includes(impAnchor)) {
      out = out.replace(impAnchor, impAnchor + eol + "import AdminUsersScreen from '../features/admin/AdminUsersScreen';");
      console.log('  + import AdminUsersScreen');
    } else {
      console.warn('  AVISO: anchor do import nao bateu');
    }
  } else {
    console.log('  (import ja presente)');
  }
  if (!out.includes('name="AdminUsers"')) {
    const scrAnchor = '              <Stack.Screen name="AdminEstablishments" component={AdminEstablishmentsScreen} />';
    if (out.includes(scrAnchor)) {
      out = out.replace(scrAnchor, scrAnchor + eol + '              <Stack.Screen name="AdminUsers" component={AdminUsersScreen} />');
      console.log('  + <Stack.Screen name="AdminUsers">');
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
patchFile('src/features/admin/AdminPanelScreen.tsx', (content, eol) => {
  let out = content;
  const anchor = "{ id: 'users', label: 'Usuarios', description: 'Clientes e proprietarios', icon: 'people', screen: 'AdminUsers', ready: false },";
  const replacement = "{ id: 'users', label: 'Usuarios', description: 'Clientes e proprietarios', icon: 'people', screen: 'AdminUsers', ready: true },";
  if (out.includes(replacement)) {
    console.log('  (secao users ja ready: true)');
  } else if (out.includes(anchor)) {
    out = out.replace(anchor, replacement);
    console.log('  + secao users -> ready: true');
  } else {
    console.warn('  AVISO: anchor da secao users nao bateu');
  }

  // limpeza do ts-expect-error sem uso (linha a linha)
  const lines = out.split(/\r?\n/);
  let fixed = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes('// @ts-expect-error rotas de admin')) {
      lines[i] = lines[i].replace('// @ts-expect-error rotas de admin', '// rotas de admin');
      fixed++;
    }
    if (lines[i].trim() === 'navigation.navigate(section.screen);') {
      lines[i] = lines[i].replace('navigation.navigate(section.screen);', 'navigation.navigate(section.screen as never);');
      fixed++;
    }
  }
  if (fixed > 0) {
    console.log('  + removido @ts-expect-error sem uso');
    out = lines.join(eol);
  }
  return out;
});

console.log('\nConcluido. Rode npx tsc --noEmit para validar.');
