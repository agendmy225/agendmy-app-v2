// Area do estabelecimento (dono) e do profissional: mesmas colecoes e regras do app.
import { useEffect, useState } from 'react';
import {
  collection, doc, getDocs, limit, onSnapshot, query, serverTimestamp, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import type { Profile } from '../auth';
import { mapBusiness } from './data';
import type { AppointmentStatus, Business, HomeVisit, Professional, TransportInfo } from './types';
import { parseDateKey, parseDurationMin } from './schedule';

export interface StaffAppt {
  id: string;
  businessId: string;
  businessName?: string;
  serviceId?: string;
  serviceName: string;
  professionalId: string;
  professionalName?: string;
  clientId?: string;
  clientName: string;
  clientPhone?: string;
  date: string;
  time: string;
  price: number;
  duration: string | number;
  status: AppointmentStatus;
  packageId?: string;
  transport?: TransportInfo;
  homeVisit?: HomeVisit;
  /** minutos reservados antes e depois do atendimento em casa */
  travelMin?: number;
  createdBy?: string;
  notes?: string;
}

export interface StaffContext {
  loading: boolean;
  error: string | null;
  role: 'owner' | 'professional';
  business: Business | null;
  professional: Professional & { appAccess?: boolean; accessUserId?: string } | null;
  professionals: Professional[];
  noAccess: boolean;
}

/** Descobre o estabelecimento (e o profissional) da conta logada. */
export const useStaffContext = (profile: Profile | null): StaffContext => {
  const role = profile?.userType === 'professional' ? 'professional' : 'owner';
  const [businessId, setBusinessId] = useState<string | null | undefined>(profile?.businessId);
  const [business, setBusiness] = useState<Business | null>(null);
  const [professional, setProfessional] = useState<StaffContext['professional']>(null);
  const [professionals, setProfessionals] = useState<Professional[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // dono sem businessId salvo: procura pelo ownerId (igual ao app)
  useEffect(() => {
    if (!profile) return;
    if (profile.businessId) {
      setBusinessId(profile.businessId);
      return;
    }
    if (role === 'owner') {
      getDocs(query(collection(db, 'businesses'), where('ownerId', '==', profile.uid), limit(1)))
        .then((s) => setBusinessId(s.empty ? null : s.docs[0].id))
        .catch(() => setBusinessId(null));
    } else {
      setBusinessId(null);
    }
  }, [profile, role]);

  useEffect(() => {
    if (businessId === undefined) return;
    if (businessId === null) {
      setLoading(false);
      return;
    }
    return onSnapshot(doc(db, 'businesses', businessId), (s) => {
      setBusiness(s.exists() ? mapBusiness(s.id, s.data()) : null);
      setLoading(false);
    }, () => {
      setError('Não foi possível carregar o estabelecimento.');
      setLoading(false);
    });
  }, [businessId]);

  useEffect(() => {
    if (role !== 'professional' || !profile?.professionalId) return;
    return onSnapshot(doc(db, 'professionals', profile.professionalId), (s) => {
      setProfessional(s.exists() ? ({ id: s.id, ...s.data() } as StaffContext['professional']) : null);
    }, () => setProfessional(null));
  }, [role, profile?.professionalId]);

  useEffect(() => {
    if (role !== 'owner' || !businessId) return;
    return onSnapshot(query(collection(db, 'professionals'), where('businessId', '==', businessId)), (s) => {
      setProfessionals(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Professional).sort((a, b) => a.name.localeCompare(b.name)));
    }, () => setProfessionals([]));
  }, [role, businessId]);

  const noAccess = role === 'professional' && !!professional &&
    !(professional.appAccess === true && professional.accessUserId === profile?.uid);

  return { loading, error, role, business, professional, professionals, noAccess };
};

/** Agendamentos do estabelecimento (dono) ou do profissional, em tempo real. */
export const useStaffAppointments = (role: 'owner' | 'professional', key: string | undefined) => {
  const [list, setList] = useState<StaffAppt[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!key) return;
    const field = role === 'owner' ? 'businessId' : 'professionalId';
    return onSnapshot(query(collection(db, 'appointments'), where(field, '==', key)), (s) => {
      setList(s.docs.map((d) => {
        const a = d.data();
        return {
          id: d.id, ...a,
          status: (a.status as AppointmentStatus) || 'scheduled',
          clientName: a.clientName || 'Cliente',
          serviceName: a.serviceName || 'Serviço',
          price: Number(a.price) || 0,
        } as StaffAppt;
      }));
    }, () => setError('Não foi possível carregar a agenda. Verifique a internet.'));
  }, [role, key]);
  return { list, error };
};

/**
 * Atendimento que ja passou (horario + duracao) e continua "a confirmar" ou "confirmado":
 * o dono esqueceu de dar baixa, entao ele nao entra na receita (so "concluido" soma).
 */
export const isOverdue = (a: Pick<StaffAppt, 'date' | 'time' | 'duration' | 'status'>, now = new Date()) => {
  if (a.status !== 'scheduled' && a.status !== 'confirmed') return false;
  if (!a.date) return false;
  const end = parseDateKey(a.date);
  const [h, m] = String(a.time || '23:59').split(':').map((n) => parseInt(n, 10) || 0);
  end.setHours(h, m + parseDurationMin(a.duration), 0, 0);
  return end.getTime() <= now.getTime();
};

/** O dono escolhe se os profissionais veem a soma dos proprios valores. Vale para todas as categorias. */
export const showsProEarnings = (b: Pick<Business, 'showProEarnings'>) => b.showProEarnings !== false;

/** Banner padrao: "voce esqueceu de finalizar N atendimentos". value null: sem falar de valores. */
export const overdueText = (n: number, value: number | null) =>
  `${n > 1 ? `${n} atendimentos já passaram e não foram finalizados` : '1 atendimento já passou e não foi finalizado'}` +
  (value === null ? '. Marque cada um como concluído ou falta.'
    : `${value ? ` (R$ ${value.toFixed(2).replace('.', ',')})` : ''}. Enquanto não marcar como concluído ou falta, esse valor não entra na soma da semana e do mês.`);

export const setStatus = (id: string, status: AppointmentStatus) =>
  updateDoc(doc(db, 'appointments', id), { status, updatedAt: serverTimestamp() });

export const reschedule = (id: string, date: string, time: string) =>
  updateDoc(doc(db, 'appointments', id), {
    date, time, status: 'confirmed', rescheduledBy: 'professional', updatedAt: serverTimestamp(),
  });

/** Encaixe: um horario ou varias sessoes de um pacote, cada uma com a sua parte do preco. */
export const createWalkIn = (data: {
  businessId: string; businessName: string; serviceId: string; serviceName: string; duration: number;
  professionalId: string; professionalName: string; userId: string; clientName: string; clientPhone: string;
  sessions: { date: string; time: string; price: number }[]; createdBy: 'owner' | 'professional';
  homeVisit?: HomeVisit; travelMin?: number;
}) => {
  const batch = writeBatch(db);
  const packageId = data.sessions.length > 1 ? doc(collection(db, 'appointments')).id : null;
  data.sessions.forEach((s) => batch.set(doc(collection(db, 'appointments')), {
    businessId: data.businessId,
    businessName: data.businessName,
    serviceId: data.serviceId,
    serviceName: data.serviceName,
    price: s.price,
    duration: String(data.duration),
    professionalId: data.professionalId,
    professionalName: data.professionalName,
    clientId: data.userId,
    clientName: data.clientName.trim(),
    clientPhone: data.clientPhone.trim(),
    date: s.date,
    time: s.time,
    status: 'confirmed',
    notes: '',
    ...(packageId ? { packageId } : {}),
    ...(data.homeVisit ? { homeVisit: data.homeVisit, travelMin: data.travelMin || 0 } : {}),
    createdBy: data.createdBy,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));
  return batch.commit();
};
