import type { Business, Professional, Service } from './types';
import { formatDuration, parseDateKey, parseDurationMin } from './schedule';

export const money = (v: number | undefined | null) =>
  (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const ratingText = (r?: number) => (Number(r) || 0).toFixed(1).replace('.', ',');

const WEEK = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const MONTHS_FULL = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** "qui, 18 dez" */
export const shortDate = (key: string) => {
  const d = parseDateKey(key);
  return `${WEEK[d.getDay()].slice(0, 3)}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
/** "quinta-feira, 18 de dezembro" */
export const longDate = (key: string) => {
  const d = parseDateKey(key);
  const w = WEEK[d.getDay()];
  const wd = d.getDay() === 0 || d.getDay() === 6 ? w : `${w}-feira`;
  return `${wd}, ${d.getDate()} de ${MONTHS_FULL[d.getMonth()]}`;
};

export const fullAddress = (b: Business): string => {
  const street = [b.address, b.addressNumber].filter(Boolean).join(', ');
  const parts = [street, b.addressComplement, b.neighborhood, [b.city, b.state].filter(Boolean).join(' - ')]
    .map((p) => (p || '').trim())
    .filter(Boolean);
  if (parts.length) return parts.join(', ');
  return b.location?.address || '';
};

export const directionsUrl = (b: Business): string | null => {
  const lat = b.location?.latitude;
  const lng = b.location?.longitude;
  if (lat && lng) return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  const a = fullAddress(b);
  return a ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(a)}` : null;
};

/** "@perfil", "perfil" ou o link do Instagram viram "@perfil". Vazio: null. Invalido: undefined. */
export const cleanInstagram = (text: string): string | null | undefined => {
  const h = text.trim().replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, '').replace(/[/?#].*$/, '').replace(/^@/, '').trim();
  if (!text.trim()) return null;
  return /^[A-Za-z0-9._]{1,30}$/.test(h) ? `@${h}` : undefined;
};

export const instagramUrl = (handle?: string) => {
  if (!handle) return null;
  const h = handle.trim();
  if (/^https?:\/\//i.test(h)) return h;
  return `https://instagram.com/${h.replace(/^@/, '').replace(/^instagram\.com\//i, '')}`;
};

export const whatsappUrl = (phone?: string) => {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 10) return null;
  return `https://wa.me/${digits.startsWith('55') ? digits : '55' + digits}`;
};

export const promoActive = (s: Service) => !!(s.isPromotionActive && Number(s.promotionalPrice) > 0);
export const finalPrice = (s: Service) => (promoActive(s) ? Number(s.promotionalPrice) : Number(s.price) || 0);
/** Do mais barato para o mais caro (preco com promocao); sem preco vai para o fim. */
export const byPrice = (a: Service, b: Service) =>
  (finalPrice(a) || Infinity) === (finalPrice(b) || Infinity) ? a.name.localeCompare(b.name) : (finalPrice(a) || Infinity) - (finalPrice(b) || Infinity);
/** Desconto da promoção em %, ou 0 quando não há desconto de verdade. */
export const promoPct = (s: Service): number => {
  const old = Number(s.price) || 0;
  if (!promoActive(s) || finalPrice(s) >= old) return 0;
  return Math.round(Number(s.discountPercentage)) || Math.round((1 - finalPrice(s) / old) * 100);
};
export const sessionsOf = (s: Service) => Math.max(1, Math.floor(Number(s.numSessions) || 1));

/** Profissionais que fazem o servico (mesma regra do app). */
export const professionalsForService = (all: Professional[], s: Service): Professional[] => {
  if (Array.isArray(s.professionalIds) && s.professionalIds.length > 0) {
    return all.filter((p) => s.professionalIds!.includes(p.id));
  }
  return all.filter((p) => !Array.isArray(p.services) || p.services.length === 0 || p.services.includes(s.id));
};

export const toMillis = (v: unknown): number => {
  if (!v) return 0;
  const anyV = v as { toMillis?: () => number; seconds?: number };
  if (typeof anyV.toMillis === 'function') return anyV.toMillis();
  if (typeof anyV.seconds === 'number') return anyV.seconds * 1000;
  if (v instanceof Date) return v.getTime();
  const n = Date.parse(String(v));
  return isNaN(n) ? 0 : n;
};

/** A biblioteca do Firebase junta o codigo no fim da frase: "Escolha outro horário. [409]". */
export const cleanMessage = (m?: string) => String(m || '').replace(/\s*\[\d{3}\]\s*$/, '');

/** Senha nova: no minimo 8 caracteres e fora das mais usadas. Quem ja tem conta continua entrando com a sua. */
export const PASSWORD_ERROR = 'Use uma senha com pelo menos 8 caracteres, misturando letras e números.';
export const validPassword = (p: string) => p.length >= 8 && /[a-z]/i.test(p) && /\d/.test(p);

/** Nome que se passa pela equipe do AgendMy (a mesma regra esta no firestore.rules). */
export const fakeTeamName = (n: string) => /(agend ?my|^ *suporte)/i.test(n);
export const TEAM_NAME_ERROR = 'Esse nome é reservado para a equipe do AgendMy. Escolha outro.';

export const friendlyError = (e: unknown): string => {
  const err = e as { code?: string; message?: string };
  const code = String(err?.code || '');
  const map: Record<string, string> = {
    'auth/invalid-email': 'E-mail inválido.',
    'auth/user-not-found': 'E-mail ou senha incorretos.',
    'auth/wrong-password': 'E-mail ou senha incorretos.',
    'auth/invalid-credential': 'E-mail ou senha incorretos.',
    'auth/email-already-in-use': 'Já existe uma conta com esse e-mail. Faça login.',
    'auth/weak-password': PASSWORD_ERROR,
    'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos e tente de novo.',
    'auth/network-request-failed': 'Sem conexão com a internet.',
    'permission-denied': 'Você não tem permissão para isso.',
    unavailable: 'Sem conexão com o servidor. Tente de novo.',
  };
  if (map[code]) return map[code];
  return cleanMessage(err?.message) || 'Algo deu errado. Tente de novo.';
};

/** Duracao para exibir; texto que nao da para converter reserva 1 hora na agenda, entao mostra 1h. */
export const formatDurationSafe = (d: unknown) => formatDuration(d) || '1h';

/** "45", "45 min", "1h", "1h30", "1:30"; de 5 minutos a 12 horas. */
export const validDuration = (text: string) => {
  const t = text.trim().toLowerCase();
  const min = parseDurationMin(t, 0);
  return /^(\d{1,3}\s*(m|min|minutos?)?|\d{1,2}:\d{2}|\d{1,2}([.,]\d)?\s*h(ora)?s?(\s*\d{1,2}\s*(m|min|minutos?)?)?)$/.test(t) && min >= 5 && min <= 720;
};
/** Telefone brasileiro com DDD: 10 ou 11 numeros, com ou sem o 55. */
export const validPhone = (text: string) => /^[\d\s()+.-]+$/.test(text.trim()) && /^(55)?[1-9]\d{9,10}$/.test(text.replace(/\D/g, ''));
export const validEmail = (text: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text.trim());
export const PHONE_ERROR = 'Confira o telefone: digite o DDD e o número, como (14) 99999-9999.';
export const EMAIL_ERROR = 'Confira o e-mail: ele precisa ter @, como nome@exemplo.com.';

/** "1 avaliação", "3 avaliações" */
export const reviewsText = (n?: number) => `${Number(n) || 0} ${Number(n) === 1 ? 'avaliação' : 'avaliações'}`;

/** Valor para o campo de texto: 25 vira "25,00" */
export const inputMoney = (v?: number) => (Number(v) || 0).toFixed(2).replace('.', ',');
/** "25", "25,00", "25.00", "R$ 1.025,00"; vazio, invalido ou acima do maximo: null */
export const parseMoney = (text: string, max = 1000) => {
  const t = text.replace(/R\$|\s/g, '');
  if (!/^(\d+|\d{1,3}(\.\d{3})+)([.,]\d{1,2})?$/.test(t)) return null;
  const v = Number(t.includes(',') || /\.\d{3}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t);
  return v <= max ? v : null;
};
/** Divide o preco do pacote pelas sessoes sem perder centavos: 100 em 3 vira 33,34 + 33,33 + 33,33 */
export const splitPrice = (total: number, n: number): number[] => {
  const cents = Math.round(total * 100);
  const base = Math.floor(cents / n);
  return Array.from({ length: n }, (_, i) => (base + (i < cents - base * n ? 1 : 0)) / 100);
};

/** 1 dia, 2 dias. */
export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
