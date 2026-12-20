// Convite para instalar o AgendMy na tela inicial (Android: botao; iPhone: instrucoes).
import { useEffect, useState } from 'react';
import { IconIosShare } from './icons';
import { MI } from './ui';

interface BIPEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

let deferred: BIPEvent | null = null;
const subs = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BIPEvent;
    subs.forEach((f) => f());
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    subs.forEach((f) => f());
  });
}

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const useInstall = () => {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((n) => n + 1);
    subs.add(f);
    return () => {
      subs.delete(f);
    };
  }, []);
  return {
    canPrompt: !!deferred,
    installed: isStandalone(),
    ios: isIOS(),
    prompt: async () => {
      if (!deferred) return;
      await deferred.prompt();
      await deferred.userChoice.catch(() => null);
      deferred = null;
      subs.forEach((f) => f());
    },
  };
};

const KEY = 'agendmy.installDismissed';

export const InstallBanner = () => {
  const { canPrompt, installed, ios, prompt } = useInstall();
  const [hidden, setHidden] = useState(() => {
    try {
      return Date.now() - Number(localStorage.getItem(KEY) || 0) < 7 * 24 * 3600 * 1000;
    } catch {
      return false;
    }
  });
  if (installed || hidden || (!canPrompt && !ios)) return null;
  const dismiss = () => {
    setHidden(true);
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {
      /* ok */
    }
  };
  return (
    <div className="install">
      <img src="/icons/icon-192.png" alt="" />
      <div className="grow">
        <strong>Instale o AgendMy</strong>
        {ios ? (
          <>Toque em <IconIosShare className="ios-share" /> Compartilhar e depois em “Adicionar à Tela de Início”.</>
        ) : (
          <>Abra direto da tela do celular, como um app.</>
        )}
      </div>
      {!ios ? <button className="btn small" onClick={prompt}>Instalar</button> : null}
      <button className="x" aria-label="Fechar" onClick={dismiss}><MI n="close" size={18} /></button>
    </div>
  );
};
