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
    {/* arte fora do formato deitado (ex.: story vertical) aparece inteira, com o fundo desfocado */}
    <Img src={s.image} className="bg" />
    <Img src={s.image} alt={s.title || ''} className="fg" />
    {s.title ? <span>{s.title}</span> : null}
  </>
);

export const BannerCarousel = ({ slides, onCategory }: { slides: Slide[]; onCategory?: (id: string) => void }) => {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const paused = useRef(false);
  const n = slides.length;

  const slideAt = (i: number) => track.current?.children[i] as HTMLElement | undefined;

  const go = useCallback((i: number) => {
    const el = track.current;
    const c = el?.children[i] as HTMLElement | undefined;
    if (el && c) el.scrollTo({ left: c.offsetLeft - el.offsetLeft, behavior: 'smooth' });
  }, []);

  // qual card esta mais perto do inicio (tambem quando o cliente arrasta)
  const current = () => {
    const el = track.current;
    if (!el) return 0;
    let best = 0;
    let dist = Infinity;
    Array.from(el.children).forEach((c, i) => {
      const d = Math.abs((c as HTMLElement).offsetLeft - el.offsetLeft - el.scrollLeft);
      if (d < dist) { dist = d; best = i; }
    });
    // no fim da lista os ultimos cards nao chegam ao inicio: marca o ultimo
    return el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 ? n - 1 : best;
  };
  const onScroll = () => setIndex(current());

  useEffect(() => {
    if (n < 2 || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const t = window.setInterval(() => {
      if (paused.current || document.hidden) return;
      if (!slideAt(0)) return;
      const cur = current();
      go(cur >= n - 1 ? 0 : cur + 1);
    }, INTERVAL);
    return () => window.clearInterval(t);
  }, [n, go]);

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
            <button key={s.key} className={i === index ? 'on' : ''} aria-label={`Ir para o destaque ${i + 1}`} aria-current={i === index} onClick={() => go(i)} />
          ))}
        </div>
      ) : null}
    </div>
  );
};
