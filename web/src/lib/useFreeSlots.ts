// Horarios livres do dia, conferidos de novo enquanto a tela esta aberta.
import { useCallback, useEffect, useRef, useState } from 'react';
import { getFreeSlots } from './data';
import type { Business, Professional } from './types';
import { friendlyError } from './format';
import { useRefreshWhileOpen } from './live';

const EVERY = 30000;

/** Muda so quando a agenda do profissional ou o horario da loja muda. */
export const agendaVersion = (pro?: Professional | null, b?: Business | null) => JSON.stringify([pro?.schedule, pro?.blockedDates, b?.workingHours]);

/** p null: ainda falta escolher algo. `version`: agenda do profissional; quando muda, confere de novo. */
export const useFreeSlots = (p: Parameters<typeof getFreeSlots>[0] | null, version: string, paused = false) => {
  const [slots, setSlots] = useState<string[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const key = p ? JSON.stringify(p) : '';
  const asked = useRef(0);
  const load = useCallback((quiet: boolean) => {
    if (!key) return;
    const n = ++asked.current;
    getFreeSlots(JSON.parse(key)).then((s) => {
      if (n !== asked.current) return;
      setSlots(s);
      setErr(null);
    }).catch((e) => {
      // conferindo de novo: uma falha de internet nao apaga os horarios da tela
      if (n === asked.current && !quiet) setErr(friendlyError(e));
    });
  }, [key]);

  useEffect(() => {
    setSlots(null);
    setErr(null);
    load(false);
    return () => {
      asked.current += 1;
    };
  }, [load]);

  const seen = useRef({ key, version });
  useEffect(() => {
    const same = seen.current.key === key && seen.current.version !== version;
    seen.current = { key, version };
    if (same) load(true);
  }, [key, version, load]);

  useRefreshWhileOpen(() => load(true), EVERY, !!key && !paused);
  return { slots, err };
};
