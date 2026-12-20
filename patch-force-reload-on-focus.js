// patch-force-reload-on-focus.js
// Resolve 2 issues:
//   #2) Rating medio do mapa nao atualiza apos reviews aprovadas
//   #3) Novos estabelecimentos nao aparecem no mapa
//
// Causa raiz comum: state em memoria do React nao invalida ao ganhar foco.
// Solucao: forcar loadInitialData() em ambos useFocusEffect dos screens.
//
// Uso: node patch-force-reload-on-focus.js

const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();

function backup(file) {
  const c = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file + '.bak-reload-' + Date.now(), c, 'utf8');
  return c;
}

// ============================================================
// 1) HomeScreen.tsx - adicionar loadInitialData() no useFocusEffect
// ============================================================
{
  const file = path.join(ROOT, 'src/screens/HomeScreen.tsx');
  let content = backup(file);
  const original = content;
  console.log('--- HomeScreen.tsx ---');

  // O useFocusEffect atual:
  //   useFocusEffect(
  //     useCallback(() => {
  //       setSearchQuery(''); setSelectedCategoryFilter(null); setSearchResults([]);
  //       if (realTimeLocation) { ... }
  //     }, [realTimeLocation, applyLocationAndFilter]),
  //   );
  //
  // Inserir loadInitialData() apos os setSearchQuery/setSelectedCategoryFilter,
  // e adicionar loadInitialData na dependency array.

  const oldLine = `      setSearchQuery(''); setSelectedCategoryFilter(null); setSearchResults([]);`;
  const newLine = `      setSearchQuery(''); setSelectedCategoryFilter(null); setSearchResults([]);
      loadInitialData(); // CORRIGIDO: recarrega businesses ao ganhar foco`;

  if (content.includes('loadInitialData(); // CORRIGIDO: recarrega')) {
    console.log('  (loadInitialData ja chamado no useFocusEffect)');
  } else if (content.includes(oldLine)) {
    content = content.replace(oldLine, newLine);
    console.log('  + loadInitialData() no useFocusEffect');

    // Adicionar loadInitialData na dependency array
    const oldDeps = `}, [realTimeLocation, applyLocationAndFilter]),`;
    const newDeps = `}, [realTimeLocation, applyLocationAndFilter, loadInitialData]),`;
    if (content.includes(oldDeps)) {
      content = content.replace(oldDeps, newDeps);
      console.log('  + loadInitialData na dependency array');
    } else {
      console.warn('  AVISO: nao achei o dependency array do useFocusEffect');
    }
  } else {
    console.warn('  AVISO: linha do setSearchQuery nao bateu');
  }

  if (content !== original) fs.writeFileSync(file, content, 'utf8');
}

// ============================================================
// 2) OwnerHomeScreen.tsx - remover condicao !hasRecentData
// ============================================================
{
  const file = path.join(ROOT, 'src/screens/OwnerHomeScreen.tsx');
  let content = backup(file);
  const original = content;
  console.log('\n--- OwnerHomeScreen.tsx ---');

  // O useFocusEffect atual:
  //   if (isInitialMount.current) {
  //     isInitialMount.current = false;
  //     loadInitialData();
  //   } else {
  //     const hasRecentData = topRated.length > 0 && promotions.length > 0;
  //     if (!hasRecentData) { loadInitialData(); }
  //   }
  //
  // Simplificar: sempre chamar loadInitialData() ao ganhar foco.

  const oldBlock = `      if (isInitialMount.current) {
        isInitialMount.current = false;
        loadInitialData();
      } else {
        const hasRecentData = topRated.length > 0 && promotions.length > 0;
        if (!hasRecentData) { loadInitialData(); }
      }`;

  const newBlock = `      // CORRIGIDO: sempre recarrega ao ganhar foco para pegar dados frescos
      if (isInitialMount.current) { isInitialMount.current = false; }
      loadInitialData();`;

  if (content.includes('CORRIGIDO: sempre recarrega ao ganhar foco')) {
    console.log('  (ja simplificado)');
  } else if (content.includes(oldBlock)) {
    content = content.replace(oldBlock, newBlock);
    console.log('  ~ useFocusEffect simplificado para sempre chamar loadInitialData()');
  } else {
    console.warn('  AVISO: bloco do useFocusEffect nao bateu exatamente');
  }

  if (content !== original) fs.writeFileSync(file, content, 'utf8');
}

console.log('\n=== PRONTO ===');
console.log('Agora rode: git status && git add . && git commit && git push');
