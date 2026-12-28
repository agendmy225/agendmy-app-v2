// Contas de acesso (Painel Admin): fala com a funcao adminConta, que so aceita admin.
import { getFunctionsSP } from '../firebase';
import { cleanMessage } from './format';

export interface AccountInfo { email: string; disabled: boolean; lastLogin: string | null; createdAt: string | null }

const call = async <T,>(data: Record<string, unknown>): Promise<T> => {
  const { httpsCallable } = await import('firebase/functions');
  const res = await httpsCallable<Record<string, unknown>, T>(await getFunctionsSP(), 'adminConta')(data);
  return res.data;
};

export const getAccount = (uid: string) => call<AccountInfo>({ uid, action: 'ver' });
export const changeEmail = (uid: string, email: string) => call<{ email: string }>({ uid, action: 'email', email });
export const changePassword = (uid: string, password: string) => call<{ email: string }>({ uid, action: 'senha', password });

// sem letras e numeros que se confundem (0/O, 1/l/I)
const ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const randomPassword = (size = 10) =>
  Array.from(crypto.getRandomValues(new Uint32Array(size)), (n) => ALPHABET[n % ALPHABET.length]).join('');

export const accountError = (e: unknown) => {
  const { code = '', message = '' } = (e || {}) as { code?: string; message?: string };
  // as mensagens da funcao sao frases; os erros genericos vem como "internal" ou "not-found"
  if (code.startsWith('functions/') && message.trim().includes(' ')) return cleanMessage(message);
  return 'Não foi possível falar com o servidor de contas. Tente de novo em instantes.';
};
