// patch-professional-access.js
// Area do PROFISSIONAL - Parte 1:
//   - novo tipo de conta 'professional' (AuthContext, tipos, navegacao)
//   - cadastro com codigo de convite (Welcome, Login, Register)
//   - dono convida / remove acesso em Gerenciar Profissionais
//   - regras de seguranca do profissional e dos convites
//   - corrige: recarregar o perfil esquecia o selo de admin
//
// PRE-REQUISITOS (copiar antes):
//   src/services/professionalAccess.ts
//   src/components/ProfessionalAppAccess.tsx
//   src/features/professionalArea/ProfessionalAgendaScreen.tsx
//   src/features/professionalArea/ProfessionalProfileScreen.tsx
//   src/navigation/ProfessionalTabNavigator.tsx
//
// Uso: node patch-professional-access.js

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
  const ok = fn(lines, msgs);
  if (!ok) {
    console.error('[' + rel + '] ERRO: ' + msgs.join('; ') + ' -- nada alterado neste arquivo');
    errors++;
    return;
  }
  if (msgs.length === 0) {
    console.log('[' + rel + '] (ja estava ok)');
    return;
  }
  fs.writeFileSync(file + '.bak-profaccess-' + Date.now(), original, 'utf8');
  fs.writeFileSync(file, lines.join(eol), 'utf8');
  console.log('[' + rel + '] OK: ' + msgs.join('; '));
}

const find = (lines, pred, from) => {
  for (let i = from || 0; i < lines.length; i++) { if (pred(lines[i].trim(), i)) { return i; } }
  return -1;
};

// =============== AuthContext ===============
edit('src/features/auth/context/AuthContext.tsx', (L, msgs) => {
  if (L.some((l) => l.includes("'client' | 'owner' | 'professional'"))) { return true; }
  const need = (i, what) => { if (i === -1) { msgs.push(what + ' nao encontrado'); } return i !== -1; };

  const iType = find(L, (t) => t === "export type UserType = 'client' | 'owner';");
  const iUT = find(L, (t) => t === 'userType?: UserType;');
  const iRole = find(L, (t) => t === "role: (dbData?.role === 'admin' ? 'admin' : undefined),");
  const iThrow = find(L, (t) => t.startsWith('throw new Error(`Esta conta é de ${actualUserType'));
  const iSigType = find(L, (t) => t.startsWith('signUp: (name: string, email: string, password: string, userType: UserType, establishmentName?: string) => Promise<void>;'));
  const iSig = find(L, (t) => t === 'const signUp = async (name: string, email: string, password: string, userType: UserType, establishmentName?: string) => {');
  const iProfile = find(L, (t) => t === 'await updateProfile(firebaseAuthUser, { displayName: name });', iSig);
  const iSetDoc = find(L, (t) => t === 'await setDoc(userDocRef, userDataForFirestore);', iSig);
  const iFinal = find(L, (t) => t === 'businessId: updatedData?.businessId,', iSig);
  const iErr = find(L, (t) => t === "let errorMessage = 'Ocorreu um erro durante o cadastro.';", iSig);
  const iRefresh = find(L, (t) => t === 'userType: dbData?.userType as UserType,' , iErr);
  if (![need(iType, 'UserType'), need(iUT, 'userType do User'), need(iRole, 'leitura do role'),
        need(iThrow, 'mensagem de conta errada'), need(iSigType, 'tipo do signUp'), need(iSig, 'signUp'),
        need(iProfile, 'updateProfile'), need(iSetDoc, 'setDoc do usuario'), need(iFinal, 'setUser final'),
        need(iErr, 'mensagem de erro do cadastro'), need(iRefresh, 'refreshUser')].every(Boolean)) {
    return false;
  }
  // aplicar de baixo para cima
  const ind = (i) => indentOf(L[i]);
  // refreshUser: manter role e professionalId
  L.splice(iRefresh + 1, 0,
    ind(iRefresh) + "role: (dbData?.role === 'admin' ? 'admin' : undefined),",
    ind(iRefresh) + 'professionalId: dbData?.professionalId,');
  L[iErr] = ind(iErr) + "let errorMessage = !err.code && (error as Error)?.message ? (error as Error).message : 'Ocorreu um erro durante o cadastro.';";
  L.splice(iFinal + 1, 0, ind(iFinal) + 'professionalId: updatedData?.professionalId,');
  L.splice(iSetDoc + 1, 0,
    ind(iSetDoc) + 'if (professionalLink) {',
    ind(iSetDoc) + '  await updateDoc(userDocRef, {',
    ind(iSetDoc) + '    businessId: professionalLink.businessId,',
    ind(iSetDoc) + '    professionalId: professionalLink.professionalId,',
    ind(iSetDoc) + '  });',
    ind(iSetDoc) + "  await updateDoc(doc(firebaseDb, 'professionals', professionalLink.professionalId), {",
    ind(iSetDoc) + '    accessUserId: firebaseAuthUser.uid,',
    ind(iSetDoc) + '    appAccess: true,',
    ind(iSetDoc) + '    inviteCode: professionalLink.code,',
    ind(iSetDoc) + '    updatedAt: serverTimestamp(),',
    ind(iSetDoc) + '  });',
    ind(iSetDoc) + "  await updateDoc(doc(firebaseDb, 'professionalInvites', professionalLink.code), {",
    ind(iSetDoc) + "    status: 'used',",
    ind(iSetDoc) + '    usedBy: firebaseAuthUser.uid,',
    ind(iSetDoc) + '    usedAt: serverTimestamp(),',
    ind(iSetDoc) + '  });',
    ind(iSetDoc) + '}');
  L.splice(iProfile + 1, 0,
    '',
    ind(iProfile) + '// Profissional: valida o codigo de convite antes de criar o perfil',
    ind(iProfile) + 'let professionalLink: { businessId: string; professionalId: string; code: string } | null = null;',
    ind(iProfile) + "if (userType === 'professional') {",
    ind(iProfile) + "  const code = (inviteCode || '').trim().toUpperCase();",
    ind(iProfile) + "  const inviteSnap = code ? await getDoc(doc(firebaseDb, 'professionalInvites', code)) : null;",
    ind(iProfile) + '  const invite = inviteSnap && inviteSnap.exists() ? inviteSnap.data() : null;',
    ind(iProfile) + "  if (!invite || invite.status !== 'pending' || !invite.businessId || !invite.professionalId) {",
    ind(iProfile) + '    try { await firebaseAuthUser.delete(); } catch { /* ignora */ }',
    ind(iProfile) + "    throw new Error('Codigo de convite invalido ou ja utilizado. Peca um novo codigo ao estabelecimento.');",
    ind(iProfile) + '  }',
    ind(iProfile) + '  professionalLink = { businessId: invite.businessId, professionalId: invite.professionalId, code };',
    ind(iProfile) + '}');
  L[iSig] = ind(iSig) + 'const signUp = async (name: string, email: string, password: string, userType: UserType, establishmentName?: string, inviteCode?: string) => {';
  L[iSigType] = ind(iSigType) + 'signUp: (name: string, email: string, password: string, userType: UserType, establishmentName?: string, inviteCode?: string) => Promise<void>;';
  L.splice(iThrow, 1,
    ind(iThrow) + "const typeLabel = (t?: string) => (t === 'client' ? 'cliente' : t === 'professional' ? 'profissional' : 'proprietário');",
    ind(iThrow) + 'throw new Error(`Esta conta é de ${typeLabel(actualUserType)}. Para acessar como ${typeLabel(expectedUserType)}, use a conta correta.`);');
  L.splice(iRole + 1, 0, ind(iRole) + 'professionalId: dbData?.professionalId,');
  L.splice(iUT + 1, 0, ind(iUT) + 'professionalId?: string;');
  L[iType] = "export type UserType = 'client' | 'owner' | 'professional';";
  msgs.push('tipo professional', 'cadastro com convite', 'professionalId no usuario', 'refreshUser mantem admin');
  return true;
});

// =============== types.ts ===============
edit('src/types/types.ts', (L, msgs) => {
  if (L.some((l) => l.includes('ProfessionalTabs: undefined'))) { return true; }
  const iType = find(L, (t) => t === "export type UserType = 'client' | 'owner';");
  const iOwnerTabs = find(L, (t) => t.startsWith('OwnerTabs: NavigatorScreenParams<OwnerTabParamList>;'));
  if (iType === -1 || iOwnerTabs === -1) { msgs.push('ancoras dos tipos nao encontradas'); return false; }
  L.splice(iOwnerTabs + 1, 0, indentOf(L[iOwnerTabs]) + 'ProfessionalTabs: undefined; // Area do profissional');
  L[iType] = "export type UserType = 'client' | 'owner' | 'professional';";
  msgs.push('+ ProfessionalTabs');
  return true;
});

// =============== AppNavigator ===============
edit('src/navigation/AppNavigator.tsx', (L, msgs) => {
  if (L.some((l) => l.includes('name="ProfessionalTabs"'))) { return true; }
  const iImp = find(L, (t) => t === "import OwnerTabNavigator from './OwnerTabNavigator';");
  const iInit = find(L, (t) => t.startsWith("initialRouteName={user ? (user.userType === 'owner' ? 'OwnerTabs' : 'ClientTabs') : 'Welcome'}"));
  const iClient = find(L, (t) => t === '<Stack.Screen name="ClientTabs" component={ClientTabNavigator} />');
  if (iImp === -1 || iInit === -1 || iClient === -1 ||
      L[iClient - 1].trim() !== '<>' || L[iClient - 2].trim() !== ') : (') {
    msgs.push('ancoras da navegacao nao encontradas');
    return false;
  }
  const ind = indentOf(L[iClient - 2]);
  const sc = indentOf(L[iClient]);
  L.splice(iClient - 2, 1,
    ind + ") : user.userType === 'professional' ? (",
    ind + '  <>',
    sc + '<Stack.Screen name="ProfessionalTabs" component={ProfessionalTabNavigator} />',
    sc + '<Stack.Screen name="Announcements" component={AnnouncementsScreen} />',
    sc + '<Stack.Screen name="EditProfile" component={EditProfileScreen} />',
    sc + '<Stack.Screen name="Support" component={SupportScreen} />',
    ind + '  </>',
    ind + ') : (');
  L[iInit] = L[iInit].replace(
    "initialRouteName={user ? (user.userType === 'owner' ? 'OwnerTabs' : 'ClientTabs') : 'Welcome'}",
    "initialRouteName={user ? (user.userType === 'owner' ? 'OwnerTabs' : user.userType === 'professional' ? 'ProfessionalTabs' : 'ClientTabs') : 'Welcome'}");
  L.splice(iImp + 1, 0, "import ProfessionalTabNavigator from './ProfessionalTabNavigator';");
  msgs.push('fluxo do profissional');
  return true;
});

// =============== Welcome ===============
edit('src/screens/WelcomeScreen.tsx', (L, msgs) => {
  if (L.some((l) => l.includes("userType: 'professional'"))) { return true; }
  const i = find(L, (t) => t.includes("navigation.navigate('Login', { userType: 'client' })"));
  if (i === -1 || L[i + 1].trim() !== '<Text style={styles.buttonText}>CLIENTE</Text>' || L[i + 2].trim() !== '</TouchableOpacity>') {
    msgs.push('botao CLIENTE nao encontrado');
    return false;
  }
  const ind = indentOf(L[i]);
  L.splice(i + 3, 0,
    ind + '<Text style={styles.orText}>OU</Text>',
    ind + "<TouchableOpacity style={styles.userTypeButton} onPress={() => navigation.navigate('Login', { userType: 'professional' })}>",
    ind + '  <Text style={styles.buttonText}>PROFISSIONAL</Text>',
    ind + '</TouchableOpacity>');
  msgs.push('+ botao PROFISSIONAL');
  return true;
});

// =============== Login ===============
edit('src/features/auth/LoginScreen.tsx', (L, msgs) => {
  if (L.some((l) => l.includes("'PROFISSIONAL'"))) { return true; }
  const i = find(L, (t) => t === "{userType === 'client' ? 'CLIENTE' : 'PROPRIETÁRIO'}");
  if (i === -1) { msgs.push('titulo do tipo nao encontrado'); return false; }
  L[i] = indentOf(L[i]) + "{userType === 'client' ? 'CLIENTE' : userType === 'professional' ? 'PROFISSIONAL' : 'PROPRIETÁRIO'}";
  msgs.push('titulo PROFISSIONAL');
  return true;
});

// =============== Register ===============
edit('src/features/auth/RegisterScreen.tsx', (L, msgs) => {
  if (L.some((l) => l.includes('setInviteCode'))) { return true; }
  const iState = find(L, (t) => t === "const [establishmentName, setEstablishmentName] = useState('');");
  const iCheck = find(L, (t) => t === "if (userType === 'owner' && !establishmentName) {");
  const iCall = find(L, (t) => t === "await signUp(name, email, password, userType as 'client' | 'owner', establishmentName);");
  const iTitle = find(L, (t) => t === "{userType === 'client' ? 'CLIENTE' : 'PROPRIETÁRIO'}");
  const iSenha = find(L, (t, i) => t === '<Text style={styles.inputLabel}>SENHA</Text>' && L[i - 1].trim() === '<View style={styles.inputContainer}>');
  if ([iState, iCheck, iCall, iTitle, iSenha].some((x) => x === -1)) { msgs.push('ancoras do cadastro nao encontradas'); return false; }
  const vi = indentOf(L[iSenha - 1]);
  L.splice(iSenha - 1, 0,
    vi + "{userType === 'professional' && (",
    vi + '  <View style={styles.inputContainer}>',
    vi + '    <Text style={styles.inputLabel}>CODIGO DE CONVITE</Text>',
    vi + '    <TextInput',
    vi + '      style={styles.input}',
    vi + '      placeholder="Codigo enviado pelo estabelecimento"',
    vi + '      placeholderTextColor="#999"',
    vi + '      autoCapitalize="characters"',
    vi + '      maxLength={6}',
    vi + '      value={inviteCode}',
    vi + '      onChangeText={(v) => setInviteCode(v.toUpperCase())}',
    vi + '    />',
    vi + '  </View>',
    vi + ')}',
    '');
  L[iTitle] = indentOf(L[iTitle]) + "{userType === 'client' ? 'CLIENTE' : userType === 'professional' ? 'PROFISSIONAL' : 'PROPRIETÁRIO'}";
  L[iCall] = indentOf(L[iCall]) + 'await signUp(name, email, password, userType, establishmentName, inviteCode);';
  const ci = indentOf(L[iCheck]);
  L.splice(iCheck, 0,
    ci + "if (userType === 'professional' && inviteCode.trim().length !== 6) {",
    ci + "  Alert.alert('Erro', 'Informe o codigo de convite de 6 letras enviado pelo estabelecimento.');",
    ci + '  return;',
    ci + '}');
  L.splice(iState + 1, 0, indentOf(L[iState]) + "const [inviteCode, setInviteCode] = useState('');");
  msgs.push('campo codigo de convite');
  return true;
});

// =============== Gerenciar Profissionais (dono) ===============
edit('src/features/professional/ProfessionalManagementScreen.tsx', (L, msgs) => {
  if (L.some((l) => l.includes('<ProfessionalAppAccess'))) { return true; }
  const iImp = find(L, (t) => t === "import { useAuth } from '../auth/context/AuthContext';");
  const iDel = find(L, (t) => t === '<Text style={styles.actionButtonText}>Excluir</Text>');
  if (iImp === -1 || iDel === -1 || L[iDel + 1].trim() !== '</TouchableOpacity>' || L[iDel + 2].trim() !== '</View>') {
    msgs.push('ancoras do card do profissional nao encontradas');
    return false;
  }
  L.splice(iDel + 3, 0,
    indentOf(L[iDel + 2]) + '{businessId ? <ProfessionalAppAccess businessId={businessId} professionalId={item.id} professionalName={item.name} /> : null}');
  L.splice(iImp + 1, 0, "import ProfessionalAppAccess from '../../components/ProfessionalAppAccess';");
  msgs.push('convite e acesso ao app no card');
  return true;
});

// =============== regras ===============
edit('firestore.rules', (L, msgs) => {
  if (L.some((l) => l.includes('function isProfessional('))) { return true; }
  const iUsers = find(L, (t) => t === '// ---------- usuarios ----------');
  const iAppt = find(L, (t) => t === 'match /appointments/{appointmentId} {');
  // /professionals da raiz (o que tem allow create)
  let iProf = -1;
  for (let i = 0; i < L.length; i++) {
    if (L[i].trim() === 'match /professionals/{professionalId} {' &&
        (L[i + 2] || '').includes('allow create: if isBusinessOwner(request.resource.data.businessId)')) { iProf = i; break; }
  }
  if (iUsers === -1 || iAppt === -1 || iProf === -1) { msgs.push('ancoras das regras nao encontradas'); return false; }
  // fim do bloco de agendamentos
  let iApptEnd = -1;
  for (let i = iAppt + 1; i < L.length; i++) { if (L[i].trim() === '}') { iApptEnd = i; break; } }
  const iProfUpd = find(L, (t) => t === 'allow update, delete: if isBusinessOwner(resource.data.businessId) || isAdmin();', iProf);
  if (iApptEnd === -1 || iProfUpd === -1 || iProfUpd > iProf + 4) { msgs.push('blocos das regras diferentes do esperado'); return false; }

  const ai = indentOf(L[iAppt]);
  const bi = ai + '  ';
  // agendamentos (substitui o bloco inteiro)
  L.splice(iAppt, iApptEnd - iAppt + 1,
    ai + 'match /appointments/{appointmentId} {',
    bi + '// leitura aberta para logados: o cliente precisa ver os horarios ocupados',
    bi + 'allow read: if signedIn();',
    bi + 'allow create: if signedIn() &&',
    bi + '  (request.resource.data.clientId == request.auth.uid ||',
    bi + '   isBusinessOwner(request.resource.data.businessId) ||',
    bi + '   isProfessional(request.resource.data.professionalId));',
    bi + 'allow update: if isAdmin() ||',
    bi + '  (signedIn() && resource.data.clientId == request.auth.uid) ||',
    bi + '  isBusinessOwner(resource.data.businessId) ||',
    bi + '  isProfessional(resource.data.professionalId);',
    bi + 'allow delete: if isAdmin() || isBusinessOwner(resource.data.businessId);',
    ai + '}',
    '',
    ai + '// ---------- convites de profissionais ----------',
    ai + 'match /professionalInvites/{code} {',
    bi + 'allow read: if signedIn();',
    bi + "allow create: if isBusinessOwner(request.resource.data.businessId) && request.resource.data.status == 'pending';",
    bi + 'allow update: if isBusinessOwner(resource.data.businessId) ||',
    bi + "  (signedIn() && resource.data.status == 'pending' && request.resource.data.status == 'used' &&",
    bi + '   request.resource.data.usedBy == request.auth.uid &&',
    bi + "   request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status', 'usedBy', 'usedAt']));",
    bi + 'allow delete: if isBusinessOwner(resource.data.businessId) || isAdmin();',
    ai + '}');
  // profissionais: o proprio profissional edita horarios; e o vinculo pelo convite
  const pi = indentOf(L[iProfUpd]);
  L.splice(iProfUpd + 1, 0,
    pi + '// o proprio profissional edita seus horarios e bloqueios',
    pi + 'allow update: if isProfessional(professionalId) &&',
    pi + "  request.resource.data.diff(resource.data).affectedKeys().hasOnly(['schedule', 'blockedDates', 'updatedAt']);",
    pi + '// vinculo da conta do profissional usando um convite valido',
    pi + 'allow update: if signedIn() &&',
    pi + "  request.resource.data.diff(resource.data).affectedKeys().hasOnly(['accessUserId', 'appAccess', 'inviteCode', 'updatedAt']) &&",
    pi + '  request.resource.data.accessUserId == request.auth.uid &&',
    pi + '  request.resource.data.appAccess == true &&',
    pi + '  request.resource.data.inviteCode is string &&',
    pi + '  exists(/databases/$(database)/documents/professionalInvites/$(request.resource.data.inviteCode)) &&',
    pi + '  get(/databases/$(database)/documents/professionalInvites/$(request.resource.data.inviteCode)).data.professionalId == professionalId &&',
    pi + "  get(/databases/$(database)/documents/professionalInvites/$(request.resource.data.inviteCode)).data.status == 'pending';");
  // funcao isProfessional antes de usuarios
  const ui = indentOf(L[iUsers]);
  L.splice(iUsers, 0,
    ui + '// profissional com acesso ao app ligado a esta conta',
    ui + 'function isProfessional(professionalId) {',
    ui + '  return signedIn() && professionalId is string &&',
    ui + '    exists(/databases/$(database)/documents/professionals/$(professionalId)) &&',
    ui + "    get(/databases/$(database)/documents/professionals/$(professionalId)).data.get('accessUserId', '') == request.auth.uid &&",
    ui + "    get(/databases/$(database)/documents/professionals/$(professionalId)).data.get('appAccess', false) == true;",
    ui + '}',
    '');
  msgs.push('regras do profissional e dos convites');
  return true;
});

console.log(errors === 0
  ? '\nConcluido sem erros. Rode npx tsc --noEmit para validar.'
  : '\nATENCAO: ' + errors + ' arquivo(s) com erro. Me mande esta saida.');
