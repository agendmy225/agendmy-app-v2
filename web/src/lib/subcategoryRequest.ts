// Especialidade que o dono nao achou na lista: ele escreve, e o Admin cria, encaixa ou recusa.
import { arrayUnion, collection, deleteField, onSnapshot, orderBy, query, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { openSupportChat, sendMsg } from './chat';
import { normalizeText } from './cityLocation';
import { mapBusiness } from './data';
import { saveBusiness } from './owner';
import type { Business, Subcategory } from './types';

export interface SubRequest { key: string; text: string; category: string; businesses: Business[] }

/** Pedidos em tempo real. Mesma especialidade na mesma categoria entra no mesmo pedido. */
export const watchSubRequests = (cb: (l: SubRequest[]) => void) =>
  onSnapshot(query(collection(db, 'businesses'), orderBy('subcategoryRequest.text')), (s) => {
    const m = new Map<string, SubRequest>();
    s.docs.map((d) => mapBusiness(d.id, d.data())).forEach((b) => {
      const { text, category } = b.subcategoryRequest || {};
      if (!text || !category) return;
      const key = `${category}/${normalizeText(text)}`;
      const r = m.get(key) || { key, text, category, businesses: [] };
      r.businesses.push(b);
      m.set(key, r);
    });
    cb([...m.values()].sort((a, b) => b.businesses.length - a.businesses.length || a.text.localeCompare(b.text)));
  }, () => cb([]));

/** Responde a todos do pedido (sem subcategoria: recusado). Devolve quantos donos nao receberam a mensagem. */
export const answerSubRequest = async (r: SubRequest, sub: Subcategory | null, adminUid: string) => {
  let notWarned = 0;
  for (const b of r.businesses) {
    await saveBusiness(b.id, { ...(sub ? { subcategories: arrayUnion(sub.id) } : {}), subcategoryRequest: deleteField() });
    if (!b.ownerId || b.ownerId === adminUid) continue;
    const text = sub
      ? `Olá! Sobre a especialidade "${r.text}" que você pediu: ${b.name} agora aparece em "${sub.name}". Você não precisa fazer nada.`
      : `Olá! Não vamos criar a especialidade "${r.text}" que você pediu. Você pode marcar outras da lista em Configurações do Negócio, Dados e endereço. Se tiver dúvida, responda por aqui.`;
    try {
      const chat = await openSupportChat({ target: b.ownerId, businessId: b.id, businessName: b.name });
      await sendMsg(chat, adminUid, text);
    } catch {
      notWarned++;
    }
  }
  return notWarned;
};

/** Campo do pedido para salvar junto com os dados do estabelecimento. */
export const subRequestFields = (business: Business, category: string, text: string) => {
  const old = business.subcategoryRequest;
  if (!text) return old ? { subcategoryRequest: deleteField() } : {};
  return text === old?.text && category === old?.category ? {} : { subcategoryRequest: { text, category, at: serverTimestamp() } };
};
