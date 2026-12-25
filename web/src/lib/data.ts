// Leitura e escrita no Firestore: mesmas colecoes e regras do aplicativo.
import {
  collection, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc, where,
} from 'firebase/firestore';
import { db, getFunctionsSP } from '../firebase';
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

export const getActiveBusinesses = async (max = 100): Promise<Business[]> => {
  const snap = await getDocs(query(collection(db, 'businesses'), where('active', '==', true), orderBy('createdAt', 'desc'), limit(max)));
  return snap.docs.map((s) => mapBusiness(s.id, s.data())).filter((b) => b.suspendedForPayment !== true);
};

export const getBusiness = async (id: string): Promise<Business | null> => {
  const s = await getDoc(doc(db, 'businesses', id));
  return s.exists() ? mapBusiness(s.id, s.data()) : null;
};

export const getServices = async (businessId: string): Promise<Service[]> => {
  const snap = await getDocs(query(collection(db, 'businesses', businessId, 'services'), where('active', '==', true), orderBy('name')));
  return snap.docs.map((s) => ({ id: s.id, ...s.data() }) as Service);
};

export const getService = async (businessId: string, serviceId: string): Promise<Service | null> => {
  const s = await getDoc(doc(db, 'businesses', businessId, 'services', serviceId));
  return s.exists() ? ({ id: s.id, ...s.data() } as Service) : null;
};

export const getProfessionals = async (businessId: string): Promise<Professional[]> => {
  const snap = await getDocs(query(collection(db, 'professionals'), where('businessId', '==', businessId), where('active', '==', true), orderBy('name')));
  return snap.docs.map((s) => ({ id: s.id, ...s.data() }) as Professional);
};

/** Profissionais em tempo real: foto de perfil e galeria mudam sozinhas na pagina aberta. */
export const watchProfessionals = (businessId: string, cb: (list: Professional[]) => void) =>
  onSnapshot(query(collection(db, 'professionals'), where('businessId', '==', businessId), where('active', '==', true), orderBy('name')),
    (snap) => cb(snap.docs.map((s) => ({ id: s.id, ...s.data() }) as Professional)), () => undefined);

export const getReviews = async (businessId: string, max = 20): Promise<Review[]> => {
  const snap = await getDocs(query(collection(db, 'businesses', businessId, 'reviews'), where('status', '==', 'approved'), orderBy('date', 'desc'), limit(max)));
  return snap.docs.map((s) => ({ id: s.id, ...s.data() }) as Review);
};

export const DEFAULT_CATEGORIES: Category[] = [
  ['saloes-beleza', 'Salões de Beleza', 'content-cut'], ['barbearias', 'Barbearias', 'storefront'], ['estetica', 'Estética', 'spa'],
  ['pet-shops', 'Pet Shops', 'pets'], ['tatuagem', 'Tatuagem', 'brush'], ['academia', 'Academias', 'fitness-center'],
  ['odontologia', 'Odontologia', 'healing'], ['fisioterapia', 'Fisioterapia', 'accessibility'], ['massagem', 'Massagem', 'spa'],
  ['manicure', 'Manicure/Pedicure', 'colorize'],
].map(([id, name, icon], i) => ({ id, name, icon, order: i + 1, active: true }));

export const getCategories = async (): Promise<Category[]> => {
  try {
    const snap = await getDocs(collection(db, 'categories'));
    if (snap.empty) return DEFAULT_CATEGORIES;
    return snap.docs
      .map((s) => {
        const d = s.data();
        return { id: s.id, name: d.name || s.id, order: Number(d.order) || 999, active: d.active !== false, icon: d.icon || 'category' };
      })
      .filter((c) => c.active)
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  } catch {
    return DEFAULT_CATEGORIES;
  }
};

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
  updateDoc(doc(db, 'appointments', id), { status: 'cancelled', cancelledBy: 'client', updatedAt: serverTimestamp() });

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
  transport?: TransportInfo; homeVisit?: HomeVisit;
}): Promise<string[]> => {
  const { httpsCallable } = await import('firebase/functions');
  const fn = httpsCallable<Raw, { ids?: string[] }>(await getFunctionsSP(), 'criarAgendamento');
  const res = await fn(p);
  return res.data?.ids || [];
};
