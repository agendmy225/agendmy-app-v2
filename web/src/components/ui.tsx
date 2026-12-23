import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useImage } from '../lib/images';

/** Icone Material (mesmos nomes do app, com - ou _). */
export const MI = ({ n, size, color, className = '' }: { n: string; size?: number; color?: string; className?: string }) => (
  <span className={`mi ${className}`} aria-hidden="true" style={size || color ? { fontSize: size, color } : undefined}>{n.replace(/-/g, '_')}</span>
);

export const initials = (name?: string) => (String(name || '?').trim()[0] || '?').toUpperCase();

export const Avatar = ({ src, name, className = '' }: { src?: string | null; name?: string; className?: string }) => {
  const url = useImage(src);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  return (
    <div className={`avatar ${className}`}>
      {url && !failed ? <img src={url} alt="" loading="lazy" onError={() => setFailed(true)} /> : initials(name)}
    </div>
  );
};

export const Img = ({ src, alt = '', className }: { src?: string | null; alt?: string; className?: string }) => {
  const url = useImage(src);
  if (!url) return null;
  return <img src={url} alt={alt} className={className} loading="lazy" />;
};

/**
 * Capa do estabelecimento: altura fixa, 16 por 9. Foto deitada (a do celular e 4 por 3)
 * preenche a capa, cortando so um pouco em cima e embaixo. Foto em pe, quadrada ou em
 * faixa aparece inteira, e a sobra e preenchida com a propria foto desfocada.
 */
export const CoverPhoto = ({ src }: { src?: string | null }) => {
  const url = useImage(src);
  const [fill, setFill] = useState(true);
  useEffect(() => setFill(true), [url]);
  return (
    <div className="cover-photo">
      {url ? (
        <>
          {fill ? null : <img className="bg" src={url} alt="" aria-hidden="true" />}
          <img key="foto" className={fill ? 'fill' : ''} src={url} alt="" onLoad={(e) => {
            const ratio = e.currentTarget.naturalWidth / e.currentTarget.naturalHeight;
            setFill(ratio >= 1.3 && ratio <= 2.4);
          }} />
        </>
      ) : null}
    </div>
  );
};

export const Stars = ({ value }: { value: number }) => {
  const v = Math.round(Number(value) || 0);
  return (
    <span className="st" aria-label={`${v} de 5 estrelas`}>
      {'★★★★★'.split('').map((s, i) => <span key={i} className={i < v ? '' : 'off'}>{s}</span>)}
    </span>
  );
};

export const Spinner = ({ text }: { text?: string }) => (
  <div className="center"><div className="spinner" role="status" aria-label="Carregando" />{text ? <span>{text}</span> : null}</div>
);

export const Sheet = ({ onClose, children, label }: { onClose: () => void; children: ReactNode; label: string }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <div className="grab" />
          <button type="button" className="sheet-x" aria-label="Fechar" onClick={onClose}><MI n="close" size={22} /></button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
};

export const BackButton = ({ fallback = '/', className = 'circle-btn' }: { fallback?: string; className?: string }) => {
  const nav = useNavigate();
  return (
    <button
      className={className}
      aria-label="Voltar"
      onClick={() => (window.history.state && window.history.state.idx > 0 ? nav(-1) : nav(fallback, { replace: true }))}
    >
      <MI n="arrow-back" />
    </button>
  );
};

let toastSetter: ((t: string | null) => void) | null = null;
export const toast = (msg: string) => toastSetter && toastSetter(msg);
export const ToastHost = () => {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    toastSetter = setMsg;
    return () => {
      toastSetter = null;
    };
  }, []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2800);
    return () => clearTimeout(t);
  }, [msg]);
  return msg ? <div className="toast" role="status">{msg}</div> : null;
};
