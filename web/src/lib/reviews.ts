// Avaliacoes: recalculo de notas (mesma conta do app, services/reviews.ts).
import { collection, doc, getDoc, getDocs, query, updateDoc, where } from 'firebase/firestore';
import { db } from '../firebase';

interface R { rating?: number; professionalId?: string; professionalRating?: number }

/** Recalcula nota do estabelecimento e do profissional (mesma conta do app). */
export const recalcRatings = async (businessId: string, professionalId?: string) => {
  const snap = await getDocs(query(collection(db, 'businesses', businessId, 'reviews'), where('status', '==', 'approved')));
  const all = snap.docs.map((d) => d.data() as R);
  const avg = all.length ? all.reduce((s, r) => s + (Number(r.rating) || 0), 0) / all.length : 0;
  await updateDoc(doc(db, 'businesses', businessId), { rating: avg, reviewCount: all.length });
  if (professionalId) {
    const mine = all.filter((r) => r.professionalId === professionalId && Number(r.professionalRating) > 0);
    const pavg = mine.length ? mine.reduce((s, r) => s + Number(r.professionalRating), 0) / mine.length : 0;
    const pref = doc(db, 'professionals', professionalId);
    if ((await getDoc(pref)).exists()) await updateDoc(pref, { rating: pavg, reviewsCount: mine.length }).catch(() => undefined);
  }
};

