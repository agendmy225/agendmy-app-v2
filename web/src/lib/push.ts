// Notificacoes no navegador (Firebase Cloud Messaging).
// O token vai para users/{uid}/tokens/{token}, o mesmo lugar do app:
// as funcoes do servidor ja enviam para la (confirmacao, lembrete etc.).
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { deleteToken, getMessaging, getToken, isSupported } from 'firebase/messaging';
import { app, db } from '../firebase';
import { isIOS, isStandalone } from '../components/InstallBanner';

export const VAPID_KEY = (import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined) || '';
const LS = 'agendmy.pushToken';

export type PushState =
  | 'off'            // chave ainda nao configurada no site
  | 'ios-install'    // iPhone: precisa adicionar a tela de inicio antes
  | 'unsupported'    // navegador sem suporte
  | 'default'        // pode pedir
  | 'granted'        // ativadas
  | 'denied';        // bloqueadas pelo cliente

export const pushState = async (): Promise<PushState> => {
  if (!VAPID_KEY) return 'off';
  if (isIOS() && !isStandalone()) return 'ios-install';
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return 'unsupported';
  if (!(await isSupported().catch(() => false))) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission === 'granted') return 'granted';
  return 'default';
};

const swRegistration = async () => {
  const existing = await navigator.serviceWorker.getRegistration('/');
  if (existing) return existing;
  await navigator.serviceWorker.register('/sw.js');
  return navigator.serviceWorker.ready;
};

/** Pede permissao (se preciso) e salva o token do aparelho na conta. */
export const enablePush = async (uid: string): Promise<PushState> => {
  const st = await pushState();
  if (st !== 'default' && st !== 'granted') return st;
  if (Notification.permission !== 'granted') {
    const p = await Notification.requestPermission();
    if (p !== 'granted') return p === 'denied' ? 'denied' : 'default';
  }
  const token = await getToken(getMessaging(app), { vapidKey: VAPID_KEY, serviceWorkerRegistration: await swRegistration() });
  if (!token) throw new Error('Não foi possível ativar as notificações neste aparelho.');
  await setDoc(doc(db, 'users', uid, 'tokens', token), {
    token,
    platform: 'web',
    userAgent: navigator.userAgent.slice(0, 200),
    updatedAt: serverTimestamp(),
  }, { merge: true });
  try {
    localStorage.setItem(LS, token);
  } catch {
    /* ok */
  }
  return 'granted';
};

/** Garante o token salvo quando a permissao ja foi dada (ex.: entrou em outra conta). */
export const refreshPush = async (uid: string) => {
  if ((await pushState()) === 'granted') await enablePush(uid).catch(() => undefined);
};

/** Ao sair da conta, este aparelho deixa de receber as notificacoes dela. */
export const disablePush = async (uid: string) => {
  let token: string | null = null;
  try {
    token = localStorage.getItem(LS);
    localStorage.removeItem(LS);
  } catch {
    /* ok */
  }
  if (!token) return;
  await deleteDoc(doc(db, 'users', uid, 'tokens', token)).catch(() => undefined);
  if (await isSupported().catch(() => false)) await deleteToken(getMessaging(app)).catch(() => undefined);
};
