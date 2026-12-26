// Destaques da tela inicial (secao "AgendMy recomenda").
import { serverTimestamp } from 'firebase/firestore';
import { updateBiz } from './admin';
import type { Business } from './types';

/** auto: aparece quando tem o selo (nota, avaliacoes e agendamentos minimos; promocao nao conta); on: colocado pelo admin; off: tirado pelo admin. */
export type FeaturedMode = 'auto' | 'on' | 'off';

export const featuredModeOf = (b: { featuredMode?: unknown }): FeaturedMode => (b.featuredMode === 'on' || b.featuredMode === 'off' ? b.featuredMode : 'auto');

export const isFeatured = (b: Pick<Business, 'featuredMode' | 'recommended'>) => {
  const mode = featuredModeOf(b);
  return mode === 'on' || (mode === 'auto' && b.recommended === true);
};

export const setFeaturedMode = (businessId: string, mode: FeaturedMode) => updateBiz(businessId, { featuredMode: mode, updatedAt: serverTimestamp() });
