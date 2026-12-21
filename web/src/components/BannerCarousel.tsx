// Carrossel de propaganda no topo da tela inicial (faixa deitada 2:1): passa sozinho,
// e o cliente pode arrastar.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Img } from './ui';

export interface Slide {
  key: string;
  image?: string | null;
  title?: string;
  /** Rota interna ("/e/..."), categoria ("cat:<id>") ou link externo ("https://..."). */
  link?: string;
}

const INTERVAL = 4000;

const SlideBody = ({ s }: { s: Slide }) => (
  <>
    <Img src={s.image} alt={s.title || ''} />
    {s.title ? <span>{s.title}</span> : null}
  </>
);

export const BannerCarousel = ({ slides, onCategory }: { slides: Slide[]; onCategory?: (id: string) => void }) => {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const hover = useRef(false);
  // ultimo toque/arraste do cliente: o carrossel espera um intervalo antes de voltar a andar
  const touchedAt = useRef(0);
  const snapTimer = useRef(0);
  const n = slides.length;

  const go = useCallback((i: number) => {
    const el = track.current;
    const c = el?.children[i] as HTMLElement | undefined;
    if (!el || !c) return;
    const reduce = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // No Safari do iPhone, rolar por codigo com o "snap" ligado as vezes nao sai do lugar:
    // desliga o snap durante a animacao e religa depois.
    el.style.scrollSnapType = 'none';
    el.scrollTo({ left: c.offsetLeft, behavior: reduce ? 'auto' : 'smooth' });
    window.clearTimeout(snapTimer.current);
    snapTimer.current = window.setTimeout(() => { el.style.scrollSnapType = ''; }, 800);
  }, []);

  // qual slide esta na tela (os slides ficam posicionados em relacao a faixa)
  const current = useCallback(() => {
    const el = track.current;
    if (!el) return 0;
    let best = 0;
    let dist = Infinity;
    Array.from(el.children).forEach((c, i) => {
      const d = Math.abs((c as HTMLElement).offsetLeft - el.scrollLeft);
      if (d < dist) { dist = d; best = i; }
    });
    return best;
  }, []);
  const onScroll = () => setIndex(current());

  useEffect(() => {
    if (n < 2) return;
    const t = window.setInterval(() => {
      if (hover.current || document.hidden || Date.now() - touchedAt.current < INTERVAL) return;
      const cur = current();
      go(cur >= n - 1 ? 0 : cur + 1);
    }, INTERVAL);
    return () => {
      window.clearInterval(t);
      window.clearTimeout(snapTimer.current);
    };
  }, [n, go, current]);

  if (!n) return null;
  const touched = () => { touchedAt.current = Date.now(); };

  return (
    <div className="carousel" onMouseEnter={() => { hover.current = true; }} onMouseLeave={() => { hover.current = false; }} onTouchStart={touched} onTouchMove={touched} onTouchEnd={touched} onWheel={touched}>
      <div className="carousel-track" ref={track} onScroll={onScroll} aria-roledescription="carrossel" aria-label="Destaques">
        {slides.map((s, i) => {
          const label = `${i + 1} de ${n}${s.title ? `: ${s.title}` : ''}`;
          if (s.link && /^https?:\/\//i.test(s.link)) {
            return <a key={s.key} className="carousel-slide" href={s.link} target="_blank" rel="noopener noreferrer" aria-label={label}><SlideBody s={s} /></a>;
          }
          if (s.link?.startsWith('cat:')) {
            const cat = s.link.slice(4);
            return <button key={s.key} type="button" className="carousel-slide" aria-label={label} onClick={() => onCategory && onCategory(cat)}><SlideBody s={s} /></button>;
          }
          if (s.link) return <Link key={s.key} className="carousel-slide" to={s.link} aria-label={label}><SlideBody s={s} /></Link>;
          return <div key={s.key} className="carousel-slide" aria-label={label}><SlideBody s={s} /></div>;
        })}
      </div>
      {n > 1 ? (
        <div className="carousel-dots">
          {slides.map((s, i) => (
            <button key={s.key} className={i === index ? 'on' : ''} aria-label={`Ir para o destaque ${i + 1}`} aria-current={i === index} onClick={() => { touched(); go(i); }} />
          ))}
        </div>
      ) : null}
    </div>
  );
};
