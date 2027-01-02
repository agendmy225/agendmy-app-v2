// Login do cliente: mesma conta do aplicativo (Firebase Auth + users/{uid}).
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  browserLocalPersistence, browserSessionPersistence, createUserWithEmailAndPassword, onAuthStateChanged, sendEmailVerification, sendPasswordResetEmail,
  setPersistence, signInWithEmailAndPassword, signOut, updateProfile, type User,
} from 'firebase/auth';
import { collection, doc, getDoc, onSnapshot, serverTimestamp, setDoc, writeBatch, type DocumentData } from 'firebase/firestore';
import { auth, db } from './firebase';
import { LEGAL_VERSION } from './lib/legal';
import { stopManaging, useManaged } from './lib/adminView';

export type UserType = 'client' | 'owner' | 'professional';
export interface Profile {
  uid: string; name: string; email: string; phone?: string; userType?: UserType; businessId?: string; professionalId?: string; role?: string; photoURL?: string;
}

export const isStaff = (p?: Profile | null) => !!p && (p.userType === 'owner' || p.userType === 'professional');

interface AuthValue {
  user: User | null;
  profile: Profile | null;
  ready: boolean;
  login: (email: string, password: string, opts?: { remember?: boolean; type?: UserType }) => Promise<Profile>;
  signup: (name: string, email: string, password: string, phone: string, type?: UserType, extra?: { establishmentName?: string; inviteCode?: string }) => Promise<void>;
  /** profissional que ja tem conta entra em um estabelecimento com o codigo de convite */
  joinWithCode: (code: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const Ctx = createContext<AuthValue | null>(null);

const toProfile = (u: User, d: DocumentData): Profile => ({
  uid: u.uid,
  name: d.name || u.displayName || '',
  email: d.email || u.email || '',
  phone: d.phone || '',
  userType: d.userType,
  businessId: d.businessId || undefined,
  professionalId: d.professionalId || undefined,
  role: d.role === 'admin' ? 'admin' : undefined,
  photoURL: d.photoURL || u.photoURL || undefined,
});

const loadProfile = async (u: User): Promise<Profile> => {
  const s = await getDoc(doc(db, 'users', u.uid)).catch(() => null);
  return toProfile(u, s && s.exists() ? s.data() : {});
};

interface Invite { businessId: string; professionalId: string; code: string }
const BAD_INVITE = 'Código de convite inválido ou já utilizado. Peça um novo código ao estabelecimento.';
const readInvite = async (typed: string): Promise<Invite> => {
  const code = typed.trim().toUpperCase();
  const snap = code ? await getDoc(doc(db, 'professionalInvites', code)).catch(() => null) : null;
  const inv = snap && snap.exists() ? snap.data() : null;
  if (!inv || inv.status !== 'pending' || !inv.businessId || !inv.professionalId) throw new Error(BAD_INVITE);
  return { businessId: inv.businessId, professionalId: inv.professionalId, code };
};
/** Conta, profissional e convite mudam juntos: se um falhar, nenhum fica pela metade. */
const linkInvite = async (uid: string, inv: Invite, account: DocumentData) => {
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid), { ...account, businessId: inv.businessId, professionalId: inv.professionalId }, { merge: true });
  batch.update(doc(db, 'professionals', inv.professionalId), {
    accessUserId: uid, appAccess: true, inviteCode: inv.code, updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'professionalInvites', inv.code), { status: 'used', usedBy: uid, usedAt: serverTimestamp() });
  await batch.commit().catch((e) => {
    // convite de um profissional que o dono ja excluiu
    throw ['permission-denied', 'not-found'].includes(e?.code) ? new Error(BAD_INVITE) : e;
  });
};

const LAST_TYPE_KEY = 'agendmy:lastUserType';
/** Tipo da ultima conta que entrou neste aparelho (enquanto o login ainda carrega). */
export const lastUserType = (): string | null => {
  try {
    return localStorage.getItem(LAST_TYPE_KEY);
  } catch {
    return null;
  }
};

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ready, setReady] = useState(false);

  // lembra o tipo da conta neste aparelho: ao abrir o site, o profissional nao ve a tela de cliente piscar
  useEffect(() => {
    if (!ready) return;
    try {
      if (profile?.userType) localStorage.setItem(LAST_TYPE_KEY, profile.userType);
      else localStorage.removeItem(LAST_TYPE_KEY);
    } catch {
      /* navegador sem armazenamento */
    }
  }, [ready, profile?.userType]);

  useEffect(() => onAuthStateChanged(auth, async (u) => {
    if (!u) {
      setUser(null);
      setProfile(null);
      setReady(true);
      return;
    }
    const p = await loadProfile(u);
    setUser(u);
    import('./lib/push').then((m) => m.refreshPush(u.uid)).catch(() => undefined);
    setProfile((prev) => (prev && prev.uid === u.uid && ((prev.name && !p.name) || (prev.userType && !p.userType)) ? prev : p));
    setReady(true);
  }), []);

  // nome, foto e vinculo da conta em tempo real (trocados em outro aparelho ou pelo Admin).
  // So atualiza um perfil ja carregado: no meio do cadastro, quem manda e o proprio cadastro.
  useEffect(() => {
    if (!user) return undefined;
    return onSnapshot(doc(db, 'users', user.uid), (s) => {
      if (!s.exists()) return;
      const p = toProfile(user, s.data());
      setProfile((prev) => (!prev || prev.uid !== p.uid || !prev.userType || !p.userType
        || JSON.stringify(prev) === JSON.stringify(p) ? prev : p));
    }, () => undefined);
  }, [user]);

  const login = async (email: string, password: string, opts: { remember?: boolean; type?: UserType } = {}): Promise<Profile> => {
    await setPersistence(auth, opts.remember === false ? browserSessionPersistence : browserLocalPersistence).catch(() => undefined);
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    const p = await loadProfile(cred.user);
    const real = p.userType || 'client';
    if (opts.type && opts.type !== real) {
      await signOut(auth);
      const nome = { client: 'CLIENTE', owner: 'PROPRIETÁRIO', professional: 'PROFISSIONAL' }[real];
      throw new Error(`Esta conta é de ${nome}. Volte e escolha ${nome} para entrar.`);
    }
    return p;
  };

  const signup = async (
    name: string, email: string, password: string, phone: string,
    type: UserType = 'client', extra: { establishmentName?: string; inviteCode?: string } = {},
  ) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    const u = cred.user;
    await updateProfile(u, { displayName: name.trim() });

    // profissional: o convite precisa ser valido (mesma regra do app)
    let link: Invite | null = null;
    if (type === 'professional') {
      try {
        link = await readInvite(extra.inviteCode || '');
      } catch (e) {
        await u.delete().catch(() => undefined);
        throw e;
      }
    }

    const data: Record<string, unknown> = {
      uid: u.uid, name: name.trim(), email: email.trim(), userType: type, createdAt: serverTimestamp(),
      // aceite dos Termos de Uso e da Politica de Privacidade, marcado na tela de cadastro
      termsVersion: LEGAL_VERSION, termsAcceptedAt: serverTimestamp(),
    };
    if (phone.trim()) data.phone = phone.trim();
    if (link) {
      try {
        await linkInvite(u.uid, link, data);
      } catch (e) {
        await u.delete().catch(() => undefined);
        throw e;
      }
    } else {
      await setDoc(doc(db, 'users', u.uid), data);
    }
    const p: Profile = { uid: u.uid, name: name.trim(), email: email.trim(), phone: phone.trim(), userType: type };

    if (link) {
      p.businessId = link.businessId;
      p.professionalId = link.professionalId;
    }

    if (type === 'owner') {
      const est = (extra.establishmentName || '').trim();
      // negocio, dono e conta nascem juntos: as regras aceitam um negocio por conta
      const b = doc(collection(db, 'businesses'));
      const batch = writeBatch(db);
      batch.set(b, {
        ownerId: u.uid, name: est, nameLowercase: est.toLowerCase(), description: '', address: '', phone: phone.trim(),
        email: email.trim(), logo: '', coverImage: '', imageUrl: '', category: '', rating: 0, reviewCount: 0, active: true,
        workingHours: {
          sunday: { open: false, start: '09:00', end: '18:00' },
          monday: { open: true, start: '09:00', end: '18:00' },
          tuesday: { open: true, start: '09:00', end: '18:00' },
          wednesday: { open: true, start: '09:00', end: '18:00' },
          thursday: { open: true, start: '09:00', end: '18:00' },
          friday: { open: true, start: '09:00', end: '18:00' },
          saturday: { open: true, start: '09:00', end: '14:00' },
        },
        policies: { cancellationTimeLimit: 24, cancellationFee: 0, noShowFee: 0, advanceBookingLimit: 30 },
        notifications: { confirmationEnabled: true, reminderEnabled: true, reminderTime: 24 },
        paymentMethods: { cash: true, creditCard: false, debitCard: false, pix: false, transfer: false, inApp: false },
        defaultCommissionRate: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', u.uid), { businessId: b.id });
      batch.set(doc(db, 'owners', u.uid), { userId: u.uid, businessId: b.id, businessName: est, createdAt: serverTimestamp() });
      await batch.commit();
      p.businessId = b.id;
    }

    // confirma que o e-mail e mesmo da pessoa; o cadastro nao espera por isso
    sendEmailVerification(u).catch(() => undefined);

    if (type === 'client') {
      await setDoc(doc(db, 'clients', u.uid), { userId: u.uid, createdAt: serverTimestamp() });
    }
    setProfile(p);
  };

  const joinWithCode = async (code: string) => {
    const u = auth.currentUser;
    if (!u) throw new Error('Entre na sua conta primeiro.');
    await linkInvite(u.uid, await readInvite(code), {});
    setProfile(await loadProfile(u));
  };

  // admin cuidando do negocio de um dono: as telas do estabelecimento abrem com o negocio escolhido
  const managed = useManaged();
  const viewProfile = useMemo<Profile | null>(
    () => (profile && profile.role === 'admin' && managed ? { ...profile, userType: 'owner', businessId: managed.id, professionalId: undefined } : profile),
    [profile, managed],
  );

  const value: AuthValue = {
    user, profile: viewProfile, ready, login, signup, joinWithCode,
    resetPassword: (email) => sendPasswordResetEmail(auth, email.trim()),
    refreshProfile: async () => {
      if (auth.currentUser) setProfile(await loadProfile(auth.currentUser));
    },
    logout: async () => {
      stopManaging();
      if (auth.currentUser) {
        const m = await import('./lib/push').catch(() => null);
        if (m) await m.disablePush(auth.currentUser.uid);
      }
      await signOut(auth);
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
};

export const useAuth = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('AuthProvider ausente');
  return v;
};
