// Painel Admin: leituras e escritas (mesmas regras do app, services/admin*.ts).
import {
  addDoc, collection, collectionGroup, doc, getDocs, onSnapshot, serverTimestamp, setDoc, updateDoc, writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { DEFAULT_CATEGORIES } from './data';
import { readSubs } from './subcategories';
import type { Category, Subcategory } from './types';

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export const toDate = (v: unknown): Date | null => {
  if (v instanceof Date) return v;
  const t = v as { toDate?: () => Date } | undefined;
  return t && typeof t.toDate === 'function' ? t.toDate() : null;
};
const DAY = 864e5;

export interface AdminBiz { id: string; name: string; city?: string; state?: string; category?: string; active: boolean; rating?: number; phone?: string; ownerId?: string; createdAt: Date | null; raw: Any }
export interface AdminUser { uid: string; name: string; email: string; userType: 'client' | 'owner' | 'professional' | 'unknown'; businessId?: string; role?: string; createdAt: Date | null }

export const getAllBusinesses = async (): Promise<AdminBiz[]> => {
  const s = await getDocs(collection(db, 'businesses'));
  return s.docs.map((d) => {
    const x = d.data();
    return { id: d.id, name: x.name || '', city: x.city, state: x.state, category: x.category, active: x.active === true, rating: Number(x.rating) || 0, phone: x.phone, ownerId: x.ownerId, createdAt: toDate(x.createdAt), raw: x };
  }).sort((a, b) => a.name.localeCompare(b.name));
};

export const getAllUsers = async (): Promise<AdminUser[]> => {
  const s = await getDocs(collection(db, 'users'));
  return s.docs.map((d) => {
    const x = d.data();
    const t = x.userType;
    return {
      uid: d.id, name: x.name || x.displayName || '', email: x.email || '',
      userType: t === 'client' || t === 'owner' || t === 'professional' ? t : 'unknown',
      businessId: x.businessId || undefined, role: x.role === 'admin' ? 'admin' : undefined, createdAt: toDate(x.createdAt),
    } as AdminUser;
  }).sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));
};

// consultas que as telas do Admin acompanham para se atualizar sozinhas
export const allBusinesses = () => collection(db, 'businesses');
export const allUsers = () => collection(db, 'users');
export const allAppointments = () => collection(db, 'appointments');
export const allReviews = () => collectionGroup(db, 'reviews');

export const updateBiz = (id: string, data: Any) => updateDoc(doc(db, 'businesses', id), data);

// ---------- analytics ----------
export interface RankItem { label: string; count: number }
const rank = (m: Map<string, number>): RankItem[] => [...m].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
const inc = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) || 0) + 1);

export const getAnalytics = async () => {
  const now = Date.now();
  const recent = (d: Date | null) => !!d && now - d.getTime() <= 30 * DAY;
  const [biz, users, appts, cats] = await Promise.all([
    getAllBusinesses(), getAllUsers(),
    getDocs(collection(db, 'appointments')).then((s) => s.docs.map((d) => d.data())).catch(() => [] as Any[]),
    getDocs(collection(db, 'categories')).then((s) => (s.empty ? DEFAULT_CATEGORIES : s.docs.map((d) => ({ id: d.id, name: d.get('name') || d.id }) as Category))).catch(() => DEFAULT_CATEGORIES),
  ]);
  const catName = new Map([['outros', 'Outros'], ...cats.map((c): [string, string] => [c.id, c.name])]);
  const st = new Map<string, number>(); const ci = new Map<string, number>(); const ca = new Map<string, number>();
  const withoutCity: string[] = [];
  biz.forEach((b) => {
    const city = (b.city || '').trim(); const state = (b.state || '').trim().toUpperCase();
    if (state) inc(st, state);
    if (city) inc(ci, state ? `${city} - ${state}` : city); else withoutCity.push(b.name || 'Sem nome');
    inc(ca, catName.get(b.category || '') || b.category || 'Sem categoria');
  });
  const a = { total: appts.length, scheduled: 0, confirmed: 0, completed: 0, cancelled: 0, noShow: 0, completedValue: 0, newLast30: 0 };
  appts.forEach((x) => {
    if (x.status === 'scheduled') a.scheduled++;
    else if (x.status === 'confirmed') a.confirmed++;
    else if (x.status === 'completed') { a.completed++; a.completedValue += Number(x.price) || 0; } else if (x.status === 'cancelled') a.cancelled++;
    else if (x.status === 'no_show') a.noShow++;
    if (recent(toDate(x.createdAt))) a.newLast30++;
  });
  const active = biz.filter((b) => b.active).length;
  return {
    businesses: { total: biz.length, active, inactive: biz.length - active, newLast30: biz.filter((b) => recent(b.createdAt)).length },
    users: { total: users.length, clients: users.filter((u) => u.userType === 'client').length, owners: users.filter((u) => u.userType === 'owner').length, professionals: users.filter((u) => u.userType === 'professional').length, newLast30: users.filter((u) => recent(u.createdAt)).length },
    appointments: a, byState: rank(st), byCity: rank(ci), byCategory: rank(ca),
    withoutCity: withoutCity.sort((x, y) => x.localeCompare(y)), generatedAt: new Date(),
  };
};
export type Analytics = Awaited<ReturnType<typeof getAnalytics>>;

// ---------- avaliacoes ----------
export interface AdminReview {
  id: string; path: string; isLegacy: boolean; businessId: string; businessName: string; userName: string; professionalId?: string;
  professionalName?: string; rating: number; professionalRating?: number; comment: string; status: 'pending' | 'approved' | 'rejected'; date: Date | null; hasResponse: boolean;
}
export const getAllReviews = async (): Promise<AdminReview[]> => {
  const [snap, biz] = await Promise.all([getDocs(collectionGroup(db, 'reviews')), getAllBusinesses()]);
  const names = new Map(biz.map((b) => [b.id, b.name || 'Sem nome']));
  return snap.docs.map((d) => {
    const x = d.data();
    const path = d.ref.path;
    const seg = path.split('/');
    const isLegacy = seg[0] !== 'businesses';
    const businessId = isLegacy ? x.businessId || '' : seg[1];
    return {
      id: d.id, path, isLegacy, businessId, businessName: names.get(businessId) || 'Estabelecimento removido',
      userName: x.userName || 'Cliente', professionalId: x.professionalId, professionalName: x.professionalName || undefined,
      rating: Number(x.rating) || 0, professionalRating: x.professionalRating ? Number(x.professionalRating) : undefined,
      comment: x.comment || '', status: x.status === 'approved' || x.status === 'rejected' ? x.status : 'pending',
      date: toDate(x.date) || toDate(x.createdAt), hasResponse: !!x.response?.text,
    } as AdminReview;
  }).sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0));
};

// ---------- categorias ----------
export const watchAllCategories = (cb: (l: Category[], fromDb: boolean) => void) =>
  onSnapshot(collection(db, 'categories'), (s) => {
    if (s.empty) return cb(DEFAULT_CATEGORIES, false);
    cb(s.docs.map((d) => {
      const x = d.data();
      return { id: d.id, name: x.name || d.id, icon: x.icon || 'category', order: Number(x.order) || 999, active: x.active !== false, subs: readSubs(x.name || d.id, x.subs) };
    }).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)), true);
  }, () => cb(DEFAULT_CATEGORIES, false));

export const slugify = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const seed = async (fromDb: boolean) => {
  if (fromDb) return;
  const b = writeBatch(db);
  DEFAULT_CATEGORIES.forEach((c) => b.set(doc(db, 'categories', c.id), { name: c.name, icon: c.icon || 'category', order: c.order, active: c.active, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  await b.commit();
};
export const saveCategory = async (all: Category[], fromDb: boolean, input: { id?: string; name: string; icon: string }) => {
  const name = input.name.trim();
  if (!name) throw new Error('Informe o nome da categoria.');
  await seed(fromDb);
  if (input.id) {
    // guarda as subcategorias junto: a lista inicial depende do nome, que pode estar mudando
    const subs = all.find((c) => c.id === input.id)?.subs || [];
    await updateDoc(doc(db, 'categories', input.id), { name, icon: input.icon, subs, updatedAt: serverTimestamp() });
    return { id: input.id, name };
  }
  let id = slugify(name) || `categoria-${Date.now()}`;
  if (all.some((c) => c.id === id)) id = `${id}-${Date.now().toString(36)}`;
  const max = all.reduce((m, c) => Math.max(m, c.order || 0), 0);
  await setDoc(doc(db, 'categories', id), { name, icon: input.icon, order: max + 1, active: true, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  return { id, name };
};
export const saveSubs = async (fromDb: boolean, categoryId: string, subs: Subcategory[]) => {
  await seed(fromDb);
  await updateDoc(doc(db, 'categories', categoryId), { subs, updatedAt: serverTimestamp() });
};
export const setCategoryActive = async (fromDb: boolean, id: string, active: boolean) => {
  await seed(fromDb);
  await updateDoc(doc(db, 'categories', id), { active, updatedAt: serverTimestamp() });
};
export const moveCategory = async (all: Category[], fromDb: boolean, id: string, dir: 'up' | 'down') => {
  await seed(fromDb);
  const list = [...all];
  const i = list.findIndex((c) => c.id === id);
  const j = dir === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= list.length) return;
  const [m] = list.splice(i, 1);
  list.splice(j, 0, m);
  const b = writeBatch(db);
  list.forEach((c, k) => {
    if (c.order !== k + 1 || !fromDb) b.update(doc(db, 'categories', c.id), { order: k + 1, updatedAt: serverTimestamp() });
  });
  await b.commit();
};

// ---------- comunicados ----------
export type Audience = 'all' | 'client' | 'owner' | 'professional';
export interface AdminAnn {
  id: string; title: string; body: string; audience: Audience; status: 'pending' | 'sending' | 'sent' | 'error'; createdAt: Date | null;
  tokens?: number; successCount?: number; errorMessage?: string;
}
export const watchAnnouncements = (cb: (l: AdminAnn[]) => void) =>
  onSnapshot(collection(db, 'announcements'), (s) => cb(s.docs.map((d) => {
    const x = d.data();
    return {
      id: d.id, title: x.title || '', body: x.body || '', audience: ['client', 'owner', 'professional'].includes(x.audience) ? x.audience : 'all',
      status: ['sending', 'sent', 'error'].includes(x.status) ? x.status : 'pending', createdAt: toDate(x.createdAt),
      tokens: typeof x.tokens === 'number' ? x.tokens : undefined, successCount: typeof x.successCount === 'number' ? x.successCount : undefined, errorMessage: x.errorMessage,
    } as AdminAnn;
  }).sort((a, b) => (b.createdAt?.getTime() ?? Infinity) - (a.createdAt?.getTime() ?? Infinity)).slice(0, 20)), () => cb([]));
export const sendAnnouncement = (title: string, body: string, audience: Audience, createdBy: string) =>
  addDoc(collection(db, 'announcements'), { title: title.trim(), body: body.trim(), audience, status: 'pending', createdBy, createdAt: serverTimestamp() });
export const countDevices = () => getDocs(collectionGroup(db, 'tokens')).then((s) => s.docs.length).catch(() => 0);
