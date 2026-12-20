// patch-resolve-logo.js
// Resolve URL do Firebase Storage antes de passar pro LeafletMap.
//
// O que faz:
//   1) Cria o hook src/hooks/useResolvedFirebaseUrl.ts
//   2) Importa o hook no BusinessDetailsScreen.tsx
//   3) Adiciona uma chamada do hook logo apos o useState de business
//   4) Substitui "logoUrl: business.logo || business.coverImage" por "logoUrl: resolvedLogoUrl"
//
// Uso: node patch-resolve-logo.js

const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const HOOK_FILE = path.join(ROOT, 'src/hooks/useResolvedFirebaseUrl.ts');
const TARGET_FILE = path.join(ROOT, 'src/features/business/BusinessDetailsScreen.tsx');

// ============================================================
// 1) CRIAR O HOOK
// ============================================================
const hookSource = `import { useState, useEffect } from 'react';
import { firebaseStorage } from '../config/firebase';

/**
 * Recebe um path do Firebase Storage (ex: "logos/abc.png") OU uma URL completa.
 * Retorna a URL HTTPS publica resolvida (ou null enquanto resolve / em caso de erro).
 *
 * Util quando voce precisa da URL como string (ex: passar pra dentro de uma WebView,
 * concatenar em HTML, usar em libraries que nao aceitam o componente <Image />).
 */
export function useResolvedFirebaseUrl(pathOrUrl?: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    if (!pathOrUrl) {
      setUrl(null);
      return;
    }

    // Ja eh URL pronta?
    if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) {
      setUrl(pathOrUrl);
      return;
    }

    // Path do Firebase Storage -> precisa resolver
    firebaseStorage.ref(pathOrUrl).getDownloadURL()
      .then((u: string) => { if (mounted) setUrl(u); })
      .catch((err: any) => {
        console.warn('[useResolvedFirebaseUrl] falha:', pathOrUrl, err?.message);
        if (mounted) setUrl(null);
      });

    return () => { mounted = false; };
  }, [pathOrUrl]);

  return url;
}

export default useResolvedFirebaseUrl;
`;

if (!fs.existsSync(path.dirname(HOOK_FILE))) {
  fs.mkdirSync(path.dirname(HOOK_FILE), { recursive: true });
}
fs.writeFileSync(HOOK_FILE, hookSource, 'utf8');
console.log('OK criado: src/hooks/useResolvedFirebaseUrl.ts');

// ============================================================
// 2) PATCH NO BusinessDetailsScreen.tsx
// ============================================================
if (!fs.existsSync(TARGET_FILE)) {
  console.error('ERRO: BusinessDetailsScreen.tsx nao encontrado');
  process.exit(1);
}

let content = fs.readFileSync(TARGET_FILE, 'utf8');
const original = content;

// Backup
fs.writeFileSync(TARGET_FILE + '.backup-' + Date.now(), original, 'utf8');

const changes = [];

// 2a) Importar o hook (se ainda nao foi importado)
if (!content.includes('useResolvedFirebaseUrl')) {
  const importAnchor = "import LeafletMap from '../../components/map/LeafletMap';";
  if (content.includes(importAnchor)) {
    content = content.replace(
      importAnchor,
      importAnchor + "\nimport { useResolvedFirebaseUrl } from '../../hooks/useResolvedFirebaseUrl';"
    );
    changes.push('+ import useResolvedFirebaseUrl');
  } else {
    console.error('ERRO: nao achei o import do LeafletMap como ancora.');
    process.exit(1);
  }
}

// 2b) Adicionar chamada do hook logo apos o useState de business
//
// Tentamos varios padroes (TS pode declarar com tipo explicito ou inferido)
const businessStatePatterns = [
  /(const \[business, setBusiness\] = useState<Business \| null>\(null\);)/,
  /(const \[business, setBusiness\] = useState<Business\|null>\(null\);)/,
  /(const \[business, setBusiness\] = useState\([^)]*\);)/,
];
let stateMatched = false;
for (const pat of businessStatePatterns) {
  const m = content.match(pat);
  if (m) {
    if (!content.includes('resolvedLogoUrl')) {
      content = content.replace(
        m[1],
        m[1] + '\n  const resolvedLogoUrl = useResolvedFirebaseUrl(business?.logo || business?.coverImage);'
      );
      changes.push('+ const resolvedLogoUrl = useResolvedFirebaseUrl(...)');
    }
    stateMatched = true;
    break;
  }
}
if (!stateMatched) {
  console.error('AVISO: nao encontrei o useState de business. Adicione manualmente:');
  console.error('  const resolvedLogoUrl = useResolvedFirebaseUrl(business?.logo || business?.coverImage);');
}

// 2c) Substituir o logoUrl no marker
const oldLogo = 'logoUrl: business.logo || business.coverImage,';
const newLogo = 'logoUrl: resolvedLogoUrl || undefined,';
if (content.includes(oldLogo)) {
  content = content.replace(oldLogo, newLogo);
  changes.push('~ marker.logoUrl agora usa resolvedLogoUrl');
} else if (content.includes('logoUrl: resolvedLogoUrl')) {
  console.log('  (logoUrl ja estava usando resolvedLogoUrl)');
} else {
  console.error('AVISO: nao encontrei "logoUrl: business.logo..." no marker.');
}

// ============================================================
// 3) SALVAR
// ============================================================
if (content === original) {
  console.log('\nNENHUMA mudanca aplicada no BusinessDetailsScreen.');
} else {
  fs.writeFileSync(TARGET_FILE, content, 'utf8');
  console.log('\n=== MUDANCAS NO BusinessDetailsScreen.tsx ===');
  changes.forEach(c => console.log('  ' + c));
  console.log('Arquivo salvo em UTF-8.');
}
