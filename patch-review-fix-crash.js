// patch-review-fix-crash.js
// Conserta 2 issues no ReviewScreen.tsx:
//   1) CRASH: useEffect usava `route` ANTES de `const route = useRoute()`.
//      Mover o bloco state+useEffect para depois do destructuring de route.params.
//   2) Remover temporariamente a limitacao de "1 review por cliente" para
//      facilitar testes.
//
// Uso: node patch-review-fix-crash.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/features/reviews/ReviewScreen.tsx');

if (!fs.existsSync(FILE)) {
  console.error('ERRO: ReviewScreen.tsx nao encontrado');
  process.exit(1);
}

let content = fs.readFileSync(FILE, 'utf8');
const original = content;
fs.writeFileSync(FILE + '.bak-fix-' + Date.now(), original, 'utf8');

const changes = [];

// ============================================================
// 1) MOVER state+useEffect para DEPOIS do destructuring de route.params
// ============================================================

// 1a) Remover o bloco do lugar atual (entre professionalRating e comment)
const oldBlock = `  const [professionalRating, setProfessionalRating] = useState(0);
  const [professional, setProfessional] = useState<Professional | null>(null);
  const professionalImageUrl = useResolvedFirebaseUrl(professional?.image);
  useEffect(() => {
    let mounted = true;
    if (route.params && (route.params as ReviewScreenParams).professionalId) {
      const pid = (route.params as ReviewScreenParams).professionalId!;
      getProfessionalById(pid)
        .then((p) => { if (mounted) setProfessional(p); })
        .catch((err) => console.warn('[ReviewScreen] erro ao buscar profissional:', err?.message));
    }
    return () => { mounted = false; };
  }, [route.params]);`;

const newBlockHere = `  const [professionalRating, setProfessionalRating] = useState(0);
  const [professional, setProfessional] = useState<Professional | null>(null);
  const professionalImageUrl = useResolvedFirebaseUrl(professional?.image);`;

if (content.includes(oldBlock)) {
  content = content.replace(oldBlock, newBlockHere);
  changes.push('~ removido useEffect do local errado (antes de route)');
} else {
  console.warn('AVISO: bloco antigo nao encontrado exatamente. Tentando regex mais frouxa...');
  // Fallback: regex frouxa que remove apenas o useEffect problematico
  const looseRegex = /\s*useEffect\(\(\) => \{\s*let mounted = true;\s*if \(route\.params[\s\S]*?\}, \[route\.params\]\);/;
  if (looseRegex.test(content)) {
    content = content.replace(looseRegex, '');
    changes.push('~ useEffect removido via regex frouxa');
  } else {
    console.warn('AVISO: nao encontrei o useEffect problematico para remover.');
  }
}

// 1b) Adicionar o useEffect DEPOIS do destructuring de route.params
const insertAnchor = `  const { businessId, businessName, serviceId, professionalId, professionalName, appointmentId } =
    route.params as ReviewScreenParams;`;

const newUseEffect = `

  // Busca dados do profissional para mostrar foto na avaliacao
  useEffect(() => {
    let mounted = true;
    if (professionalId) {
      getProfessionalById(professionalId)
        .then((p) => { if (mounted) setProfessional(p); })
        .catch((err) => console.warn('[ReviewScreen] erro ao buscar profissional:', err?.message));
    }
    return () => { mounted = false; };
  }, [professionalId]);`;

if (content.includes(insertAnchor) && !content.includes('Busca dados do profissional para mostrar foto')) {
  content = content.replace(insertAnchor, insertAnchor + newUseEffect);
  changes.push('+ useEffect re-inserido APOS const route + destructuring');
} else if (content.includes('Busca dados do profissional para mostrar foto')) {
  console.log('  (useEffect ja esta na posicao correta)');
} else {
  console.warn('AVISO: anchor do destructuring nao encontrado para inserir useEffect');
}

// ============================================================
// 2) REMOVER LIMITACAO DE 1 REVIEW POR CLIENTE
// ============================================================
//
// Estrategia: envolver o bloco de verificacao com uma flag ALLOW_MULTIPLE
// que pode ser flipada de volta facilmente quando quiser religar.
//
const limitBlockStart = '      // Verificar se o usuario ja avaliou este estabelecimento (limite 1 por cliente)';
const limitBlockEnd = `        } catch (checkErr) {
          console.warn('Erro ao verificar avaliacoes anteriores:', checkErr);
          // Nao bloquear se falhar a verificacao
        }
      }`;

if (content.includes(limitBlockStart)) {
  // Encontra o bloco inteiro pelo inicio (comentario) ate o fechamento
  const startIdx = content.indexOf(limitBlockStart);
  const endIdx = content.indexOf(limitBlockEnd, startIdx);
  if (endIdx > 0) {
    const fullEndIdx = endIdx + limitBlockEnd.length;
    const blockToWrap = content.slice(startIdx, fullEndIdx);

    // Verifica se ja esta wrapped
    if (!content.includes('ALLOW_MULTIPLE_REVIEWS_PER_CLIENT')) {
      const wrappedBlock = `      // FLAG TEMPORARIA: setar para true bloqueia novamente. Para testes deixar false.
      const ENFORCE_ONE_REVIEW_PER_CLIENT = false;
      if (ENFORCE_ONE_REVIEW_PER_CLIENT) {
${blockToWrap.split('\n').map(l => l).join('\n')}
      }`;
      content = content.slice(0, startIdx) + wrappedBlock + content.slice(fullEndIdx);
      changes.push('~ limitacao "1 review por cliente" envolvida por flag ENFORCE_ONE_REVIEW_PER_CLIENT=false');
    } else {
      console.log('  (limitacao ja envolvida por flag)');
    }
  } else {
    console.warn('AVISO: fim do bloco de limitacao nao encontrado');
  }
} else {
  console.log('  (bloco de limitacao nao encontrado, talvez ja removido)');
}

// ============================================================
// SALVAR
// ============================================================
if (content === original) {
  console.log('\nNENHUMA mudanca aplicada.');
  process.exit(1);
}

fs.writeFileSync(FILE, content, 'utf8');
console.log('\n=== MUDANCAS ===');
changes.forEach(c => console.log('  ' + c));
console.log('\nArquivo salvo em UTF-8.');
