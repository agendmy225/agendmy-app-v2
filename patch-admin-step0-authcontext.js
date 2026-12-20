// patch-admin-step0-authcontext.js
// PAINEL ADMIN - Etapa 0 (fundacao): adiciona o conceito de "admin" ao
// AuthContext. Nao muda nada visualmente; apenas faz o app "saber" quem
// e admin a partir do campo role no documento users/{uid} do Firestore.
//
//   1) Interface User: + role?: 'admin'
//   2) Interface AuthContextData: + isAdmin: boolean
//   3) Montagem do usuario logado: le role do Firestore
//   4) Provider value: expoe isAdmin = (user?.role === 'admin')
//
// Uso: node patch-admin-step0-authcontext.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/features/auth/context/AuthContext.tsx');
let content = fs.readFileSync(FILE, 'utf8');
const original = content;
fs.writeFileSync(FILE + '.bak-adminstep0-' + Date.now(), original, 'utf8');

const eol = content.includes('\r\n') ? '\r\n' : '\n';
let changes = [];

// ---------------------------------------------
// 1) Interface User: adicionar role apos "userType?: UserType;"
//    (primeira ocorrencia = dentro da interface User)
// ---------------------------------------------
{
  const anchor = `  uid: string;${eol}  email: string | null;${eol}  displayName: string | null;${eol}  userType?: UserType;`;
  const replacement = `  uid: string;${eol}  email: string | null;${eol}  displayName: string | null;${eol}  userType?: UserType;${eol}  role?: 'admin';`;
  if (content.includes("role?: 'admin';")) {
    console.log('  (interface User ja tem role)');
  } else if (content.includes(anchor)) {
    content = content.replace(anchor, replacement);
    changes.push("interface User: + role?: 'admin'");
  } else {
    console.warn('  AVISO: anchor da interface User nao bateu');
  }
}

// ---------------------------------------------
// 2) AuthContextData: adicionar isAdmin apos "loading: boolean;"
// ---------------------------------------------
{
  const anchor = `  user: User | null;${eol}  loading: boolean;`;
  const replacement = `  user: User | null;${eol}  loading: boolean;${eol}  isAdmin: boolean;`;
  if (content.includes('isAdmin: boolean;')) {
    console.log('  (AuthContextData ja tem isAdmin)');
  } else if (content.includes(anchor)) {
    content = content.replace(anchor, replacement);
    changes.push('AuthContextData: + isAdmin: boolean');
  } else {
    console.warn('  AVISO: anchor de AuthContextData nao bateu');
  }
}

// ---------------------------------------------
// 3) Montagem do usuario logado: ler role do Firestore.
//    Insere apos "userType: dbData?.userType as UserType,"
// ---------------------------------------------
{
  const anchor = `              userType: dbData?.userType as UserType,${eol}              businessId: dbData?.businessId,`;
  const replacement = `              userType: dbData?.userType as UserType,${eol}              role: (dbData?.role === 'admin' ? 'admin' : undefined),${eol}              businessId: dbData?.businessId,`;
  if (content.includes("role: (dbData?.role === 'admin'")) {
    console.log('  (montagem do user ja le role)');
  } else if (content.includes(anchor)) {
    content = content.replace(anchor, replacement);
    changes.push('montagem do user: le role do Firestore');
  } else {
    console.warn('  AVISO: anchor da montagem do user nao bateu');
  }
}

// ---------------------------------------------
// 4) Provider value: expor isAdmin
// ---------------------------------------------
{
  const anchor = `        user, loading, favorites, signIn, signUp, signOut,`;
  const replacement = `        user, loading, isAdmin: user?.role === 'admin', favorites, signIn, signUp, signOut,`;
  if (content.includes("isAdmin: user?.role === 'admin'")) {
    console.log('  (provider value ja expoe isAdmin)');
  } else if (content.includes(anchor)) {
    content = content.replace(anchor, replacement);
    changes.push('provider value: + isAdmin');
  } else {
    console.warn('  AVISO: anchor do provider value nao bateu');
  }
}

// SALVAR
if (content === original) {
  console.log('\nNenhuma mudanca aplicada.');
  process.exit(1);
}
fs.writeFileSync(FILE, content, 'utf8');
console.log('\n=== MUDANCAS (Admin Etapa 0) ===');
changes.forEach(c => console.log('  + ' + c));
console.log('\nSalvo. Rode npx tsc --noEmit para validar.');
