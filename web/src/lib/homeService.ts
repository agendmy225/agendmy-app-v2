// Atendimento na casa do cliente (pet shop movel): o dono escolhe onde atende, a taxa e o tempo de deslocamento.
import { deleteField, doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import type { Business, HomeServiceConfig } from './types';
import { geocode } from './owner';
import { isPetShop } from './petTransport';

export interface HomeOffer { mode: 'home' | 'both'; fee: number; travelMin: number; area: string }

/** null se nao for pet shop ou se ele so atende no proprio endereco. */
export const homeOffer = (b: Business): HomeOffer | null => {
  const h = b.homeService;
  if (!isPetShop(b) || (h?.mode !== 'home' && h?.mode !== 'both')) return null;
  return { mode: h.mode, fee: Number(h.fee) || 0, travelMin: Number(h.travelMin) || 0, area: (h.area || '').trim() };
};

/** So atende na casa do cliente: a rua do dono nao aparece para ninguem. */
export const isHomeOnly = (b: Business) => homeOffer(b)?.mode === 'home';

/** O cadastro do estabelecimento e publico: estes campos saem dele quando o dono so atende em casa. */
export const PRIVATE_ADDRESS = ['zipCode', 'address', 'addressNumber', 'addressComplement', 'neighborhood'] as const;

/** Pin aproximado (centro da cidade), so para aparecer nas buscas por distancia. */
export const cityLocation = async (city?: string, state?: string) => {
  const loc = city ? await geocode(`${city} - ${state || ''}`).catch(() => null) : null;
  return loc ? { latitude: loc.latitude, longitude: loc.longitude } : null;
};

/** Salva onde o dono atende; guarda o endereco num lugar so dele, ou devolve ao cadastro. */
export const saveHomeService = async (b: Business, cfg: Required<HomeServiceConfig>) => {
  const raw = b as unknown as Record<string, unknown>;
  const biz = doc(db, 'businesses', b.id);
  const kept = doc(db, 'businesses', b.id, 'private', 'address');
  const data: Record<string, unknown> = { homeService: cfg, updatedAt: serverTimestamp() };
  const batch = writeBatch(db);
  const saved = await getDoc(kept);
  if (cfg.mode === 'home') {
    // endereco no cadastro publico e o mais novo; sem ele, vale o que ja estava guardado
    if (raw.address || !saved.exists()) {
      const copy: Record<string, unknown> = {};
      [...PRIVATE_ADDRESS, 'location'].forEach((k) => { if (raw[k]) copy[k] = raw[k]; });
      batch.set(kept, copy);
    }
    PRIVATE_ADDRESS.forEach((k) => { data[k] = deleteField(); });
    data['localização'] = deleteField();
    data.location = (await cityLocation(b.city, b.state)) || deleteField();
  } else if (saved.exists()) {
    Object.assign(data, saved.data());
    batch.delete(kept);
  }
  batch.update(biz, data);
  await batch.commit();
};
