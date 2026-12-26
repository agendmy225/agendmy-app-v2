// Atualizacao automatica: o banco avisa o site quando algo muda, sem recarregar a pagina.
import { useEffect, useRef } from 'react';
import { disableNetwork, enableNetwork, onSnapshot, type Query, type QuerySnapshot } from 'firebase/firestore';
import { db } from '../firebase';

const CACHE_WAIT = 3000;

/**
 * Lista em tempo real. O que esta guardado no aparelho pode ser so um pedaco da lista
 * (ex.: um servico aberto antes), entao espera a resposta da internet; sem ela em 3s, mostra o guardado.
 */
export const watchList = (q: Query, cb: (s: QuerySnapshot) => void, onErr: (e: unknown) => void = () => undefined) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = onSnapshot(q, { includeMetadataChanges: true }, (s) => {
    clearTimeout(timer);
    if (s.metadata.fromCache) timer = setTimeout(() => cb(s), CACHE_WAIT);
    else cb(s);
  }, (e) => {
    clearTimeout(timer);
    onErr(e);
  });
  return () => {
    clearTimeout(timer);
    stop();
  };
};

/** Refaz uma conta ou lista (reload) sempre que os dados destas consultas mudam. */
export const useLiveReload = (queries: () => Query[], reload: () => void, key = '') => {
  const fn = useRef(reload);
  fn.current = reload;
  const make = useRef(queries);
  make.current = queries;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stops = make.current().map((q) => {
      let first = true;
      return onSnapshot(q, () => {
        // a primeira resposta e o que a tela ja carregou ao abrir
        if (first) {
          first = false;
          return;
        }
        clearTimeout(timer);
        timer = setTimeout(() => fn.current(), 500);
      }, () => undefined);
    });
    return () => {
      clearTimeout(timer);
      stops.forEach((s) => s());
    };
  }, [key]);
};

/** Chama fn a cada `ms` com o site na tela, e na hora em que a pessoa volta para ele. */
export const useRefreshWhileOpen = (fn: () => void, ms: number, on = true) => {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!on) return undefined;
    const run = () => {
      if (document.visibilityState === 'visible') ref.current();
    };
    const t = setInterval(run, ms);
    document.addEventListener('visibilitychange', run);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', run);
    };
  }, [ms, on]);
};

/**
 * No celular, a conexao pode morrer com o site em segundo plano e demorar a voltar.
 * Ao reabrir, reconecta na hora; o banco manda so o que mudou.
 */
export const reconnectOnReturn = () => {
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      return;
    }
    if (!hiddenAt || Date.now() - hiddenAt < 10000) return;
    hiddenAt = 0;
    disableNetwork(db).catch(() => undefined).then(() => enableNetwork(db)).catch(() => undefined);
  });
};
