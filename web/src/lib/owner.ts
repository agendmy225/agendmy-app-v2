// Gestao do estabelecimento (dono) e dos dados do profissional.
import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from '../firebase';
import type { Business, ProfDay, Professional, Service } from './types';

export const saveBusiness = (id: string, data: Record<string, unknown>) =>
  updateDoc(doc(db, 'businesses', id), { ...data, updatedAt: serverTimestamp() });

// ---------- endereco ----------
export const lookupCep = async (cep: string) => {
  const c = cep.replace(/\D/g, '');
  if (c.length !== 8) return null;
  try {
    const r = await fetch(`https://viacep.com.br/ws/${c}/json/`);
    const d = await r.json();
    if (!r.ok || d.erro) return null;
    return { street: d.logradouro || '', neighborhood: d.bairro || '', city: d.localidade || '', state: d.uf || '' };
  } catch {
    return null;
  }
};

/** Mesma cascata do app: endereco completo, sem numero, cidade - UF. */
export const geocode = async (full: string): Promise<{ latitude: number; longitude: number; address: string } | null> => {
  const cands = [full];
  const semNumero = full.replace(/,\s*\d+\s*(?=,|$)/, '');
  if (semNumero !== full) cands.push(semNumero);
  const m = full.match(/([^,]+)\s*-\s*([A-Za-z]{2})\s*$/);
  if (m) cands.push(`${m[1].trim()} - ${m[2].trim()}`);
  const seen = new Set<string>();
  for (const c of cands) {
    const k = c.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(c)}&format=json&limit=1&countrycodes=br&accept-language=pt-BR`);
      if (!r.ok) continue;
      const d = await r.json();
      if (Array.isArray(d) && d.length) {
        return { latitude: parseFloat(d[0].lat), longitude: parseFloat(d[0].lon), address: d[0].display_name || c };
      }
    } catch {
      /* tenta a proxima */
    }
  }
  return null;
};

// ---------- servicos ----------
export const watchAllServices = (businessId: string, cb: (s: Service[]) => void) =>
  onSnapshot(collection(db, 'businesses', businessId, 'services'), (s) =>
    cb(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Service).sort((a, b) => a.name.localeCompare(b.name))),
  () => cb([]));

export const createService = (businessId: string, data: Record<string, unknown>) =>
  addDoc(collection(db, 'businesses', businessId, 'services'), {
    isPromotionActive: false, discountPercentage: 0, promotionalPrice: 0, active: true,
    ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });

export const updateService = (businessId: string, id: string, data: Record<string, unknown>) =>
  updateDoc(doc(db, 'businesses', businessId, 'services', id), { ...data, updatedAt: serverTimestamp() });

/** Apaga de vez. Os agendamentos ja feitos guardam nome e preco, entao continuam no historico. */
export const deleteService = (businessId: string, id: string) => deleteDoc(doc(db, 'businesses', businessId, 'services', id));

export const promoPrice = (price: number, pct: number) => Math.round((price - (price * pct) / 100) * 100) / 100;

/** Depois de mexer nos servicos: selo "Promoção" e nomes dos servicos, usados pela busca da tela inicial. */
export const refreshPromoFlag = async (businessId: string) => {
  const s = await getDocs(collection(db, 'businesses', businessId, 'services'));
  const shown = s.docs.filter((d) => d.get('active') !== false);
  await updateDoc(doc(db, 'businesses', businessId), {
    hasActivePromotions: shown.some((d) => d.get('isPromotionActive') === true),
    serviceNames: shown.map((d) => String(d.get('name') || '')).filter(Boolean),
  });
};

// ---------- profissionais ----------
export type Pro = Professional & { appAccess?: boolean; accessUserId?: string; businessId?: string };

export const useBusinessPros = (businessId?: string) => {
  const [list, setList] = useState<Pro[] | null>(null);
  useEffect(() => {
    if (!businessId) return;
    return onSnapshot(query(collection(db, 'professionals'), where('businessId', '==', businessId)), (s) =>
      setList(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Pro).sort((a, b) => a.name.localeCompare(b.name))),
    () => setList([]));
  }, [businessId]);
  return list;
};

export const createPro = (data: Record<string, unknown>) =>
  addDoc(collection(db, 'professionals'), { active: true, rating: 0, ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });

export const updatePro = (id: string, data: Record<string, unknown>) =>
  updateDoc(doc(db, 'professionals', id), { ...data, updatedAt: serverTimestamp() });

/** Exclui o profissional e cancela o convite dele que ainda nao foi usado. */
export const deletePro = async (businessId: string, id: string) => {
  const inv = await getDocs(query(collection(db, 'professionalInvites'), where('businessId', '==', businessId), where('status', '==', 'pending')));
  const batch = writeBatch(db);
  inv.docs.filter((d) => d.get('professionalId') === id).forEach((d) => batch.update(d.ref, { status: 'revoked', revokedAt: serverTimestamp() }));
  batch.delete(doc(db, 'professionals', id));
  await batch.commit();
};

// ---------- acesso do profissional (convite) ----------
export const PLAN_LIMITS = { basic: 5, plus: 10 };
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
// sorteio que nao da para prever (32 letras: cada byte cai certinho em uma)
const genCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => ALPHABET[n % ALPHABET.length]).join('');

export interface Invite { code: string; professionalId: string; status: string }

export const watchInvites = (businessId: string, cb: (l: Invite[]) => void) =>
  onSnapshot(query(collection(db, 'professionalInvites'), where('businessId', '==', businessId), where('status', '==', 'pending')),
    (s) => cb(s.docs.map((d) => d.data() as Invite)), () => cb([]));

export const planLimit = (b: Business & { subscription?: { plan?: string } }) =>
  (b.subscription?.plan === 'plus' ? PLAN_LIMITS.plus : PLAN_LIMITS.basic);

/** Vagas do plano em uso: quem tem acesso + convites pendentes de quem ainda esta na equipe. */
export const usedSlots = (pros: Pro[], invites: Invite[]) =>
  pros.filter((p) => p.appAccess).length + invites.filter((i) => pros.some((p) => p.id === i.professionalId && !p.appAccess)).length;

const checkPlan = (business: Business, used: number) => {
  const limit = planLimit(business);
  if (used >= limit) {
    throw new Error(limit >= 10
      ? `Seu plano permite até ${limit} profissionais com acesso.`
      : `Seu plano permite até ${limit} profissionais com acesso. Para convidar mais, é preciso o plano Plus (até 10).`);
  }
};

export const createInvite = async (p: { business: Business; pro: Pro; ownerId: string; usedSlots: number }) => {
  checkPlan(p.business, p.usedSlots);
  let code = genCode();
  for (let i = 0; i < 5; i++) {
    const ex = await getDoc(doc(db, 'professionalInvites', code)).catch(() => null);
    if (!ex || !ex.exists()) break;
    code = genCode();
  }
  await setDoc(doc(db, 'professionalInvites', code), {
    code, businessId: p.business.id, businessName: p.business.name, professionalId: p.pro.id, professionalName: p.pro.name,
    createdBy: p.ownerId, status: 'pending', createdAt: serverTimestamp(),
  });
  return code;
};

export const revokeInvite = (code: string) =>
  updateDoc(doc(db, 'professionalInvites', code), { status: 'revoked', revokedAt: serverTimestamp() });

export const removeAccess = (proId: string) => updatePro(proId, { appAccess: false });

/** Devolve o acesso para a mesma conta, sem precisar de convite novo. */
export const restoreAccess = async (business: Business, pro: Pro, used: number) => {
  checkPlan(business, used);
  await updatePro(pro.id, { appAccess: true });
};

export const inviteMessage = (proName: string, businessName: string, code: string) =>
  `Olá, ${proName}! Você foi convidado(a) para ver sua agenda do ${businessName} no AgendMy.\n\n` +
  'Abra https://agendmy.com.br no celular ou no computador.\n' +
  `Escolha PROFISSIONAL, toque em "Cadastrar agora!" e use o código de convite: ${code}\n\n` +
  `Ou abra este link, com o código já preenchido: https://agendmy.com.br/cadastro?tipo=profissional&codigo=${code}`;

// ---------- horarios do profissional ----------
export type WeekSchedule = Record<string, ProfDay | null>;
export const saveSchedule = (proId: string, schedule: WeekSchedule, blockedDates: string[]) =>
  updatePro(proId, { schedule, blockedDates });

