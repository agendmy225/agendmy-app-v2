// patch-admin-reviews-wiring.js
// Liga a tela AdminReviewsScreen:
//   1) types.ts: + AdminReviews no AppStackParamList
//   2) AppNavigator.tsx: import + <Stack.Screen name="AdminReviews">
//   3) AdminPanelScreen.tsx: secao 'reviews' -> ready: true
//
// PRE-REQUISITOS:
//   src/services/adminReviews.ts
//   src/features/admin/AdminReviewsScreen.tsx
//
// Uso: node patch-admin-reviews-wiring.js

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
  fs.writeFileSync(abs + '.bak-admreviews-' + Date.now(), original, 'utf8');
  fs.writeFileSync(abs, content, 'utf8');
}

// 1) types.ts
console.log('\n[1] src/types/types.ts');
patchFile('src/types/types.ts', (content, eol) => {
  if (content.includes('AdminReviews: undefined')) {
    console.log('  (AdminReviews ja no tipo)');
    return content;
  }
  const anchor = '  AdminAnalytics: undefined; // Admin: analytics';
  if (content.includes(anchor)) {
    console.log('  + AdminReviews no AppStackParamList');
    return content.replace(anchor, anchor + eol + '  AdminReviews: undefined; // Admin: moderacao de avaliacoes');
  }
  console.warn('  AVISO: anchor (AdminAnalytics) nao bateu');
  return content;
});

// 2) AppNavigator.tsx
console.log('\n[2] src/navigation/AppNavigator.tsx');
patchFile('src/navigation/AppNavigator.tsx', (content, eol) => {
  let out = content;
  if (!out.includes('import AdminReviewsScreen')) {
    const impAnchor = "import AdminAnalyticsScreen from '../features/admin/AdminAnalyticsScreen';";
    if (out.includes(impAnchor)) {
      out = out.replace(impAnchor, impAnchor + eol + "import AdminReviewsScreen from '../features/admin/AdminReviewsScreen';");
      console.log('  + import AdminReviewsScreen');
    } else {
      console.warn('  AVISO: anchor do import nao bateu');
    }
  } else {
    console.log('  (import ja presente)');
  }
  if (!out.includes('name="AdminReviews"')) {
    const scrAnchor = '              <Stack.Screen name="AdminAnalytics" component={AdminAnalyticsScreen} />';
    if (out.includes(scrAnchor)) {
      out = out.replace(scrAnchor, scrAnchor + eol + '              <Stack.Screen name="AdminReviews" component={AdminReviewsScreen} />');
      console.log('  + <Stack.Screen name="AdminReviews">');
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
  const anchor = "{ id: 'reviews', label: 'Avaliacoes', description: 'Moderacao global', icon: 'star-rate', screen: 'AdminReviews', ready: false },";
  const replacement = "{ id: 'reviews', label: 'Avaliacoes', description: 'Moderacao global', icon: 'star-rate', screen: 'AdminReviews', ready: true },";
  if (content.includes(replacement)) {
    console.log('  (secao reviews ja ready: true)');
    return content;
  }
  if (content.includes(anchor)) {
    console.log('  + secao reviews -> ready: true');
    return content.replace(anchor, replacement);
  }
  console.warn('  AVISO: anchor da secao reviews nao bateu');
  return content;
});

console.log('\nConcluido. Rode npx tsc --noEmit para validar.');
