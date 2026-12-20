// Fotos: o app grava URL completa ou caminho do Storage. Aqui resolvemos os dois.
import { useEffect, useState } from 'react';
import { getDownloadURL, ref } from 'firebase/storage';
import { storage } from '../firebase';

const cache = new Map<string, Promise<string | null>>();
const LS = 'agendmy.cache.img';
let saved: Record<string, string> = {};
try {
  saved = JSON.parse(localStorage.getItem(LS) || '{}');
} catch {
  saved = {};
}
let timer: ReturnType<typeof setTimeout> | null = null;
const persist = () => {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    try {
      const keys = Object.keys(saved);
      if (keys.length > 400) keys.slice(0, keys.length - 400).forEach((k) => delete saved[k]);
      localStorage.setItem(LS, JSON.stringify(saved));
    } catch {
      /* sem espaco: segue */
    }
  }, 1500);
};
const known = (v: string) => saved[v] || null;

export const resolveImage = (value?: string | null): Promise<string | null> => {
  const v = String(value || '').trim();
  if (!v) return Promise.resolve(null);
  if (/^(https?:|data:|blob:)/i.test(v)) return Promise.resolve(v);
  if (saved[v]) return Promise.resolve(saved[v]);
  if (!cache.has(v)) {
    cache.set(v, getDownloadURL(ref(storage, v.replace(/^gs:\/\/[^/]+\//, '')))
      .then((u) => {
        saved[v] = u;
        persist();
        return u;
      })
      .catch(() => null));
  }
  return cache.get(v)!;
};

export const useImage = (value?: string | null): string | null => {
  const direct = value && /^(https?:|data:|blob:)/i.test(value) ? value : value ? known(value) : null;
  const [url, setUrl] = useState<string | null>(direct);
  useEffect(() => {
    let alive = true;
    if (direct) {
      setUrl(direct);
      return;
    }
    setUrl(null);
    resolveImage(value).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [value, direct]);
  return url;
};
