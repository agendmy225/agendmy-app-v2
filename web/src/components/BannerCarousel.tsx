// Carrossel de propaganda no topo da tela inicial: passa sozinho, e o cliente pode arrastar.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Img } from './ui';

export interface Slide {
  key: string;
  image?: string | null;
  title?: string;
  /** Rota interna ("/e/...") ou link externo ("https://..."). */
  link?: string;
}

const INTERVAL = 4000;

const SlideBody = ({ s }: { s: Slide }) => (
  <>
    {/* arte fora do formato deitado (ex.: story vertical) aparece inteira, com o fundo desfocado */}
    <Img src={s.image} className="bg" />
    <Img src={s.image} alt={s.title || ''} className="fg" />
    {s.title ? <span>{s.title}</span> : null}
  </>
);

export const BannerCarousel = ({ slides }: { slides: Slide[] }) => {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const paused = useRef(false);
  const n = slides.length;

  const go = useCallback((i: number) => {
    const el = track.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
  }, []);

  // qual slide esta na tela (tambem quando o cliente arrasta)
  const onScroll = () => {
    const el = track.current;
    if (el && el.clientWidth) setIndex(Math.round(el.scrollLeft / el.clientWidth));
  };

  useEffect(() => {
    if (n < 2 || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const t = window.setInterval(() => {
      if (paused.current || document.hidden) return;
      const el = track.current;
      if (!el || !el.clientWidth) return;
      const cur = Math.round(el.scrollLeft / el.clientWidth);
      go((cur + 1) % n);
    }, INTERVAL);
    return () => window.clearInterval(t);
  }, [n, go]);

  useEffect(() => {
    if (index >= n && n) go(0);
  }, [index, n, go]);

  if (!n) return null;
  const pause = () => { paused.current = true; };
  const resume = () => { paused.current = false; };

  return (
    <div className="carousel" onMouseEnter={pause} onMouseLeave={resume} onTouchStart={pause} onTouchEnd={resume} onFocus={pause} onBlur={resume}>
      <div className="carousel-track" ref={track} onScroll={onScroll} aria-roledescription="carrossel" aria-label="Destaques">
        {slides.map((s, i) => {
          const label = `${i + 1} de ${n}${s.title ? `: ${s.title}` : ''}`;
          if (s.link && /^https?:\/\//i.test(s.link)) {
            return <a key={s.key} className="carousel-slide" href={s.link} target="_blank" rel="noopener noreferrer" aria-label={label}><SlideBody s={s} /></a>;
          }
          if (s.link) return <Link key={s.key} className="carousel-slide" to={s.link} aria-label={label}><SlideBody s={s} /></Link>;
          return <div key={s.key} className="carousel-slide" aria-label={label}><SlideBody s={s} /></div>;
        })}
      </div>
      {n > 1 ? (
        <div className="carousel-dots">
          {slides.map((s, i) => (
            <button key={s.key} className={i === index ? 'on' : ''} aria-label={`Ir para o destaque ${i + 1}`} aria-current={i === index} onClick={() => go(i)} />
          ))}
        </div>
      ) : null}
    </div>
  );
};
