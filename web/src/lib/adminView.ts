// Admin cuidando do negocio de um dono: guarda qual negocio esta aberto (so nesta aba do navegador).
import { useSyncExternalStore } from 'react';

export interface Managed { id: string; name: string }

const KEY = 'agendmy:adminManaging';
const listeners = new Set<() => void>();

const read = (): Managed | null => {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    return v && typeof v.id === 'string' ? { id: v.id, name: String(v.name || '') } : null;
  } catch {
    return null;
  }
};
let current = read();

const set = (v: Managed | null) => {
  current = v;
  try {
    if (v) sessionStorage.setItem(KEY, JSON.stringify(v));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* navegador sem armazenamento: vale ate recarregar */
  }
  listeners.forEach((l) => l());
};

export const startManaging = (b: Managed) => set(b);
export const stopManaging = () => set(null);
export const useManaged = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => current);
