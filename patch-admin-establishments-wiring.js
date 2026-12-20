// patch-admin-establishments-wiring.js
// Liga a tela AdminEstablishmentsScreen:
//   1) types.ts: + AdminEstablishments no AppStackParamList
//   2) AppNavigator.tsx: import + <Stack.Screen>
//   3) AdminPanelScreen.tsx: secao 'establishments' -> ready: true
//
// PRE-REQUISITO: copiar AdminEstablishmentsScreen.tsx para
//   src/features/admin/AdminEstablishmentsScreen.tsx
//
// Uso: node patch-admin-establishments-wiring.js

const fs = require('fs');
const path = require('path');

function patchFile(file, fn) {
  const abs = path.resolve(file);
  let content = fs.readFileSync(abs, 'utf8');
  const original = content;
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  fs.writeFileSync(abs + '.bak-admestab-' + Date.now(), original, 'utf8');
  content = fn(content, eol);
  if (content === original) {
    console.log('  (sem mudancas em ' + file + ')');
    return false;
  }
  fs.writeFileSync(abs, content, 'utf8');
  return true;
}

// 1) types.ts
console.log('\n[1] src/types/types.ts');
patchFile('src/types/types.ts', (content, eol) => {
  if (content.includes('AdminEstablishments: undefined')) {
    console.log('  (AdminEstablishments ja no tipo)');
    return content;
  }
  const anchor = `  AdminPanel: undefined; // Painel administrativo (somente admin)`;
  if (content.includes(anchor)) {
    console.log('  + AdminEstablishments no AppStackParamList');
    return content.replace(
      anchor,
      anchor + eol + `  AdminEstablishments: undefined; // Admin: lista de estabelecimentos`
    );
  }
  console.warn('  AVISO: anchor (AdminPanel) nao bateu');
  return content;
});

// 2) AppNavigator.tsx
console.log('\n[2] src/navigation/AppNavigator.tsx');
patchFile('src/navigation/AppNavigator.tsx', (content, eol) => {
  let out = content;

  if (!out.includes('import AdminEstablishmentsScreen')) {
    const impAnchor = `import AdminPanelScreen from '../features/admin/AdminPanelScreen';`;
    if (out.includes(impAnchor)) {
      out = out.replace(
        impAnchor,
        impAnchor + eol + `import AdminEstablishmentsScreen from '../features/admin/AdminEstablishmentsScreen';`
      );
      console.log('  + import AdminEstablishmentsScreen');
    } else {
      console.warn('  AVISO: anchor do import (AdminPanelScreen) nao bateu');
    }
  } else {
    console.log('  (import ja presente)');
  }

  if (!out.includes('name="AdminEstablishments"')) {
    const scrAnchor = `              <Stack.Screen name="AdminPanel" component={AdminPanelScreen} />`;
    if (out.includes(scrAnchor)) {
      out = out.replace(
        scrAnchor,
        scrAnchor + eol + `              <Stack.Screen name="AdminEstablishments" component={AdminEstablishmentsScreen} />`
      );
      console.log('  + <Stack.Screen name="AdminEstablishments">');
    } else {
      console.warn('  AVISO: anchor do Stack.Screen (AdminPanel) nao bateu');
    }
  } else {
    console.log('  (Stack.Screen ja presente)');
  }

  return out;
});

// 3) AdminPanelScreen.tsx -> establishments ready: true
console.log('\n[3] src/features/admin/AdminPanelScreen.tsx');
patchFile('src/features/admin/AdminPanelScreen.tsx', (content) => {
  const anchor = `{ id: 'establishments', label: 'Estabelecimentos', description: 'Listar, ativar e desativar', icon: 'store', screen: 'AdminEstablishments', ready: false },`;
  const replacement = `{ id: 'establishments', label: 'Estabelecimentos', description: 'Listar, ativar e desativar', icon: 'store', screen: 'AdminEstablishments', ready: true },`;
  if (content.includes(replacement)) {
    console.log('  (secao establishments ja ready: true)');
    return content;
  }
  if (content.includes(anchor)) {
    console.log('  + secao establishments -> ready: true');
    return content.replace(anchor, replacement);
  }
  console.warn('  AVISO: anchor da secao establishments nao bateu');
  return content;
});

console.log('\nConcluido. Rode npx tsc --noEmit para validar.');
