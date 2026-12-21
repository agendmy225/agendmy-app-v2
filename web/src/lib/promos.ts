// Resumo das promocoes de um estabelecimento para os cards da tela inicial:
// maior desconto (selo "-30%") e o menor preco em promocao ("a partir de").
import { useEffect, useState } from 'react';
import type { Business } from './types';
import { getServices } from './data';

export interface PromoInfo {
  /** maior desconto entre os servicos em promocao, em % */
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
        const pct = Number(s.discountPercentage) || (old && Number(s.promotionalPrice) ? Math.round((1 - Number(s.promotionalPrice) / old) * 100) : 0);
        const price = Number(s.promotionalPrice) || (old ? Math.round(old * (100 - pct)) / 100 : 0);
        if (!price && !pct) return;
        if (!best) best = { pct, price, old };
        else {
          if (pct > best.pct) best.pct = pct;
          if (price && (!best.price || price < best.price)) { best.price = price; best.old = old; }
        }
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
