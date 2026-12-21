// Banners de propaganda do carrossel da tela inicial (colecao "banners", cuidada pelo Admin).
import {
  addDoc, collection, deleteDoc, doc, onSnapshot, serverTimestamp, updateDoc, writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { prepareImage, uploadBlob } from './upload';

/** Proporcao largura/altura das artes (igual nas telas e no recorte do envio). */
export const BANNER_RATIO = 2;

export interface Banner {
  id: string;
  imageUrl: string;
  title: string;
  /** "/e/<id>" para abrir um estabelecimento, "https://..." para link externo, ou vazio. */
  link: string;
  order: number;
  active: boolean;
}

const map = (id: string, x: Record<string, unknown>): Banner => ({
  id,
  imageUrl: String(x.imageUrl || ''),
  title: String(x.title || ''),
  link: String(x.link || ''),
  order: Number(x.order) || 0,
  active: x.active !== false,
});

const sortBanners = (l: Banner[]) => l.sort((a, b) => a.order - b.order);

/** Todos os banners (Admin). */
export const watchBanners = (cb: (l: Banner[]) => void, onError?: () => void) =>
  onSnapshot(collection(db, 'banners'), (s) => cb(sortBanners(s.docs.map((d) => map(d.id, d.data())))), () => (onError ? onError() : cb([])));

/** Banners ativos com imagem (tela inicial). Se a leitura falhar, devolve lista vazia. */
export const watchActiveBanners = (cb: (l: Banner[]) => void) =>
  watchBanners((l) => cb(l.filter((b) => b.active && b.imageUrl)));

/** Envia a arte recortada em 2:1. Fica na pasta do admin, que ja pode gravar nela. */
export const uploadBannerImage = async (file: File, uid: string) => {
  const blob = await prepareImage(file, { maxW: 1200, maxH: 600, crop: BANNER_RATIO });
  const { url } = await uploadBlob(`users/${uid}/banners/banner_${Date.now()}.jpg`, blob, 'image/jpeg');
  return url;
};

export const saveBanner = async (all: Banner[], input: { id?: string; imageUrl: string; title: string; link: string }) => {
  const data = { imageUrl: input.imageUrl, title: input.title.trim(), link: input.link.trim(), updatedAt: serverTimestamp() };
  if (input.id) return updateDoc(doc(db, 'banners', input.id), data);
  const max = all.reduce((m, b) => Math.max(m, b.order), 0);
  return addDoc(collection(db, 'banners'), { ...data, order: max + 1, active: true, createdAt: serverTimestamp() });
};

export const setBannerActive = (id: string, active: boolean) => updateDoc(doc(db, 'banners', id), { active, updatedAt: serverTimestamp() });

export const deleteBanner = (id: string) => deleteDoc(doc(db, 'banners', id));

export const moveBanner = async (all: Banner[], id: string, dir: 'up' | 'down') => {
  const i = all.findIndex((b) => b.id === id);
  const j = dir === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= all.length) return;
  const l = [...all];
  [l[i], l[j]] = [l[j], l[i]];
  const batch = writeBatch(db);
  l.forEach((b, k) => batch.update(doc(db, 'banners', b.id), { order: k + 1 }));
  await batch.commit();
};
