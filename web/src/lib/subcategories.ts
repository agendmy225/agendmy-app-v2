// Subcategorias (especialidades) de cada categoria. Um nivel so: ficam dentro do documento da categoria.
import type { Business, Category, Subcategory } from './types';
import { normalizeText } from './cityLocation';

/** Quantas especialidades um estabelecimento pode marcar. */
export const MAX_PER_BUSINESS = 5;
/** Quantas subcategorias ativas cabem em uma categoria, para a fileira de botoes nao ficar comprida. */
export const MAX_PER_CATEGORY = 8;

const list = (...l: [string, string][]): Subcategory[] => l.map(([id, name]) => ({ id, name, active: true }));

/** Lista inicial: vale ate o Admin mexer nas subcategorias daquela categoria. */
const STARTERS: [RegExp, Subcategory[]][] = [
  [/^sal(ao|oes)\b/, list(['cabelo', 'Cabelo'], ['sobrancelhas', 'Sobrancelhas'], ['cilios', 'Cílios'], ['maquiagem', 'Maquiagem'], ['penteados', 'Penteados'])],
  [/^barbear/, list(['corte', 'Corte'], ['barba', 'Barba'], ['infantil', 'Infantil'])],
  [/^manicure/, list(['tradicional', 'Tradicional'], ['alongamento-de-unhas', 'Alongamento de unhas'], ['nail-art', 'Nail art'])],
  [/^estetica/, list(['limpeza-de-pele', 'Limpeza de pele'], ['depilacao', 'Depilação'], ['massagem', 'Massagem'], ['corporal', 'Corporal'])],
  [/^pet\b/, list(['banho-e-tosa', 'Banho e tosa'], ['veterinario', 'Veterinário'], ['hotel-e-creche', 'Hotel e creche'], ['adestramento', 'Adestramento'])],
];

/** Subcategorias guardadas na categoria ou, se o Admin ainda nao mexeu nelas, a lista inicial. */
export const readSubs = (name: string, saved: unknown): Subcategory[] => {
  if (!Array.isArray(saved)) return STARTERS.find(([re]) => re.test(normalizeText(name)))?.[1] || [];
  return saved.filter((s) => s && s.id && s.name).map((s) => ({ id: String(s.id), name: String(s.name), active: s.active !== false }));
};

export const activeSubs = (c?: Pick<Category, 'subs'>) => (c?.subs || []).filter((s) => s.active);

/** Cadastros antigos guardam o nome da categoria em vez do codigo. */
export const findCategory = (categories: Category[], value?: string) =>
  (value ? categories.find((c) => c.id === value) || categories.find((c) => normalizeText(c.name) === normalizeText(value)) : undefined);

export const findSubByName = (subs: Subcategory[], name: string) => subs.find((s) => normalizeText(s.name) === normalizeText(name));

/** Nomes das especialidades do estabelecimento que estao ativas; "first" vem na frente. */
export const specialties = (b: Pick<Business, 'category' | 'subcategories'>, categories: Category[], first?: string | null) => {
  const mine = b.subcategories;
  if (!Array.isArray(mine) || !mine.length) return [];
  return activeSubs(findCategory(categories, b.category)).filter((s) => mine.includes(s.id))
    .sort((x, y) => Number(y.id === first) - Number(x.id === first)).map((s) => s.name);
};
