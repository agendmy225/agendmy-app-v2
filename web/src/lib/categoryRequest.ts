// Area que ainda nao tem categoria: o dono escreve o que faz e fica em "Outros" ate o Admin resolver.
import { collection, deleteField, onSnapshot, query, serverTimestamp, where } from 'firebase/firestore';
import { db } from '../firebase';
import { normalizeText } from './cityLocation';
import { openSupportChat, sendMsg } from './chat';
import { mapBusiness } from './data';
import { saveBusiness } from './owner';
import type { Business, Category } from './types';

export const OTHER_ID = 'outros';
export const OTHER_CATEGORY: Category = { id: OTHER_ID, name: 'Outros', icon: 'category', order: 9999, active: true };

/** O que o dono escreveu, enquanto o pedido espera resposta. */
export const requestedArea = (b: Pick<Business, 'category' | 'categoryRequest'>) =>
  (b.category === OTHER_ID && b.categoryRequest?.text ? b.categoryRequest.text : undefined);

/** "Outros" so aparece para os clientes quando ha alguem nela. */
export const withOther = (categories: Category[], businesses: Business[]) =>
  (categories.some((c) => c.id === OTHER_ID) || !businesses.some((b) => b.category === OTHER_ID) ? categories : [...categories, OTHER_CATEGORY]);

export interface AreaRequest { key: string; area: string; businesses: Business[] }

/** Pedidos em tempo real. Quem escreveu a mesma area entra no mesmo pedido; a mais pedida vem primeiro. */
export const watchAreaRequests = (cb: (l: AreaRequest[]) => void) =>
  onSnapshot(query(collection(db, 'businesses'), where('category', '==', OTHER_ID)), (s) => {
    const m = new Map<string, AreaRequest>();
    s.docs.map((d) => mapBusiness(d.id, d.data())).forEach((b) => {
      const area = requestedArea(b);
      if (!area) return;
      const key = normalizeText(area);
      const r = m.get(key) || { key, area, businesses: [] };
      r.businesses.push(b);
      m.set(key, r);
    });
    cb([...m.values()].sort((a, b) => b.businesses.length - a.businesses.length || a.area.localeCompare(b.area)));
  }, () => cb([]));

/**
 * Responde a todos do pedido: com categoria, eles mudam para ela; sem categoria, o pedido foi recusado
 * e o dono precisa escolher uma da lista. Cada dono recebe uma mensagem do suporte.
 * Devolve quantos donos nao receberam a mensagem.
 */
export const answerAreaRequest = async (r: AreaRequest, category: Pick<Category, 'id' | 'name'> | null, adminUid: string) => {
  let notWarned = 0;
  for (const b of r.businesses) {
    await saveBusiness(b.id, { category: category ? category.id : '', categoryRequest: deleteField() });
    if (!b.ownerId || b.ownerId === adminUid) continue;
    const text = category
      ? `Olá! Sobre a área "${r.area}" que você pediu: ${b.name} agora está na categoria "${category.name}". Você não precisa fazer nada.`
      : `Olá! Não vamos criar uma categoria para a área "${r.area}" que você pediu. Escolha uma da lista em Configurações do Negócio, Dados e endereço. Se tiver dúvida, responda por aqui.`;
    try {
      const chat = await openSupportChat({ target: b.ownerId, businessId: b.id, businessName: b.name });
      await sendMsg(chat, adminUid, text);
    } catch {
      notWarned++;
    }
  }
  return notWarned;
};

/** Campos do pedido para salvar junto com os dados do estabelecimento. */
export const requestFields = (business: Business, category: string, area: string) => {
  if (category !== OTHER_ID) return business.categoryRequest ? { categoryRequest: deleteField() } : {};
  return area === business.categoryRequest?.text ? {} : { categoryRequest: { text: area, at: serverTimestamp() } };
};
