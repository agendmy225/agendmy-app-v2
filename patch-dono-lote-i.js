// patch-dono-lote-i.js
// Pente fino do proprietario - Lote I
// - tela inicial do dono = mesma tela do cliente (localizacao, filtros, Ver todos, nota nos cards)
//   com o aviso de assinatura do dono
// - aba "Minha Pagina" no rodape do dono: abre a pagina publica do estabelecimento
// - estrelas de avaliacao amarelas (cards, favoritos e pagina do estabelecimento)
// Uso: node patch-dono-lote-i.js  (na pasta do projeto)
const fs = require('fs');
const path = require('path');

const P = (...p) => path.join('src', ...p);
const HOME = P('screens', 'HomeScreen.tsx');
// a tela de favoritos pode estar em pastas diferentes: procura pelo nome
const findFile = (dir, name) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory() && e.name !== 'node_modules') {
      const r = findFile(full, name);
      if (r) {
        return r;
      }
    } else if (e.name === name) {
      return full;
    }
  }
  return null;
};
const FAV = fs.existsSync('src') ? findFile('src', 'FavoritesScreen.tsx') : null;
const DETAILS = P('features', 'business', 'BusinessDetailsScreen.tsx');
const OWNERTAB = P('navigation', 'OwnerTabNavigator.tsx');
const NAV = P('navigation', 'AppNavigator.tsx');
const TYPES = P('types', 'types.ts');

if (!FAV) {
  console.log('Aviso: FavoritesScreen.tsx nao encontrado; a estrela dos favoritos fica como esta.');
}
for (const f of [HOME, DETAILS, OWNERTAB, NAV, TYPES]) {
  if (!fs.existsSync(f)) {
    console.error('ERRO: arquivo nao encontrado: ' + f + '  (rode na pasta C:\\agendmy\\agendmy-app-v2)');
    process.exit(1);
  }
}

const out = {};
const errors = [];
const apply = (file, steps) => {
  let s = out[file] !== undefined ? out[file] : fs.readFileSync(file, 'utf8');
  const eol = s.includes('\r\n') ? '\r\n' : '\n';
  const L = (...lines) => lines.join(eol);
  for (const st of steps) {
    if (st.skipIf && s.includes(st.skipIf)) {
      continue;
    }
    const all = s.match(new RegExp(st.re.source, 'g'));
    const n = all ? all.length : 0;
    if (n !== 1) {
      errors.push('[' + file + '] ' + st.name + ': trecho encontrado ' + n + ' vez(es)');
      continue;
    }
    s = s.replace(st.re, (...m) => st.to(L, eol, ...m));
  }
  out[file] = s;
};

const YELLOW = '#FFC107';

// ---------------------------------------------------------------- HomeScreen
apply(HOME, [
  {
    name: 'import do aviso de assinatura',
    skipIf: 'SubscriptionBanner',
    re: /(import AnnouncementsBell from '\.\.\/components\/AnnouncementsBell';)/,
    to: (L, eol, m, a) => L(a, "import SubscriptionBanner from '../components/SubscriptionBanner';"),
  },
  {
    name: 'aviso de assinatura para o dono',
    skipIf: '<SubscriptionBanner />',
    re: /(\r?\n)([ \t]*)(<View style=\{styles\.searchBarContainer\}>)/,
    to: (L, eol, m, nl, ind, a) => nl + ind + "{user?.userType === 'owner' ? <SubscriptionBanner /> : null}" + nl + ind + a,
  },
  {
    name: 'nota com estrela amarela nos cards',
    skipIf: "color: '" + YELLOW + "' }}>{'\\u2605 '}",
    re: /<Text style=\{\{ fontSize: 12, color: colors\.primary, fontWeight: 'bold', marginTop: 2 \}\}>\{'\\u2605 ' \+ Number\(item\.rating\)\.toFixed\(1\)\}<\/Text>/,
    to: () => "<Text style={{ fontSize: 12, color: colors.text, fontWeight: 'bold', marginTop: 2 }}><Text style={{ color: '" + YELLOW + "' }}>{'\\u2605 '}</Text>{Number(item.rating).toFixed(1).replace('.', ',')}</Text>",
  },
]);

// ---------------------------------------------------------------- FavoritesScreen
if (FAV) apply(FAV, [
  {
    name: 'estrela amarela',
    skipIf: 'name="star" size={16} color="' + YELLOW + '"',
    re: /<Icon name="star" size=\{16\} color=\{colors\.primary\} \/>/,
    to: () => '<Icon name="star" size={16} color="' + YELLOW + '" />',
  },
]);

// ---------------------------------------------------------------- BusinessDetailsScreen
apply(DETAILS, [
  {
    name: 'estrela amarela da nota',
    skipIf: 'name="star" size={16} color="' + YELLOW + '"',
    re: /<Icon name="star" size=\{16\} color=\{colors\.primary\} style=\{styles\.ratingIcon\} \/>/,
    to: () => '<Icon name="star" size={16} color="' + YELLOW + '" style={styles.ratingIcon} />',
  },
  {
    name: 'estrela amarela de avaliar',
    skipIf: 'name="star-outline" size={20} color="' + YELLOW + '"',
    re: /<Icon name="star-outline" size=\{20\} color=\{colors\.primary\} \/>/,
    to: () => '<Icon name="star-outline" size={20} color="' + YELLOW + '" />',
  },
]);

// ---------------------------------------------------------------- types.ts
apply(TYPES, [
  {
    name: 'aba Minha Pagina',
    skipIf: 'MyPage: undefined;',
    re: /(  BusinessHub: undefined; \/\/ Nova aba agregadora[^\r\n]*)/,
    to: (L, eol, m, a) => L(a, '  MyPage: undefined; // abre a pagina publica do estabelecimento'),
  },
  {
    name: 'Ver todos para o dono',
    skipIf: "AllBusinesses: HomeStackParamList['AllBusinesses'];",
    re: /(  \/\/ Telas compartilhadas\r?\n  BusinessDetails: \{ businessId: string \};)/,
    to: (L, eol, m, a) => L(a, "  AllBusinesses: HomeStackParamList['AllBusinesses'];"),
  },
]);

// ---------------------------------------------------------------- AppNavigator (Ver todos do dono)
apply(NAV, [
  {
    name: 'tela Ver todos no dono',
    skipIf: 'Ver todos tambem para o dono',
    re: /(              \{\/\* Telas específicas do proprietário \*\/\}\r?\n              <Stack\.Screen name="BusinessDetails" component=\{BusinessDetailsScreen\} \/>)/,
    to: (L, eol, m, a) => L(
      a,
      '              {/* Ver todos tambem para o dono (tela inicial igual a do cliente) */}',
      '              <Stack.Screen name="AllBusinesses" component={AllBusinessesScreen} />',
    ),
  },
]);

// ---------------------------------------------------------------- OwnerTabNavigator
apply(OWNERTAB, [
  {
    name: 'tela inicial do cliente',
    skipIf: "import HomeScreen from '../screens/HomeScreen';",
    re: /import OwnerHomeScreen from '\.\.\/screens\/OwnerHomeScreen';[^\r\n]*/,
    to: () => "import HomeScreen from '../screens/HomeScreen'; // mesma tela inicial do cliente",
  },
  {
    name: 'componente da aba Inicio',
    skipIf: 'component={HomeScreen}',
    re: /component=\{OwnerHomeScreen\}/,
    to: () => 'component={HomeScreen}',
  },
  {
    name: 'imports react-native',
    skipIf: "import { Alert, StyleSheet, View } from 'react-native';",
    re: /import \{ StyleSheet \} from 'react-native';/,
    to: () => "import { Alert, StyleSheet, View } from 'react-native';",
  },
  {
    name: 'icone e tela vazia da aba Minha Pagina',
    skipIf: 'renderMyPageIcon',
    re: /(const OwnerTabNavigator: React\.FC = \(\) => \{)/,
    to: (L, eol, m, a) => L(
      'const renderMyPageIcon = ({ color, size }: { color: string; size: number }) => (',
      '  <Icon name="storefront" size={size} color={color} />',
      ');',
      '',
      '// a aba so abre a pagina publica; esta tela nunca aparece',
      'const MyPagePlaceholder: React.FC = () => <View />;',
      '',
      a,
    ),
  },
  {
    name: 'aba Minha Pagina',
    skipIf: 'name="MyPage"',
    re: /(\r?\n)([ \t]*)(\{\/\* As outras abas foram movidas para dentro do BusinessHubScreen \*\/\})/,
    to: (L, eol, m, nl, ind, a) => nl + L(
      ind + '<Tab.Screen',
      ind + '  name="MyPage"',
      ind + '  component={MyPagePlaceholder}',
      ind + '  options={{',
      ind + "    tabBarLabel: 'Minha Página',",
      ind + '    tabBarIcon: renderMyPageIcon,',
      ind + '  }}',
      ind + '  listeners={({ navigation }) => ({',
      ind + '    tabPress: (e) => {',
      ind + '      e.preventDefault();',
      ind + '      if (user?.businessId) {',
      ind + "        (navigation as any).navigate('BusinessDetails', { businessId: user.businessId });",
      ind + '      } else {',
      ind + "        Alert.alert('Minha Página', 'Crie seu estabelecimento em Meu Negócio para ver sua página.');",
      ind + '      }',
      ind + '    },',
      ind + '  })}',
      ind + '/>',
      ind + a,
    ),
  },
]);

if (errors.length) {
  console.error('Nada foi alterado. Trechos nao encontrados:');
  errors.forEach((e) => console.error('  - ' + e));
  process.exit(1);
}
const changed = Object.keys(out).filter((f) => fs.readFileSync(f, 'utf8') !== out[f]);
if (!changed.length) {
  console.log('Lote I ja aplicado, nada a fazer.');
  process.exit(0);
}
const stamp = Date.now();
for (const f of changed) {
  fs.copyFileSync(f, f + '.bak-lotei-' + stamp);
  fs.writeFileSync(f, out[f], 'utf8');
  console.log('[' + f + '] OK');
}
console.log('');
console.log('Concluido sem erros. Rode npx tsc --noEmit para validar.');
