// Resumo das promocoes de um estabelecimento para os cards da tela inicial:
// o servico em promocao mais barato ("a partir de") e o desconto dele (selo "-30%").
import { useEffect, useState } from 'react';
import type { Business, Service } from './types';
import { watchServices } from './data';

export interface PromoInfo {
  /** desconto desse mesmo servico, em % */
  pct: number;
  /** menor preco em promocao e o preco cheio desse mesmo servico */
  price: number;
  old: number;
}

const bestPromo = (list: Service[]): PromoInfo | null => {
  let best: PromoInfo | null = null;
  for (const s of list) {
    if (!s.isPromotionActive) continue;
    const old = Number(s.price) || 0;
    const off = Number(s.discountPercentage) || 0;
    const price = Number(s.promotionalPrice) || (old ? Math.round(old * (100 - off)) / 100 : 0);
    if (!price && !off) continue;
    // o desconto sai dos precos que aparecem no card, para a conta sempre bater
    const pct = price && old ? Math.max(0, Math.round((1 - price / old) * 100)) : off;
    if (!best || (price && (!best.price || price < best.price))) best = { pct, price, old };
  }
  return best;
};

/** ultimo valor visto: o card nao pisca ao voltar para a tela */
const last = new Map<string, PromoInfo | null>();

/** So acompanha os servicos de quem tem o selo de promocao ligado (em tempo real). */
export const usePromoInfo = (b: Business): PromoInfo | null => {
  const [info, setInfo] = useState<PromoInfo | null>(() => (b.hasActivePromotions ? last.get(b.id) || null : null));
  useEffect(() => {
    if (!b.hasActivePromotions) {
      setInfo(null);
      return undefined;
    }
    setInfo(last.get(b.id) || null);
    return watchServices(b.id, (list) => {
      const i = bestPromo(list);
      last.set(b.id, i);
      setInfo(i);
    });
  }, [b.id, b.hasActivePromotions]);
  return info;
};
