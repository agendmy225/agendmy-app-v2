// Porcentagem (comissao) dos profissionais.
// Fica em businesses/{id}/private/commissions, que so o dono e o admin leem: o cadastro do
// profissional e publico, e a porcentagem de cada um nao pode aparecer para os clientes.
// Cada taxa vale a partir de um dia, para uma mudanca nao refazer a conta do que ja foi atendido.
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { toDateKey } from './schedule';

/** from: primeiro dia em que vale ('' = desde sempre); setOn: dia em que foi digitada; rate null = usa a padrao */
interface RateEntry { from: string; rate: number | null; setOn?: string }
export interface Commissions { defaults: RateEntry[]; pros: Record<string, RateEntry[]> }

/** Guardada como fracao (0,5 = 50%); cadastros antigos podem ter 50 */
export const normalizeRate = (v: unknown) => {
  const n = Number(v);
  return !isFinite(n) || n <= 0 ? 0 : n > 1 ? n / 100 : n;
};
/** 0.335 vira "33,5" */
export const pctText = (rate: number) => String(Math.round(rate * 10000) / 100).replace('.', ',');
/** "33,5" vira 0.335; vazio: null; invalido ou acima de 100: undefined */
export const parsePct = (text: string): number | null | undefined => {
  const t = text.replace(/%|\s/g, '').replace(',', '.');
  if (!t) return null;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t) || Number(t) > 100) return undefined;
  return Math.round(Number(t) * 100) / 10000;
};

const ref = (businessId: string) => doc(db, 'businesses', businessId, 'private', 'commissions');

/** current: taxa padrao do cadastro, usada enquanto nao ha historico */
export const loadCommissions = async (businessId: string, current: unknown): Promise<Commissions> => {
  const d = (await getDoc(ref(businessId))).data();
  return {
    defaults: d?.defaults?.length ? d.defaults : [{ from: '', rate: normalizeRate(current) }],
    pros: d?.pros || {},
  };
};

const at = (list: RateEntry[] | undefined, date: string) => (list || []).filter((e) => e.from <= date).pop()?.rate ?? null;
/** Taxa que valia para o profissional no dia do atendimento. */
export const rateOn = (c: Commissions, proId: string, date: string) => at(c.pros[proId], date) ?? at(c.defaults, date) ?? 0;
/** Taxa propria do profissional hoje; null = usa a padrao. */
export const ownRate = (c: Commissions, proId: string) => (c.pros[proId] || []).slice(-1)[0]?.rate ?? null;

const change = (list: RateEntry[], rate: number | null): RateEntry[] => {
  const today = toDateKey(new Date());
  const last = list[list.length - 1];
  // corrigiu no mesmo dia: troca o que acabou de digitar
  if (last?.setOn === today) return [...list.slice(0, -1), { ...last, rate }];
  return [...list, { from: today, rate, setOn: today }];
};

export const saveDefaultRate = async (businessId: string, current: unknown, rate: number) => {
  const c = await loadCommissions(businessId, current);
  // primeira vez que define: vale tambem para os atendimentos anteriores
  const first = c.defaults.every((e) => !e.rate);
  const defaults = first ? [{ from: '', rate, setOn: toDateKey(new Date()) }] : change(c.defaults, rate);
  await setDoc(ref(businessId), { defaults }, { merge: true });
};

export const saveProRate = async (businessId: string, current: unknown, proId: string, rate: number | null) => {
  const c = await loadCommissions(businessId, current);
  await setDoc(ref(businessId), { defaults: c.defaults, pros: { [proId]: change(c.pros[proId] || [], rate) } }, { merge: true });
};
