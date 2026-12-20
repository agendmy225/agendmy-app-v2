// patch-client-fixes.js
// Pente fino da area do cliente:
//   1) Datas no horario local em TODO o app (data um dia antes / dia da
//      semana errado nos horarios de funcionamento)
//   2) Fotos dos estabelecimentos nos cards de Agendamentos e Favoritos
//   3) Pagina do estabelecimento abre a partir de Favoritos e Agendamentos
//   4) Uma avaliacao por agendamento (e botao "Avaliar" some depois)
//   5) Estabelecimento suspenso/inativo nao aceita agendamento
//
// PRE-REQUISITOS (copiar antes):
//   src/utils/localDate.ts
//   src/components/BusinessThumb.tsx
//
// Uso: node patch-client-fixes.js

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve('src');
const UTIL = path.resolve('src/utils/localDate');
const report = [];
let errors = 0;

const indentOf = (l) => l.match(/^(\s*)/)[1];

// caminho relativo de import
const relImport = (fromFile, target) => {
  let rel = path.relative(path.dirname(fromFile), target).split(path.sep).join('/');
  if (!rel.startsWith('.')) { rel = './' + rel; }
  return rel;
};

// insere/mescla import { names } from rel
function ensureImport(lines, names, rel) {
  if (names.length === 0) { return; }
  const re = new RegExp("from ['\"]" + rel.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') + "['\"]");
  const idx = lines.findIndex((l) => re.test(l) && l.trim().startsWith('import {'));
  if (idx !== -1) {
    const m = lines[idx].match(/import \{([^}]*)\}/);
    const have = m ? m[1].split(',').map((s) => s.trim()).filter(Boolean) : [];
    const all = Array.from(new Set(have.concat(names)));
    lines[idx] = lines[idx].replace(/import \{[^}]*\}/, 'import { ' + all.join(', ') + ' }');
    return;
  }
  let last = -1;
  for (let i = 0; i < Math.min(lines.length, 120); i++) {
    const t = lines[i].trim();
    if ((t.startsWith('import ') && /from ['"].+['"];?$/.test(t)) || /^\} from ['"].+['"];?$/.test(t) ||
        (t.startsWith('import ') && /^import ['"].+['"];?$/.test(t))) {
      last = i;
    }
  }
  lines.splice(last + 1, 0, 'import { ' + names.join(', ') + " } from '" + rel + "';");
}

// troca generica de datas
function fixDates(text, used) {
  let out = text.replace(/([A-Za-z_$][\w$.]*)\.toISOString\(\)\.split\(['"]T['"]\)\[0\]/g, (all, expr) => {
    used.add('toLocalDateString');
    return 'toLocalDateString(' + expr + ')';
  });
  out = out.replace(/new Date\(([A-Za-z_$][\w$.]*)\)/g, (all, expr) => {
    if (!/date/i.test(expr)) { return all; }
    used.add('parseLocalDate');
    return 'parseLocalDate(' + expr + ')';
  });
  return out;
}

// ---------- ajustes especificos ----------
const SPECIFIC = {
  'navigation/AppNavigator.tsx': (lines, msgs) => {
    const has = lines.some((l, i) =>
      l.includes('<Stack.Screen name="BusinessDetails"') &&
      lines.slice(0, i).some((p) => p.includes('<Stack.Screen name="ClientTabs"')));
    if (has) { return true; }
    const idx = lines.findIndex((l) => l.trim() === '<Stack.Screen name="ClientTabs" component={ClientTabNavigator} />');
    if (idx === -1) { msgs.push('ERRO: ClientTabs nao encontrado'); return false; }
    lines.splice(idx + 1, 0, indentOf(lines[idx]) + '<Stack.Screen name="BusinessDetails" component={BusinessDetailsScreen} />');
    msgs.push('pagina do estabelecimento disponivel em todo o fluxo do cliente');
    return true;
  },

  'features/appointment/AppointmentsScreen.tsx': (lines, msgs, used, extraImports) => {
    const imgIdx = lines.findIndex((l) => l.includes("item.image || 'https://via.placeholder.com"));
    if (imgIdx !== -1) {
      if (lines[imgIdx - 2].trim() !== '<Image' || lines[imgIdx + 3].trim() !== '/>') {
        msgs.push('ERRO: bloco da imagem do card diferente do esperado');
        return false;
      }
      const ind = indentOf(lines[imgIdx - 2]);
      lines.splice(imgIdx - 2, 6, ind + '<BusinessThumb businessId={item.businessId} name={item.businessName} style={styles.appointmentImage} />');
      extraImports.push("import BusinessThumb from '../../components/BusinessThumb';");
      msgs.push('foto do estabelecimento no card');
    }
    const dIdx = lines.findIndex((l) => l.includes('{`${item.date} às ${item.time}`}'));
    if (dIdx !== -1) {
      lines[dIdx] = lines[dIdx].replace('{`${item.date} às ${item.time}`}', '{`${formatLocalDate(item.date)} às ${item.time}`}');
      used.add('formatLocalDate');
      msgs.push('data formatada (seg, 12/10/2026)');
    }
    const rIdx = lines.findIndex((l) => l.includes("{item.status === 'completed' && !isOwner && ("));
    if (rIdx !== -1) {
      lines[rIdx] = lines[rIdx].replace(
        "{item.status === 'completed' && !isOwner && (",
        "{item.status === 'completed' && !isOwner && !(item as any).reviewed && (");
      msgs.push('botao Avaliar some depois de avaliado');
    }
    return true;
  },

  'features/favorites/FavoritesScreen.tsx': (lines, msgs, used, extraImports) => {
    const idx = lines.findIndex((l) => l.includes("item.businessImage || 'https://via.placeholder.com/80'"));
    if (idx === -1) { return true; }
    if (lines[idx - 1].trim() !== '<Image' || lines[idx + 2].trim() !== '/>') {
      msgs.push('ERRO: bloco da imagem do favorito diferente do esperado');
      return false;
    }
    const ind = indentOf(lines[idx - 1]);
    lines.splice(idx - 1, 4, ind + '<BusinessThumb businessId={item.businessId} fallbackUri={item.businessImage} name={item.businessName} style={styles.itemImage} />');
    extraImports.push("import BusinessThumb from '../../components/BusinessThumb';");
    msgs.push('foto do estabelecimento no card');
    return true;
  },

  'features/reviews/ReviewScreen.tsx': (lines, msgs) => {
    if (lines.some((l) => l.includes('1 avaliacao por agendamento'))) { return true; }
    const start = lines.findIndex((l) => l.includes('FLAG TEMPORARIA'));
    const end = lines.findIndex((l) => l.includes('// Construir objeto removendo campos undefined'));
    const addIdx = lines.findIndex((l) => l.trim() === 'await addReview(reviewData);');
    const impIdx = lines.findIndex((l) => l.trim() === "import { firestore, collection, query, where, getDocs } from '../../config/firebase';");
    if (start === -1 || end === -1 || end <= start || addIdx === -1 || impIdx === -1) {
      msgs.push('ERRO: trechos da avaliacao nao encontrados');
      return false;
    }
    const ind = indentOf(lines[start]);
    // depois do addReview: marca o agendamento como avaliado
    lines.splice(addIdx + 1, 0,
      ind + 'if (appointmentId) {',
      ind + '  try {',
      ind + "    await updateDoc(doc(firestore, 'appointments', appointmentId), { reviewed: true });",
      ind + '  } catch (markErr) {',
      ind + "    console.warn('Nao foi possivel marcar o agendamento como avaliado:', markErr);",
      ind + '  }',
      ind + '}');
    // troca o bloco da flag temporaria
    lines.splice(start, end - start,
      ind + '// Limite de avaliacoes:',
      ind + '//  - com agendamento: 1 avaliacao por agendamento',
      ind + '//  - sem agendamento: 1 avaliacao geral por cliente neste estabelecimento',
      ind + 'if (user?.uid) {',
      ind + '  try {',
      ind + "    const reviewsRef = collection(firestore, 'businesses', businessId, 'reviews');",
      ind + '    const q = appointmentId',
      ind + "      ? query(reviewsRef, where('appointmentId', '==', appointmentId))",
      ind + "      : query(reviewsRef, where('userId', '==', user.uid));",
      ind + '    const snap = await getDocs(q);',
      ind + '    const hasActiveReview = snap.docs.some((d: any) => {',
      ind + '      const data = d.data();',
      ind + "      if (data.status === 'rejected') { return false; }",
      ind + '      return appointmentId ? true : !data.appointmentId;',
      ind + '    });',
      ind + '    if (hasActiveReview) {',
      ind + '      setIsSubmitting(false);',
      ind + '      Alert.alert(',
      ind + "        'Avaliacao ja realizada',",
      ind + "        appointmentId ? 'Voce ja avaliou este atendimento.' : 'Voce ja fez uma avaliacao geral deste estabelecimento.',",
      ind + "        [{ text: 'OK', onPress: () => navigation.goBack() }]",
      ind + '      );',
      ind + '      return;',
      ind + '    }',
      ind + '  } catch (checkErr) {',
      ind + "    console.warn('Erro ao verificar avaliacoes anteriores:', checkErr);",
      ind + '  }',
      ind + '}',
      '');
    lines[impIdx] = "import { firestore, collection, query, where, getDocs, doc, updateDoc } from '../../config/firebase';";
    msgs.push('uma avaliacao por agendamento', 'agendamento marcado como avaliado');
    return true;
  },

  'features/business/BusinessDetailsScreen.tsx': (lines, msgs) => {
    if (lines.some((l) => l.includes('Estabelecimento indisponivel'))) { return true; }
    const targets = ['const handleScheduleService = (professionalId: string) => {', 'const handleBookNow = () => {'];
    for (const t of targets) {
      const idx = lines.findIndex((l) => l.trim() === t);
      if (idx === -1) { msgs.push('ERRO: ' + t + ' nao encontrado'); return false; }
      const ind = indentOf(lines[idx]) + '  ';
      lines.splice(idx + 1, 0,
        ind + 'if (business && (business as any).active === false) {',
        ind + "  Alert.alert('Estabelecimento indisponivel', 'Este estabelecimento nao esta recebendo agendamentos no momento.');",
        ind + '  return;',
        ind + '}');
    }
    msgs.push('suspenso/inativo nao aceita agendamento');
    return true;
  },
};

// ---------- percorre o src ----------
const files = [];
(function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) {
      if (name === 'node_modules' || name.startsWith('.')) { continue; }
      walk(full);
    } else if (/\.(ts|tsx)$/.test(name) && !/bak|backup/i.test(name)) {
      files.push(full);
    }
  }
})(ROOT);

for (const file of files) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  if (rel === 'utils/localDate.ts') { continue; }
  const original = fs.readFileSync(file, 'utf8');
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  const lines = original.split(/\r?\n/);
  const used = new Set();
  const extraImports = [];
  const msgs = [];

  if (SPECIFIC[rel]) {
    const ok = SPECIFIC[rel](lines, msgs, used, extraImports);
    if (!ok) {
      console.error('[' + rel + '] ' + msgs.join('; ') + ' -- arquivo NAO alterado');
      errors++;
      continue;
    }
  }

  let text = lines.join('\n');
  const before = text;
  text = fixDates(text, used);
  if (text !== before) { msgs.push('datas no horario local'); }

  const out = text.split('\n');
  extraImports.forEach((imp) => {
    if (!out.some((l) => l.trim() === imp)) {
      ensureImport(out, [], '');
      let last = -1;
      for (let i = 0; i < Math.min(out.length, 120); i++) {
        const t = out[i].trim();
        if ((t.startsWith('import ') && /from ['"].+['"];?$/.test(t)) || /^\} from ['"].+['"];?$/.test(t)) { last = i; }
      }
      out.splice(last + 1, 0, imp);
    }
  });
  if (used.size > 0) {
    ensureImport(out, Array.from(used), relImport(file, UTIL));
  }

  const result = out.join(eol);
  if (result === original) { continue; }
  fs.writeFileSync(file + '.bak-clientfix-' + Date.now(), original, 'utf8');
  fs.writeFileSync(file, result, 'utf8');
  report.push('[' + rel + '] OK: ' + msgs.join('; '));
}

report.forEach((r) => console.log(r));
console.log(errors === 0
  ? '\nConcluido sem erros (' + report.length + ' arquivo(s)). Rode npx tsc --noEmit para validar.'
  : '\nATENCAO: ' + errors + ' arquivo(s) com erro. Me mande esta saida.');
