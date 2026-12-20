// patch-insert-useeffect.js
// Insere o useEffect que busca dados do profissional, logo apos o destructuring
// de route.params.
//
// Uso: node patch-insert-useeffect.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/features/reviews/ReviewScreen.tsx');

if (!fs.existsSync(FILE)) {
  console.error('ERRO: arquivo nao encontrado');
  process.exit(1);
}

let content = fs.readFileSync(FILE, 'utf8');

if (content.includes('Busca dados do profissional para mostrar foto')) {
  console.log('Ja inserido. Nada a fazer.');
  process.exit(0);
}

const anchor = `    route.params as ReviewScreenParams;`;
const insertion = `

  // Busca dados do profissional para mostrar foto na avaliacao
  useEffect(() => {
    let mounted = true;
    if (professionalId) {
      getProfessionalById(professionalId)
        .then((p) => { if (mounted) setProfessional(p); })
        .catch((err) => console.warn('[ReviewScreen] erro:', err && err.message));
    }
    return () => { mounted = false; };
  }, [professionalId]);`;

if (!content.includes(anchor)) {
  console.error('ERRO: anchor "route.params as ReviewScreenParams;" nao encontrado.');
  console.error('Verifique manualmente.');
  process.exit(1);
}

content = content.replace(anchor, anchor + insertion);
fs.writeFileSync(FILE, content, 'utf8');
console.log('OK: useEffect inserido apos destructuring de route.params.');
