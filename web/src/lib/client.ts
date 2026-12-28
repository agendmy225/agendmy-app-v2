// Cliente: favoritos e avaliacoes (mesmas colecoes e regras do app).
import { useEffect, useState } from 'react';
import {
  addDoc, collection, deleteDoc, deleteField, doc, getDocs, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where,
} from 'firebase/firestore';
import { db } from '../firebase';
import type { Business } from './types';

export interface Favorite { id: string; businessId: string; businessName: string; businessImage?: string; businessRating: number; businessAddress?: string; createdAt?: { toMillis?: () => number } }

export const useFavorites = (uid?: string) => {
  const [list, setList] = useState<Favorite[] | null>(null);
  useEffect(() => {
    if (!uid) {
      setList([]);
      return undefined;
    }
    return onSnapshot(query(collection(db, 'favorites'), where('userId', '==', uid)), (s) => {
      setList(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Favorite)
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)));
    }, () => setList([]));
  }, [uid]);
  return list;
};

export const toggleFavorite = async (uid: string, b: Business, isFav: boolean) => {
  const ref = doc(db, 'favorites', `${uid}_${b.id}`);
  if (isFav) return deleteDoc(ref);
  return setDoc(ref, {
    userId: uid, businessId: b.id, businessName: b.name || '', businessImage: b.imageUrl || b.coverImage || b.logo || null,
    businessRating: Number(b.rating) || 0, createdAt: serverTimestamp(),
  });
};

/** Copias antigas guardavam a rua; quem hoje so atende em casa escondeu o endereco. */
export const dropSavedAddress = (id: string) => updateDoc(doc(db, 'favorites', id), { businessAddress: deleteField() }).catch(() => undefined);

export interface NewReview {
  businessId: string; userId: string; userName: string; rating: number; comment: string;
  serviceId?: string; appointmentId: string; professionalId?: string; professionalName?: string; professionalRating?: number;
}

/** 1 avaliacao por atendimento (as regras do banco conferem de novo). */
export const alreadyReviewed = async (businessId: string, uid: string, appointmentId: string) => {
  const ref = collection(db, 'businesses', businessId, 'reviews');
  const s = await getDocs(query(ref, where('userId', '==', uid), where('appointmentId', '==', appointmentId)));
  return s.docs.some((d) => d.get('status') !== 'rejected');
};

/** 1 comentario por cliente em cada estabelecimento; depois, so estrelas. Comentario rejeitado nao conta. */
export const alreadyCommented = async (businessId: string, uid: string) => {
  const s = await getDocs(query(collection(db, 'businesses', businessId, 'reviews'), where('userId', '==', uid)));
  return s.docs.some((d) => d.get('status') !== 'rejected' && !!String(d.get('comment') || '').trim());
};

export const addReview = async (r: NewReview) => {
  const data: Record<string, unknown> = { ...r, date: serverTimestamp(), status: 'pending' };
  Object.keys(data).forEach((k) => data[k] === undefined && delete data[k]);
  await addDoc(collection(db, 'businesses', r.businessId, 'reviews'), data);
  await updateDoc(doc(db, 'appointments', r.appointmentId), { reviewed: true }).catch(() => undefined);
};
