// Mensalidade do estabelecimento: fala com a funcao assinaturaMensal (functions-pagamentos).
import { getFunctionsSP } from '../firebase';
import { cleanMessage } from './format';

export interface Billing {
  open: boolean;
  plan: { introPrice: number; introMonths: number; fullPrice: number };
  price: number;
  card: boolean;
  nextPaymentAt: number | null;
  pix: { code: string; image: string; amount: number; expiresAt: number } | null;
  payments: { id: string; method: 'card' | 'pix'; amount: number; status: string; paidAt: number }[];
}

const call = async <T,>(data: Record<string, unknown>): Promise<T> => {
  const { httpsCallable } = await import('firebase/functions');
  const res = await httpsCallable<Record<string, unknown>, T>(await getFunctionsSP(), 'assinaturaMensal')(data);
  return res.data;
};

export const getBilling = (businessId: string) => call<Billing>({ action: 'ver', businessId });
export const startCard = (businessId: string, email: string) => call<{ url: string }>({ action: 'cartao', businessId, email });
export const createPix = (businessId: string, document: string) => call<Billing>({ action: 'pix', businessId, document });
export const cancelCard = (businessId: string) => call<Billing>({ action: 'cancelar', businessId });
export const billingConfig = (aberta?: boolean) => call<{ open: boolean }>({ action: 'config', ...(aberta === undefined ? {} : { aberta }) });

export const billingError = (e: unknown) => {
  const { code = '', message = '' } = (e || {}) as { code?: string; message?: string };
  // as mensagens da funcao sao frases; os erros genericos vem como "internal" ou "not-found"
  if (code.startsWith('functions/') && message.trim().includes(' ')) return cleanMessage(message);
  return 'Não foi possível falar com o servidor de pagamentos. Tente de novo em instantes.';
};
