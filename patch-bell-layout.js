// patch-bell-layout.js
// Ajustes do sino de comunicados:
//   1) HomeScreen e OwnerHomeScreen: a area da localizacao passa a encolher
//      (endereco cortado com "..."), garantindo espaco para o sino e o logo.
//   2) AnnouncementsBell: sino amarelo quando tem comunicado novo,
//      vermelho quando nao tem (o numero continua aparecendo).
//
// Uso: node patch-bell-layout.js

const fs = require('fs');
const path = require('path');

let errors = 0;

function replaceIn(rel, pairs) {
  const file = path.resolve(rel);
  if (!fs.existsSync(file)) {
    console.error('[' + rel + '] ERRO: arquivo nao encontrado');
    errors++;
    return;
  }
  const original = fs.readFileSync(file, 'utf8');
  let content = original;
  const done = [];
  for (const p of pairs) {
    if (content.includes(p.to)) {
      continue; // ja aplicado
    }
    if (!content.includes(p.from)) {
      console.error('[' + rel + '] ERRO: trecho nao encontrado (' + p.label + ') -- nada alterado neste arquivo');
      errors++;
      return;
    }
    content = content.replace(p.from, p.to);
    done.push(p.label);
  }
  if (done.length === 0) {
    console.log('[' + rel + '] (ja estava ok)');
    return;
  }
  fs.writeFileSync(file + '.bak-bell-' + Date.now(), original, 'utf8');
  fs.writeFileSync(file, content, 'utf8');
  console.log('[' + rel + '] OK: ' + done.join('; '));
}

const screenPairs = [
  {
    label: 'localizacao encolhe',
    from: "headerLocationContainer: { flexDirection: 'row', alignItems: 'center' },",
    to: "headerLocationContainer: { flex: 1, flexDirection: 'row', alignItems: 'center', marginRight: 8 },",
  },
  {
    label: 'sino e logo nao encolhem',
    from: "<View style={{ flexDirection: 'row', alignItems: 'center' }}>",
    to: "<View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 0 }}>",
  },
];

replaceIn('src/screens/HomeScreen.tsx', screenPairs);
replaceIn('src/screens/OwnerHomeScreen.tsx', screenPairs);

replaceIn('src/components/AnnouncementsBell.tsx', [
  {
    label: 'cores do sino (amarelo com novos, vermelho sem)',
    from: "<Icon name={unreadCount > 0 ? 'notifications-active' : 'notifications-none'} size={26} color={colors.primary} />",
    to: "<Icon name={unreadCount > 0 ? 'notifications-active' : 'notifications'} size={26} color={unreadCount > 0 ? '#FFC107' : colors.brandRed} />",
  },
]);

console.log(errors === 0
  ? '\nConcluido sem erros. Rode npx tsc --noEmit para validar.'
  : '\nATENCAO: ' + errors + ' arquivo(s) com erro. Me mande esta saida.');
