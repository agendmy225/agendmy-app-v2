// Leitura e escrita no Firestore: mesmas colecoes e regras do aplicativo.
import {
  collection, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc, where,
} from 'firebase/firestore';
import { db, getFunctionsSP } from '../firebase';
import { isHomeOnly } from './homeService';
import { watchList } from './live';
import { readSubs } from './subcategories';
import type { Appointment, Business, Category, HomeVisit, Professional, Review, Service, TransportInfo } from './types';

type Raw = Record<string, any>;

/** Normaliza campos antigos (logotipo, localização, GeoPoint) igual ao app. */
export const mapBusiness = (id: string, data: Raw): Business => {
  const d: Raw = { ...data };
  if (d.logotipo && !d.logo) d.logo = d.logotipo;
  const legacy = d['localização'];
  if (legacy && !d.location) {
    if (legacy._latitude !== undefined) d.location = { latitude: legacy._latitude, longitude: legacy._longitude };
    else if (legacy.latitude !== undefined) d.location = { latitude: legacy.latitude, longitude: legacy.longitude };
  }
  if (d.location && typeof d.location === 'object' && '_latitude' in d.location) {
    d.location = { latitude: d.location._latitude, longitude: d.location._longitude, address: d.location.address, city: d.location.city };
  }
  if (d.location) {
    const lat = Number(d.location.latitude);
    const lng = Number(d.location.longitude);
    d.location = isFinite(lat) && isFinite(lng) && (lat !== 0 || lng !== 0)
      ? { ...d.location, latitude: lat, longitude: lng }
      : undefined;
  }
  return { id, ...d } as Business;
};

export const isBookable = (b: Business) => b.active !== false && b.suspendedForPayment !== true;

/** O que ainda falta no cadastro para o estabelecimento aparecer nas listas. */
export const missingData = (b: Business) =>
  [!b.category && 'categoria', !(b.city && b.state) && 'cidade e estado', !b.address && !isHomeOnly(b) && 'endereço'].filter(Boolean) as string[];

/** Estabelecimentos da tela inicial em tempo real. fromCache: sem internet, veio do aparelho. */
export const watchActiveBusinesses = (max: number, cb: (l: Business[], fromCache: boolean) => void, onErr: () => void) =>
  watchList(query(collection(db, 'businesses'), where('active', '==', true), orderBy('createdAt', 'desc'), limit(max)),
    (snap) => cb(snap.docs.map((s) => mapBusiness(s.id, s.data())).filter((b) => b.suspendedForPayment !== true && !missingData(b).length), snap.metadata.fromCache), onErr);

export const getBusiness = async (id: string): Promise<Business | null> => {
  const s = await getDoc(doc(db, 'businesses', id));
  return s.exists() ? mapBusiness(s.id, s.data()) : null;
};

export const watchBusiness = (id: string, cb: (b: Business | null) => void) =>
  onSnapshot(doc(db, 'businesses', id), (s) => cb(s.exists() ? mapBusiness(s.id, s.data()) : null), () => cb(null));

/** Servicos ativos em tempo real (preco, promocao, servico novo). */
export const watchServices = (businessId: string, cb: (list: Service[]) => void, onErr?: () => void) =>
  watchList(query(collection(db, 'businesses', businessId, 'services'), where('active', '==', true), orderBy('name')),
    (snap) => cb(snap.docs.map((s) => ({ id: s.id, ...s.data() }) as Service)), onErr);

/** Nomes dos servicos ativos de um estabelecimento. */
export const getServiceNames = async (businessId: string): Promise<string[]> =>
  (await getDocs(query(collection(db, 'businesses', businessId, 'services'), where('active', '==', true)))).docs.map((d) => String(d.get('name') || ''));

export const getService = async (businessId: string, serviceId: string): Promise<Service | null> => {
  const s = await getDoc(doc(db, 'businesses', businessId, 'services', serviceId));
  return s.exists() ? ({ id: s.id, ...s.data() } as Service) : null;
};

export const watchService = (businessId: string, serviceId: string, cb: (s: Service | null) => void) =>
  onSnapshot(doc(db, 'businesses', businessId, 'services', serviceId),
    (s) => cb(s.exists() ? ({ id: s.id, ...s.data() } as Service) : null), () => cb(null));

/** Profissionais em tempo real: foto de perfil e galeria mudam sozinhas na pagina aberta. */
export const watchProfessionals = (businessId: string, cb: (list: Professional[]) => void, onErr?: () => void) =>
  watchList(query(collection(db, 'professionals'), where('businessId', '==', businessId), where('active', '==', true), orderBy('name')),
    (snap) => cb(snap.docs.map((s) => ({ id: s.id, ...s.data() }) as Professional)), onErr);

export const watchReviews = (businessId: string, max: number, cb: (list: Review[]) => void) =>
  watchList(query(collection(db, 'businesses', businessId, 'reviews'), where('status', '==', 'approved'), orderBy('date', 'desc'), limit(max)),
    (snap) => cb(snap.docs.map((s) => ({ id: s.id, ...s.data() }) as Review)));

export const DEFAULT_CATEGORIES: Category[] = [
  ['saloes-beleza', 'Salões de Beleza', 'content-cut'], ['barbearias', 'Barbearias', 'storefront'], ['estetica', 'Estética', 'spa'],
  ['pet-shops', 'Pet Shops', 'pets'], ['tatuagem', 'Tatuagem', 'brush'], ['academia', 'Academias', 'fitness-center'],
  ['odontologia', 'Odontologia', 'healing'], ['fisioterapia', 'Fisioterapia', 'accessibility'], ['massagem', 'Massagem', 'spa'],
  ['manicure', 'Manicure/Pedicure', 'colorize'],
].map(([id, name, icon], i) => ({ id, name, icon, order: i + 1, active: true, subs: readSubs(name, undefined) }));

export const watchCategories = (cb: (l: Category[]) => void) =>
  watchList(collection(db, 'categories'), (snap) => {
    if (snap.empty) return cb(DEFAULT_CATEGORIES);
    return cb(snap.docs
      .map((s) => {
        const d = s.data();
        return { id: s.id, name: d.name || s.id, order: Number(d.order) || 999, active: d.active !== false, icon: d.icon || 'category', subs: readSubs(d.name || s.id, d.subs) };
      })
      .filter((c) => c.active)
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)));
  }, () => cb(DEFAULT_CATEGORIES));

/** Agendamentos do cliente em tempo real. */
export const watchMyAppointments = (uid: string, cb: (list: Appointment[]) => void, onErr: (e: unknown) => void) =>
  onSnapshot(
    query(collection(db, 'appointments'), where('clientId', '==', uid)),
    (snap) => {
      const list = snap.docs.map((s) => ({ id: s.id, ...s.data() }) as Appointment);
      cb(list);
    },
    onErr,
  );

export const cancelAppointment = (id: string) =>
  updateDoc(doc(db, 'appointments', id), { status: 'cancelled', cancelledBy: 'client', cancelledAt: serverTimestamp(), updatedAt: serverTimestamp() });

export const markRead = (id: string) => updateDoc(doc(db, 'appointments', id), { clientUnread: false });

export const getFreeSlots = async (p: {
  professionalId: string; date: string; durationMin: number; ignoreAppointmentId?: string | null; home?: boolean;
}): Promise<string[]> => {
  const { httpsCallable } = await import('firebase/functions');
  const fn = httpsCallable<Raw, { slots?: string[] }>(await getFunctionsSP(), 'horariosLivres');
  const res = await fn({
    professionalId: p.professionalId, date: p.date, durationMin: p.durationMin, stepMin: 30, ignoreAppointmentId: p.ignoreAppointmentId || null, home: p.home === true,
  });
  return Array.isArray(res.data?.slots) ? res.data.slots : [];
};

export const createBooking = async (p: {
  businessId: string; serviceId: string; professionalId: string; sessions: { date: string; time: string }[];
  /** preco que o cliente viu: se o dono mudou, a funcao recusa e a tela mostra o novo */
  price: number;
  transport?: TransportInfo; homeVisit?: HomeVisit;
}): Promise<string[]> => {
  const { httpsCallable } = await import('firebase/functions');
  const fn = httpsCallable<Raw, { ids?: string[] }>(await getFunctionsSP(), 'criarAgendamento');
  const res = await fn(p);
  return res.data?.ids || [];
};
