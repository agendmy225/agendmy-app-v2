// patch-admin-step1-wiring.js
// PAINEL ADMIN - Etapa 1 (wiring): registra a tela AdminPanel e adiciona
// o botao de acesso no hub do negocio (visivel so para admin).
//
//   1) types.ts: + AdminPanel: undefined no AppStackParamList
//   2) AppNavigator.tsx: import + <Stack.Screen name="AdminPanel"> no stack do owner
//   3) BusinessHubScreen.tsx: usa isAdmin do useAuth + card "Painel Admin"
//
// PRE-REQUISITO: copiar AdminPanelScreen.tsx para
//   src/features/admin/AdminPanelScreen.tsx  (ver instrucoes)
//
// Uso: node patch-admin-step1-wiring.js

const fs = require('fs');
const path = require('path');

function patchFile(file, fn) {
  const abs = path.resolve(file);
  let content = fs.readFileSync(abs, 'utf8');
  const original = content;
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  fs.writeFileSync(abs + '.bak-adminstep1-' + Date.now(), original, 'utf8');
  content = fn(content, eol);
  if (content === original) {
    console.log('  (sem mudancas em ' + file + ')');
    return false;
  }
  fs.writeFileSync(abs, content, 'utf8');
  return true;
}

// ============================================================
// 1) types.ts  ->  AppStackParamList: + AdminPanel
// ============================================================
console.log('\n[1] src/types/types.ts');
patchFile('src/types/types.ts', (content, eol) => {
  if (content.includes('AdminPanel: undefined')) {
    console.log('  (AdminPanel ja registrado no tipo)');
    return content;
  }
  const anchor = `  BusinessSettingsScreen: undefined; // Adicionando para navegação via Hub`;
  if (content.includes(anchor)) {
    const replacement = anchor + eol + `  AdminPanel: undefined; // Painel administrativo (somente admin)`;
    console.log('  + AdminPanel: undefined no AppStackParamList');
    return content.replace(anchor, replacement);
  }
  console.warn('  AVISO: anchor em types.ts nao bateu');
  return content;
});

// ============================================================
// 2) AppNavigator.tsx  ->  import + Stack.Screen
// ============================================================
console.log('\n[2] src/navigation/AppNavigator.tsx');
patchFile('src/navigation/AppNavigator.tsx', (content, eol) => {
  let out = content;

  // 2a) import (apos o import do OwnerTabNavigator)
  if (!out.includes("import AdminPanelScreen")) {
    const impAnchor = `import OwnerTabNavigator from './OwnerTabNavigator';`;
    if (out.includes(impAnchor)) {
      out = out.replace(
        impAnchor,
        impAnchor + eol + `import AdminPanelScreen from '../features/admin/AdminPanelScreen';`
      );
      console.log('  + import AdminPanelScreen');
    } else {
      console.warn('  AVISO: anchor do import (OwnerTabNavigator) nao bateu');
    }
  } else {
    console.log('  (import AdminPanelScreen ja presente)');
  }

  // 2b) Stack.Screen no stack do owner (apos BusinessSettingsScreen)
  if (!out.includes('name="AdminPanel"')) {
    const scrAnchor = `              <Stack.Screen name="BusinessSettingsScreen" component={BusinessSettingsScreen} />`;
    if (out.includes(scrAnchor)) {
      out = out.replace(
        scrAnchor,
        scrAnchor + eol + `              <Stack.Screen name="AdminPanel" component={AdminPanelScreen} />`
      );
      console.log('  + <Stack.Screen name="AdminPanel">');
    } else {
      console.warn('  AVISO: anchor do Stack.Screen (BusinessSettingsScreen) nao bateu');
    }
  } else {
    console.log('  (Stack.Screen AdminPanel ja presente)');
  }

  return out;
});

// ============================================================
// 3) BusinessHubScreen.tsx  ->  isAdmin + card "Painel Admin"
// ============================================================
console.log('\n[3] src/features/business/BusinessHubScreen.tsx');
patchFile('src/features/business/BusinessHubScreen.tsx', (content, eol) => {
  let out = content;

  // 3a) pegar isAdmin do useAuth
  if (!out.includes('const { user, refreshUser, signOut, isAdmin }')) {
    const authAnchor = `  const { user, refreshUser, signOut } = useAuth();`;
    if (out.includes(authAnchor)) {
      out = out.replace(
        authAnchor,
        `  const { user, refreshUser, signOut, isAdmin } = useAuth();`
      );
      console.log('  + isAdmin no useAuth');
    } else {
      console.warn('  AVISO: anchor do useAuth nao bateu');
    }
  } else {
    console.log('  (isAdmin ja extraido do useAuth)');
  }

  // 3b) card "Painel Admin" logo apos a abertura do menuContainer
  if (!out.includes("navigation.navigate('AdminPanel')")) {
    const menuAnchor = `      <View style={styles.menuContainer}>${eol}        {menuItems.map((item) => (`;
    if (out.includes(menuAnchor)) {
      const adminCard =
        `      <View style={styles.menuContainer}>${eol}` +
        `        {isAdmin && (${eol}` +
        `          <TouchableOpacity${eol}` +
        `            style={[styles.menuItem, styles.adminItem]}${eol}` +
        `            onPress={() => navigation.navigate('AdminPanel')}${eol}` +
        `          >${eol}` +
        `            <Icon name="admin-panel-settings" size={24} color={colors.brandRed} style={styles.menuIcon} />${eol}` +
        `            <Text style={[styles.menuText, styles.adminText]}>Painel Admin</Text>${eol}` +
        `            <Icon name="chevron-right" size={24} color={colors.lightText} />${eol}` +
        `          </TouchableOpacity>${eol}` +
        `        )}${eol}` +
        `        {menuItems.map((item) => (`;
      out = out.replace(menuAnchor, adminCard);
      console.log('  + card Painel Admin (visivel so para admin)');
    } else {
      console.warn('  AVISO: anchor do menuContainer nao bateu (verificar manualmente)');
    }
  } else {
    console.log('  (card Painel Admin ja presente)');
  }

  // 3c) estilos adminItem / adminText (apos "container: {")
  if (!out.includes('adminItem:')) {
    const styleAnchor = `  container: {${eol}    flex: 1,${eol}    backgroundColor: colors.background,${eol}  },`;
    if (out.includes(styleAnchor)) {
      const withStyles = styleAnchor + eol +
        `  adminItem: {${eol}` +
        `    borderWidth: 1,${eol}` +
        `    borderColor: colors.brandRed,${eol}` +
        `  },${eol}` +
        `  adminText: {${eol}` +
        `    color: colors.brandRed,${eol}` +
        `    fontWeight: '600',${eol}` +
        `  },`;
      out = out.replace(styleAnchor, withStyles);
      console.log('  + estilos adminItem / adminText');
    } else {
      console.warn('  AVISO: anchor do estilo container nao bateu (estilos adminItem nao adicionados)');
    }
  } else {
    console.log('  (estilos adminItem ja presentes)');
  }

  return out;
});

console.log('\nConcluido. Rode npx tsc --noEmit para validar.');
