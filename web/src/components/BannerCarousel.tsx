// Carrossel de propaganda no topo da tela inicial (faixa deitada 2:1): passa sozinho deslizando
// sempre para a esquerda (em loop), e o cliente pode arrastar.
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
const SLIDE_MS = 600;
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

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
  const anim = useRef(0);
  const settle = useRef(0);
  const n = slides.length;
  const loop = n > 1;

  const leftOf = (i: number) => (track.current?.children[i] as HTMLElement | undefined)?.offsetLeft ?? 0;

  // slide mais perto do inicio da faixa (o ultimo, copia do primeiro, conta como o primeiro)
  const nearest = useCallback(() => {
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

  /**
   * Desliza ate o slide i com animacao propria (o "smooth" do navegador nao anda no iPhone com
   * "Reduzir movimento" ligado). Chegando na copia do primeiro, volta ao primeiro sem animacao:
   * assim o carrossel sempre anda para a esquerda.
   */
  const slideTo = useCallback((i: number) => {
    const el = track.current;
    if (!el) return;
    cancelAnimationFrame(anim.current);
    const from = el.scrollLeft;
    const to = leftOf(i);
    el.style.scrollSnapType = 'none';
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / SLIDE_MS);
      el.scrollLeft = from + (to - from) * ease(t);
      if (t < 1) { anim.current = requestAnimationFrame(step); return; }
      if (loop && i >= n) el.scrollLeft = 0;
      el.style.scrollSnapType = '';
    };
    anim.current = requestAnimationFrame(step);
  }, [n, loop]);

  const onScroll = () => {
    const i = nearest();
    setIndex(i >= n ? 0 : i);
    // o cliente arrastou ate a copia do primeiro: quando parar, volta ao primeiro de verdade
    window.clearTimeout(settle.current);
    if (loop && i >= n) {
      settle.current = window.setTimeout(() => {
        const el = track.current;
        if (el && nearest() >= n && el.style.scrollSnapType !== 'none') el.scrollLeft = 0;
      }, 200);
    }
  };

  useEffect(() => {
    if (!loop) return;
    const t = window.setInterval(() => {
      if (hover.current || document.hidden || Date.now() - touchedAt.current < INTERVAL) return;
      slideTo(nearest() + 1);
    }, INTERVAL);
    return () => {
      window.clearInterval(t);
      cancelAnimationFrame(anim.current);
      window.clearTimeout(settle.current);
    };
  }, [loop, slideTo, nearest]);

  if (!n) return null;
  const touched = () => {
    touchedAt.current = Date.now();
    cancelAnimationFrame(anim.current);
    if (track.current) track.current.style.scrollSnapType = '';
  };

  const render = (s: Slide, i: number, clone = false) => {
    const label = `${i + 1} de ${n}${s.title ? `: ${s.title}` : ''}`;
    const key = clone ? `${s.key}-copia` : s.key;
    const extra = clone ? { 'aria-hidden': true, tabIndex: -1 } : {};
    if (s.link && /^https?:\/\//i.test(s.link)) {
      return <a key={key} className="carousel-slide" href={s.link} target="_blank" rel="noopener noreferrer" aria-label={label} {...extra}><SlideBody s={s} /></a>;
    }
    if (s.link?.startsWith('cat:')) {
      const cat = s.link.slice(4);
      return <button key={key} type="button" className="carousel-slide" aria-label={label} onClick={() => onCategory && onCategory(cat)} {...extra}><SlideBody s={s} /></button>;
    }
    if (s.link) return <Link key={key} className="carousel-slide" to={s.link} aria-label={label} {...extra}><SlideBody s={s} /></Link>;
    return <div key={key} className="carousel-slide" aria-label={label} {...extra}><SlideBody s={s} /></div>;
  };

  return (
    <div className="carousel" onMouseEnter={() => { hover.current = true; }} onMouseLeave={() => { hover.current = false; }} onTouchStart={touched} onTouchMove={touched} onTouchEnd={touched} onWheel={touched}>
      <div className="carousel-track" ref={track} onScroll={onScroll} aria-roledescription="carrossel" aria-label="Destaques">
        {slides.map((s, i) => render(s, i))}
        {loop ? render(slides[0], 0, true) : null}
      </div>
      {loop ? (
        <div className="carousel-dots">
          {slides.map((s, i) => (
            <button key={s.key} className={i === index ? 'on' : ''} aria-label={`Ir para o destaque ${i + 1}`} aria-current={i === index} onClick={() => { touched(); slideTo(i); }} />
          ))}
        </div>
      ) : null}
    </div>
  );
};
