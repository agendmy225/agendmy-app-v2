// patch-fix-owner-else.js
// Remove o "} else { ... }" que ficou sem "if" no OwnerHomeScreen.tsx
// depois que a condicao GOOGLE_MAPS_API_KEY foi retirada.
//
// Antes:
//           });
//       } else {
//         setUserFriendlyLocation(`Lat: ...`);
//       }
// Depois:
//           });
//       }
//
// Uso: node patch-fix-owner-else.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/screens/OwnerHomeScreen.tsx');
const original = fs.readFileSync(FILE, 'utf8');
const eol = original.includes('\r\n') ? '\r\n' : '\n';
const lines = original.split(/\r?\n/);
let fixed = 0;

for (let i = 1; i < lines.length - 2; i++) {
  const prev = lines[i - 1].trim();
  const cur = lines[i].trim();
  const next = lines[i + 1].trim();
  const after = lines[i + 2].trim();
  if (
    prev === '});' &&
    cur === '} else {' &&
    next.startsWith('setUserFriendlyLocation(`Lat: ${realTimeLocation') &&
    after === '}'
  ) {
    const indent = lines[i].match(/^(\s*)/)[1];
    lines.splice(i, 3, indent + '}');
    fixed++;
  }
}

if (fixed === 0) {
  console.log('Nada a alterar (padrao nao encontrado).');
  process.exit(1);
}

fs.writeFileSync(FILE + '.bak-ownerelse-' + Date.now(), original, 'utf8');
fs.writeFileSync(FILE, lines.join(eol), 'utf8');
console.log('OK: ' + fixed + ' bloco(s) else sobrando removido(s) no OwnerHomeScreen.');
