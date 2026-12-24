// Resumo das promocoes de um estabelecimento para os cards da tela inicial:
// o servico em promocao mais barato ("a partir de") e o desconto dele (selo "-30%").
import { useEffect, useState } from 'react';
import type { Business } from './types';
import { getServices } from './data';

export interface PromoInfo {
  /** desconto desse mesmo servico, em % */
  pct: number;
  /** menor preco em promocao e o preco cheio desse mesmo servico */
  price: number;
  old: number;
}

const cache = new Map<string, Promise<PromoInfo | null>>();

const load = (id: string): Promise<PromoInfo | null> => {
  if (!cache.has(id)) {
    cache.set(id, getServices(id).then((list) => {
      let best: PromoInfo | null = null;
      list.forEach((s) => {
        if (!s.isPromotionActive) return;
        const old = Number(s.price) || 0;
        const off = Number(s.discountPercentage) || 0;
        const price = Number(s.promotionalPrice) || (old ? Math.round(old * (100 - off)) / 100 : 0);
        if (!price && !off) return;
        // o desconto sai dos precos que aparecem no card, para a conta sempre bater
        const pct = price && old ? Math.max(0, Math.round((1 - price / old) * 100)) : off;
        if (!best || (price && (!best.price || price < best.price))) best = { pct, price, old };
      });
      return best;
    }).catch(() => null));
  }
  return cache.get(id)!;
};

/** So busca os servicos de quem tem o selo de promocao ligado. */
export const usePromoInfo = (b: Business): PromoInfo | null => {
  const [info, setInfo] = useState<PromoInfo | null>(null);
  useEffect(() => {
    let alive = true;
    if (!b.hasActivePromotions) { setInfo(null); return; }
    load(b.id).then((i) => alive && setInfo(i));
    return () => { alive = false; };
  }, [b.id, b.hasActivePromotions]);
  return info;
};
