// Leva e traz: transporte do pet oferecido por pet shops (o dono liga e define os valores).
import type { Business, TransportType } from './types';
import { normalizeText } from './cityLocation';
import { money } from './format';

/** Cadastros antigos guardam o nome da categoria ("Pet Shops") em vez do codigo ("pet-shops"). */
export const isPetShop = (b: Pick<Business, 'category'>) =>
  ['pet-shops', 'pet', 'pet shops', 'pet shop', 'petshop'].includes(normalizeText(b.category || ''));

export const TRANSPORT_LABEL: Record<TransportType, string> = {
  both: 'Buscar e entregar', pickup: 'Só buscar', dropoff: 'Só entregar',
};

export interface TransportOffer { roundTrip: number; oneWay: number; area: string }

/** O que o cliente pode escolher; null se nao for pet shop ou se o dono nao ligou. */
export const transportOffer = (b: Business): TransportOffer | null => {
  const t = b.petTransport;
  if (!isPetShop(b) || t?.enabled !== true) return null;
  return { roundTrip: Number(t.roundTrip) || 0, oneWay: Number(t.oneWay) || 0, area: (t.area || '').trim() };
};

export const transportFee = (o: TransportOffer, type: TransportType) => (type === 'both' ? o.roundTrip : o.oneWay);

export const feeText = (v: number) => (v > 0 ? `+ ${money(v)}` : 'Grátis');

export const offerText = (o: TransportOffer) => {
  const min = Math.min(o.roundTrip, o.oneWay);
  const price = min > 0 ? `, a partir de ${money(min)}` : Math.max(o.roundTrip, o.oneWay) > 0 ? '' : ', grátis';
  return `Buscamos e entregamos seu pet${price}.`;
};

export const addressUrl = (address: string) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
