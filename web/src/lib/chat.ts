// Mensagens (mesma colecao "chats" do app).
import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from '../firebase';

export interface ChatMsg { id: string; senderId: string; text: string; createdAt?: { toDate?: () => Date; seconds?: number } }
export interface Chat {
  id: string; participants: string[]; lastMessage?: { text?: string; createdAt?: unknown } | null; updatedAt?: unknown;
  clientId?: string; ownerId?: string; businessId?: string; businessName?: string; unread?: Record<string, number>;
}

const SUPPORT = 'suporte_';
/** Conversa com o suporte do AgendMy: o id garante (pelas regras do banco) que e o suporte mesmo. */
export const isSupportChat = (id: string) => id.startsWith(SUPPORT);
export const isMySupportChat = (id: string, uid?: string) => !!uid && id === SUPPORT + uid;

/** Abre a conversa do suporte com uma pessoa (chamado por ela mesma ou pelo admin). */
export const openSupportChat = async (p: { target: string; businessId?: string; businessName?: string }) => {
  const id = SUPPORT + p.target;
  const ref = doc(db, 'chats', id);
  if ((await getDoc(ref)).exists()) return id;
  const admins = (await getDocs(query(collection(db, 'users'), where('role', '==', 'admin')))).docs.map((d) => d.id).filter((u) => u !== p.target);
  if (!admins.length) throw new Error('Não foi possível abrir a conversa com o suporte.');
  // a pessoa vem primeiro: a notificacao vai para o primeiro participante que nao e quem enviou
  const data: Record<string, unknown> = {
    participants: [p.target, ...admins], ownerId: p.target, clientId: admins[0], support: true, lastMessage: null, updatedAt: serverTimestamp(),
  };
  if (p.businessId) data.businessId = p.businessId;
  if (p.businessName) data.businessName = p.businessName;
  await setDoc(ref, data);
  return id;
};

export const watchChats = (uid: string, cb: (l: Chat[]) => void) =>
  onSnapshot(query(collection(db, 'chats'), where('participants', 'array-contains', uid)),
    (s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Chat)), () => cb([]));

export const watchChat = (id: string, cb: (c: Chat | null) => void) =>
  onSnapshot(doc(db, 'chats', id), (s) => cb(s.exists() ? ({ id: s.id, ...s.data() } as Chat) : null), () => cb(null));

/** Quantas respostas do suporte a pessoa ainda nao leu. */
export const useSupportUnread = (uid?: string) => {
  const [n, setN] = useState(0);
  useEffect(() => (uid ? watchChat(SUPPORT + uid, (c) => setN(Number((c?.unread || {})[uid] || 0))) : setN(0)), [uid]);
  return n;
};

export const watchMessages = (chatId: string, cb: (l: ChatMsg[]) => void) =>
  onSnapshot(query(collection(db, 'chats', chatId, 'messages'), orderBy('createdAt', 'asc')),
    (s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data() }) as ChatMsg)), () => cb([]));

export const sendMsg = async (chatId: string, senderId: string, text: string) => {
  await addDoc(collection(db, 'chats', chatId, 'messages'), { senderId, text, createdAt: serverTimestamp(), isRead: false });
  await updateDoc(doc(db, 'chats', chatId), { lastMessage: { text, createdAt: serverTimestamp() }, updatedAt: serverTimestamp() });
};

export const deleteMsg = (chatId: string, id: string) => deleteDoc(doc(db, 'chats', chatId, 'messages', id));

export const clearUnread = (chatId: string, uid: string) =>
  updateDoc(doc(db, 'chats', chatId), { [`unread.${uid}`]: 0 }).catch(() => undefined);

/** Abre a conversa do cliente com o estabelecimento (cria se nao existir). */
export const openChatWith = async (p: { me: string; meIsClient: boolean; other: string; businessId?: string; businessName?: string }) => {
  if (!p.me || !p.other || p.me === p.other) throw new Error('Não foi possível abrir a conversa.');
  const s = await getDocs(query(collection(db, 'chats'), where('participants', 'array-contains', p.me)));
  const found = s.docs.find((d) => !isSupportChat(d.id) && (d.get('participants') || []).includes(p.other));
  if (found) return found.id;
  const data: Record<string, unknown> = { participants: [p.me, p.other], lastMessage: null, updatedAt: serverTimestamp() };
  if (p.businessId) data.businessId = p.businessId;
  if (p.businessName) data.businessName = p.businessName;
  if (p.meIsClient) {
    data.clientId = p.me;
    data.ownerId = p.other;
  } else {
    data.clientId = p.other;
    data.ownerId = p.me;
  }
  return (await addDoc(collection(db, 'chats'), data)).id;
};

const names = new Map<string, Promise<string>>();
export const userName = (uid: string) => {
  if (!names.has(uid)) {
    names.set(uid, getDoc(doc(db, 'users', uid)).then((s) => {
      const d = s.exists() ? s.data() : {};
      return d.name || d.displayName || (d.email ? String(d.email).split('@')[0] : '');
    }).catch(() => ''));
  }
  return names.get(uid)!;
};

export type SupportKind = 'client' | 'professional' | 'owner';
const kinds = new Map<string, Promise<SupportKind>>();
/** Tipo da conta de quem fala com o suporte (sem tipo no cadastro = cliente). */
export const supportKind = (uid: string) => {
  if (!kinds.has(uid)) {
    kinds.set(uid, getDoc(doc(db, 'users', uid)).then((s): SupportKind => {
      const t = s.get('userType');
      return t === 'owner' || t === 'professional' ? t : 'client';
    }).catch((): SupportKind => {
      kinds.delete(uid); // sem internet: tenta de novo na proxima vez
      return 'client';
    }));
  }
  return kinds.get(uid)!;
};

export const msgDate = (v: unknown): Date | null => {
  const x = v as { toDate?: () => Date; seconds?: number } | undefined;
  if (!x) return null;
  if (typeof x.toDate === 'function') return x.toDate();
  if (typeof x.seconds === 'number') return new Date(x.seconds * 1000);
  return null;
};
