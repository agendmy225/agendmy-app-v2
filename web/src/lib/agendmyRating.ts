// Nota AgendMy: dada pelo admin a cada estabelecimento, sempre separada da nota dos clientes.
import { deleteField, serverTimestamp } from 'firebase/firestore';
import { updateBiz } from './admin';
import type { AgendmyRating, Business } from './types';

export type Criterion = 'service' | 'place' | 'punctuality';
export const CRITERIA: [Criterion, string][] = [['service', 'Atendimento'], ['place', 'Ambiente'], ['punctuality', 'Pontualidade']];
export type Marks = Record<Criterion, number>;

/** Media dos tres criterios, com uma casa decimal. */
export const scoreOf = (m: Marks) => Math.round((CRITERIA.reduce((s, [k]) => s + m[k], 0) / CRITERIA.length) * 10) / 10;

export const isComplete = (m: Marks) => CRITERIA.every(([k]) => m[k] >= 1 && m[k] <= 5);

export const agendmyRatingOf = (b: Pick<Business, 'agendmyRating'>): AgendmyRating | null =>
  (b.agendmyRating && Number(b.agendmyRating.score) > 0 ? b.agendmyRating : null);

export const saveAgendmyRating = (businessId: string, m: Marks) =>
  updateBiz(businessId, { agendmyRating: { service: m.service, place: m.place, punctuality: m.punctuality, score: scoreOf(m), at: serverTimestamp() }, updatedAt: serverTimestamp() });

export const removeAgendmyRating = (businessId: string) => updateBiz(businessId, { agendmyRating: deleteField(), updatedAt: serverTimestamp() });
