// patch-categories.js
// Liga as categorias dinamicas (Firestore) no app:
//   A) Telas que listam categorias passam a usar useCategories():
//      HomeScreen, OwnerHomeScreen, BusinessSettingsScreen
//   B) adminAnalytics garante as categorias carregadas antes de contar
//   C) Painel Admin: rota AdminCategories + secao Categorias ativa
//
// PRE-REQUISITOS (copiar antes):
//   src/services/categories.ts                 (nova versao)
//   src/features/admin/AdminCategoriesScreen.tsx
//
// Uso: node patch-categories.js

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
  const ok = fn(lines, msgs, eol);
  if (!ok) {
    console.error('[' + rel + '] ERRO: ' + msgs.join('; ') + ' -- nada alterado neste arquivo');
    errors++;
    return;
  }
  if (msgs.length === 0) {
    console.log('[' + rel + '] (ja estava ok)');
    return;
  }
  fs.writeFileSync(file + '.bak-categories-' + Date.now(), original, 'utf8');
  fs.writeFileSync(file, lines.join(eol), 'utf8');
  console.log('[' + rel + '] OK: ' + msgs.join('; '));
}

// Troca import, insere hook e troca BUSINESS_CATEGORIES.map por categoryList.map
function wireScreen(lines, msgs, cfg) {
  if (lines.some((l) => l.includes('const categoryList = useCategories();'))) {
    return true;
  }
  const impIdx = lines.findIndex((l) => l.trim() === cfg.oldImport);
  if (impIdx === -1) { msgs.push('import de categorias nao encontrado'); return false; }
  const hookIdx = lines.findIndex((l) => l.trim().startsWith(cfg.hookAnchor));
  if (hookIdx === -1) { msgs.push('ponto para inserir o hook nao encontrado'); return false; }
  const mapIdxs = [];
  lines.forEach((l, i) => { if (l.includes('BUSINESS_CATEGORIES.map(')) { mapIdxs.push(i); } });
  if (mapIdxs.length === 0) { msgs.push('BUSINESS_CATEGORIES.map nao encontrado'); return false; }

  mapIdxs.forEach((i) => { lines[i] = lines[i].replace('BUSINESS_CATEGORIES.map(', 'categoryList.map('); });
  lines[impIdx] = lines[impIdx].replace(cfg.oldImport, cfg.newImport);
  lines.splice(hookIdx + 1, 0, indentOf(lines[hookIdx]) + 'const categoryList = useCategories();');
  msgs.push('import trocado', 'hook useCategories inserido', mapIdxs.length + ' lista(s) agora dinamica(s)');
  return true;
}

// ---------- A) telas ----------
edit('src/screens/HomeScreen.tsx', (lines, msgs) => wireScreen(lines, msgs, {
  oldImport: "import { BUSINESS_CATEGORIES, getCategoryById } from '../services/categories';",
  newImport: "import { getCategoryById, useCategories } from '../services/categories';",
  hookAnchor: 'const { user } = useAuth();',
}));

edit('src/screens/OwnerHomeScreen.tsx', (lines, msgs) => wireScreen(lines, msgs, {
  oldImport: "import { BUSINESS_CATEGORIES, getCategoryById } from '../services/categories';",
  newImport: "import { getCategoryById, useCategories } from '../services/categories';",
  hookAnchor: 'const isInitialMount = useRef(true);',
}));

edit('src/features/business/BusinessSettingsScreen.tsx', (lines, msgs) => wireScreen(lines, msgs, {
  oldImport: "import { BUSINESS_CATEGORIES } from '../../services/categories';",
  newImport: "import { useCategories } from '../../services/categories';",
  hookAnchor: 'const { user, signOut } = useAuth();',
}));

// ---------- B) analytics ----------
edit('src/services/adminAnalytics.ts', (lines, msgs) => {
  if (lines.some((l) => l.includes('await ensureCategoriesLoaded();'))) { return true; }
  const impIdx = lines.findIndex((l) => l.trim() === "import { getCategoryById } from './categories';");
  const nowIdx = lines.findIndex((l) => l.trim() === 'const now = Date.now();');
  if (impIdx === -1 || nowIdx === -1) { msgs.push('ancoras do analytics nao encontradas'); return false; }
  lines.splice(nowIdx + 1, 0, indentOf(lines[nowIdx]) + 'await ensureCategoriesLoaded();');
  lines[impIdx] = "import { getCategoryById, ensureCategoriesLoaded } from './categories';";
  msgs.push('carrega categorias antes de contar');
  return true;
});

// ---------- C) painel admin ----------
edit('src/types/types.ts', (lines, msgs) => {
  if (lines.some((l) => l.includes('AdminCategories: undefined'))) { return true; }
  const idx = lines.findIndex((l) => l.trim().startsWith('AdminReviews: undefined;'));
  if (idx === -1) { msgs.push('AdminReviews no tipo nao encontrado'); return false; }
  lines.splice(idx + 1, 0, indentOf(lines[idx]) + 'AdminCategories: undefined; // Admin: categorias');
  msgs.push('+ AdminCategories no AppStackParamList');
  return true;
});

edit('src/navigation/AppNavigator.tsx', (lines, msgs) => {
  if (lines.some((l) => l.includes('name="AdminCategories"'))) { return true; }
  const impIdx = lines.findIndex((l) => l.trim() === "import AdminReviewsScreen from '../features/admin/AdminReviewsScreen';");
  const scrIdx = lines.findIndex((l) => l.trim() === '<Stack.Screen name="AdminReviews" component={AdminReviewsScreen} />');
  if (impIdx === -1 || scrIdx === -1) { msgs.push('ancoras do AdminReviews nao encontradas'); return false; }
  lines.splice(scrIdx + 1, 0, indentOf(lines[scrIdx]) + '<Stack.Screen name="AdminCategories" component={AdminCategoriesScreen} />');
  lines.splice(impIdx + 1, 0, "import AdminCategoriesScreen from '../features/admin/AdminCategoriesScreen';");
  msgs.push('+ import e Stack.Screen AdminCategories');
  return true;
});

edit('src/features/admin/AdminPanelScreen.tsx', (lines, msgs) => {
  const idx = lines.findIndex((l) => l.includes("id: 'categories'") && l.includes("screen: 'AdminCategories'"));
  if (idx === -1) { msgs.push('secao categories nao encontrada'); return false; }
  if (lines[idx].includes('ready: true')) { return true; }
  lines[idx] = lines[idx].replace('ready: false', 'ready: true');
  msgs.push('secao Categorias ativada');
  return true;
});

console.log(errors === 0
  ? '\nConcluido sem erros. Rode npx tsc --noEmit para validar.'
  : '\nATENCAO: ' + errors + ' arquivo(s) com erro. Me mande esta saida.');
