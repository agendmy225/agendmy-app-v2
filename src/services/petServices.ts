// src/services/petServices.ts
// Opcoes so dos pet shops (mesmas regras do site):
// - leva e traz: o dono liga e define os valores
// - atendimento na casa do cliente (pet shop movel): onde atende, taxa e tempo de deslocamento
import { deleteField, doc, firebaseDb, getDoc, serverTimestamp, updateDoc, writeBatch } from '../config/firebase';
import { normalizeText } from './cityLocation';
import { getCoordinatesFromAddress } from './maps';

export type TransportType = 'both' | 'pickup' | 'dropoff';
export type HomeMode = 'shop' | 'home' | 'both';

export interface PetTransportConfig { enabled: boolean; roundTrip: number; oneWay: number; area?: string }
export interface HomeServiceConfig { mode: HomeMode; fee: number; travelMin: number; area?: string }
export interface TransportInfo { type: TransportType; fee: number; address?: string; reference?: string }
export interface HomeVisit { fee: number; address?: string; reference?: string }

/** O que o agendamento guarda sobre leva e traz ou atendimento em casa. */
export interface ApptExtra { transport?: TransportInfo; homeVisit?: HomeVisit; travelMin?: number }

type PetBusiness = { category?: string; petTransport?: PetTransportConfig; homeService?: HomeServiceConfig };

export const brl = (v: number): string => `R$ ${(Number(v) || 0).toFixed(2).replace('.', ',')}`;
export const feeText = (v: number): string => (v > 0 ? `+ ${brl(v)}` : 'Grátis');
export const inputMoney = (v?: number): string => (Number(v) || 0).toFixed(2).replace('.', ',');

/** "25", "25,00", "R$ 1.025,00"; vazio, invalido ou acima de 1.000: null */
export const parseMoney = (text: string): number | null => {
  const t = text.replace(/R\$|\s/g, '');
  if (!/^(\d+|\d{1,3}(\.\d{3})+)([.,]\d{1,2})?$/.test(t)) {
    return null;
  }
  const v = Number(t.includes(',') || /\.\d{3}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t);
  return v <= 1000 ? v : null;
};

/** Cadastros antigos guardam o nome da categoria ("Pet Shops") em vez do codigo ("pet-shops"). */
export const isPetShop = (b?: { category?: string } | null): boolean =>
  ['pet-shops', 'pet', 'pet shops', 'pet shop', 'petshop'].includes(normalizeText(b?.category || ''));

// ---------- leva e traz ----------
export const TRANSPORT_LABEL: Record<TransportType, string> = {
  both: 'Buscar e entregar', pickup: 'Só buscar', dropoff: 'Só entregar',
};

export interface TransportOffer { roundTrip: number; oneWay: number; area: string }

/** O que o cliente pode escolher; null se nao for pet shop ou se o dono nao ligou. */
export const transportOffer = (b?: PetBusiness | null): TransportOffer | null => {
  const t = b?.petTransport;
  // quem so atende na casa do cliente nao precisa buscar o pet
  if (!isPetShop(b) || t?.enabled !== true || b?.homeService?.mode === 'home') {
    return null;
  }
  return { roundTrip: Number(t.roundTrip) || 0, oneWay: Number(t.oneWay) || 0, area: (t.area || '').trim() };
};

export const transportFee = (o: TransportOffer, type: TransportType): number => (type === 'both' ? o.roundTrip : o.oneWay);

export const offerText = (o: TransportOffer): string => {
  const min = Math.min(o.roundTrip, o.oneWay);
  const price = min > 0 ? `, a partir de ${brl(min)}` : Math.max(o.roundTrip, o.oneWay) > 0 ? '' : ', grátis';
  return `Buscamos e entregamos seu pet${price}.`;
};

export const savePetTransport = (businessId: string, petTransport: PetTransportConfig) =>
  updateDoc(doc(firebaseDb, 'businesses', businessId), { petTransport, updatedAt: serverTimestamp() });

// ---------- atendimento na casa do cliente ----------
export interface HomeOffer { mode: 'home' | 'both'; fee: number; travelMin: number; area: string }

/** null se nao for pet shop ou se ele so atende no proprio endereco. */
export const homeOffer = (b?: PetBusiness | null): HomeOffer | null => {
  const h = b?.homeService;
  if (!isPetShop(b) || (h?.mode !== 'home' && h?.mode !== 'both')) {
    return null;
  }
  return { mode: h.mode, fee: Number(h.fee) || 0, travelMin: Number(h.travelMin) || 0, area: (h.area || '').trim() };
};

/** So atende na casa do cliente: a rua do dono nao aparece para ninguem. */
export const isHomeOnly = (b?: PetBusiness | null): boolean => homeOffer(b)?.mode === 'home';

/** O cadastro do estabelecimento e publico: estes campos saem dele quando o dono so atende em casa. */
export const PRIVATE_ADDRESS = ['zipCode', 'address', 'addressNumber', 'addressComplement', 'neighborhood'] as const;

/** Pin aproximado (centro da cidade), so para aparecer nas buscas por distancia. */
export const cityCenter = async (city?: string, state?: string): Promise<{ latitude: number; longitude: number } | null> => {
  const loc = city ? await getCoordinatesFromAddress(`${city} - ${state || ''}`).catch(() => null) : null;
  return loc ? { latitude: loc.latitude, longitude: loc.longitude } : null;
};

/** Salva onde o dono atende; guarda o endereco num lugar so dele, ou devolve ao cadastro. */
export const saveHomeService = async (businessId: string, cfg: HomeServiceConfig): Promise<void> => {
  const biz = doc(firebaseDb, 'businesses', businessId);
  const kept = doc(firebaseDb, 'businesses', businessId, 'private', 'address');
  const [bizSnap, saved] = await Promise.all([getDoc(biz), getDoc(kept)]);
  const raw: Record<string, any> = bizSnap.data() || {};
  const data: Record<string, any> = { homeService: cfg, updatedAt: serverTimestamp() };
  const batch = writeBatch(firebaseDb);
  if (cfg.mode === 'home') {
    // endereco no cadastro publico e o mais novo; sem ele, vale o que ja estava guardado
    if (raw.address || !saved.exists()) {
      const copy: Record<string, any> = {};
      [...PRIVATE_ADDRESS, 'location'].forEach((k) => {
        if (raw[k]) {
          copy[k] = raw[k];
        }
      });
      batch.set(kept, copy);
    }
    PRIVATE_ADDRESS.forEach((k) => { data[k] = deleteField(); });
    data['localização'] = deleteField();
    data.location = (await cityCenter(raw.city, raw.state)) || deleteField();
  } else if (saved.exists()) {
    Object.assign(data, saved.data());
    batch.delete(kept);
  }
  batch.update(biz, data);
  await batch.commit();
};

// ---------- agendamento ----------
/** Taxa de leva e traz ou de deslocamento, somada ao preco do servico. */
export const extraFee = (a: ApptExtra): number => (Number(a.transport?.fee) || 0) + (Number(a.homeVisit?.fee) || 0);
export const extraLabel = (a: ApptExtra): string => (a.homeVisit ? 'deslocamento' : 'leva e traz');

/** Campos de leva e traz/atendimento em casa a partir do documento do agendamento. */
export const readExtra = (a: Record<string, any>): ApptExtra => ({
  transport: a.transport || undefined,
  homeVisit: a.homeVisit || undefined,
  travelMin: Number(a.travelMin) || 0,
});

export const addressUrl = (address: string): string =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
