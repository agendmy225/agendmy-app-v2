// Selo "AgendMy recomenda": regra automatica + escolha manual do admin.
// O resultado fica gravado no negocio (campo "recommended"), que a tela inicial le.
import { collection, collectionGroup, doc, getDocs, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { getAllBusinesses, type AdminBiz } from './admin';
import { subscriptionView } from './subscription';

export const SEAL_RULES = { minRating: 4.7, minAppointments: 51, minReviews: 10 };

/** auto: segue a regra; on: admin deu o selo; off: admin tirou o selo. */
export type SealMode = 'auto' | 'on' | 'off';

export interface SealRow {
  b: AdminBiz;
  rating: number;
  reviews: number;
  appointments: number;
  paidUp: boolean;
  payLabel: string;
  qualifies: boolean;
  mode: SealMode;
  /** resultado final: tem o selo? */
  sealed: boolean;
}

// agendamento que conta: tudo que nao foi recusado, cancelado ou falta
const COUNTS = (s: unknown) => !['cancelled', 'canceled', 'rejected', 'no_show', 'pending'].includes(String(s || ''));

export const modeOf = (raw: Record<string, unknown>): SealMode => (raw.recommendedMode === 'on' || raw.recommendedMode === 'off' ? raw.recommendedMode : 'auto');

export const loadSealRows = async (): Promise<SealRow[]> => {
  const [biz, appts, revs] = await Promise.all([
    getAllBusinesses(),
    getDocs(collection(db, 'appointments')).then((s) => s.docs.map((d) => d.data())),
    getDocs(collectionGroup(db, 'reviews')).then((s) => s.docs.map((d) => ({ path: d.ref.path, x: d.data() }))),
  ]);
  const nAppt = new Map<string, number>();
  appts.forEach((a) => { if (a.businessId && COUNTS(a.status)) nAppt.set(a.businessId, (nAppt.get(a.businessId) || 0) + 1); });
  const rv = new Map<string, { n: number; sum: number }>();
  revs.forEach(({ path, x }) => {
    if (x.status !== 'approved') return;
    const seg = path.split('/');
    const id = seg[0] === 'businesses' ? seg[1] : x.businessId;
    if (!id) return;
    const cur = rv.get(id) || { n: 0, sum: 0 };
    rv.set(id, { n: cur.n + 1, sum: cur.sum + (Number(x.rating) || 0) });
  });
  return biz.filter((b) => b.active).map((b) => {
    const r = rv.get(b.id);
    const reviews = r ? r.n : Number(b.raw.reviewCount) || 0;
    const rating = r && r.n ? r.sum / r.n : Number(b.rating) || 0;
    const appointments = nAppt.get(b.id) || 0;
    const v = subscriptionView(b.raw);
    // em dia: isento, assinatura ativa ou ainda no periodo de teste
    const paidUp = v.exempt || v.status === 'active' || (v.status === 'trial' && (!v.trialEndsAt || v.trialEndsAt.getTime() > Date.now()));
    const qualifies = rating >= SEAL_RULES.minRating && appointments >= SEAL_RULES.minAppointments && reviews >= SEAL_RULES.minReviews && paidUp;
    const mode = modeOf(b.raw);
    const sealed = mode === 'on' || (mode === 'auto' && qualifies);
    return { b, rating, reviews, appointments, paidUp, payLabel: v.label, qualifies, mode, sealed };
  }).sort((x, y) => Number(y.sealed) - Number(x.sealed) || Number(y.qualifies) - Number(x.qualifies) || y.rating - x.rating);
};

/** Grava o selo dos negocios em que o resultado mudou (chamado ao abrir a tela do Admin). */
export const syncSeals = async (rows: SealRow[]) => {
  // junto com o selo, acerta o numero de agendamentos mostrado nos cards
  const diff = rows.filter((r) => (r.b.raw.recommended === true) !== r.sealed || Number(r.b.raw.appointmentsCount || 0) !== r.appointments);
  for (let i = 0; i < diff.length; i += 400) {
    const batch = writeBatch(db);
    diff.slice(i, i + 400).forEach((r) => batch.update(doc(db, 'businesses', r.b.id), (r.b.raw.recommended === true) !== r.sealed
      ? { recommended: r.sealed, recommendedAt: serverTimestamp(), appointmentsCount: r.appointments }
      : { appointmentsCount: r.appointments }));
    await batch.commit();
  }
  return diff.length;
};

export const setSealMode = async (row: SealRow, mode: SealMode) => {
  const sealed = mode === 'on' || (mode === 'auto' && row.qualifies);
  const batch = writeBatch(db);
  batch.update(doc(db, 'businesses', row.b.id), { recommendedMode: mode, recommended: sealed, recommendedAt: serverTimestamp() });
  await batch.commit();
  return sealed;
};
