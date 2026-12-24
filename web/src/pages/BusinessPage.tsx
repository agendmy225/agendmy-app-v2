// Pagina do estabelecimento: servicos logo depois do cartao com nome, nota e contatos.
import { agendmyRatingOf } from '../lib/agendmyRating';
import { Seal } from '../components/Seal';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Business, Professional, Review, Service } from '../lib/types';
import { getBusiness, getProfessionals, getReviews, getServices, isBookable } from '../lib/data';
import {
  directionsUrl, finalPrice, fullAddress, instagramUrl, money, professionalsForService, promoActive, ratingText, sessionsOf, toMillis, whatsappUrl,
} from '../lib/format';
import { formatDurationSafe } from '../lib/format';
import { BusinessMap } from '../components/LazyMap';
import { Avatar, BackButton, CoverPhoto, Img, MI, Sheet, Spinner, Stars, toast } from '../components/ui';
import { useAuth } from '../auth';
import { hasCompletedHere, toggleFavorite, useFavorites } from '../lib/client';
import { openChatWith } from '../lib/chat';
import { GalleryImage, PhotoViewer, ProPortfolio, Video } from '../components/ProPortfolio';

const DAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export const share = async (title: string, url: string) => {
  try {
    if (navigator.share) {
      await navigator.share({ title, url });
      return;
    }
    await navigator.clipboard.writeText(url);
    toast('Link copiado');
  } catch {
    /* cancelado */
  }
};

export const BusinessPage = () => {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [biz, setBiz] = useState<Business | null | undefined>(undefined);
  const [services, setServices] = useState<Service[]>([]);
  const [pros, setPros] = useState<Professional[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [cat, setCat] = useState('Todos');
  const [allReviews, setAllReviews] = useState(false);
  const [viewer, setViewer] = useState<string | null>(null);
  const [photos, setPhotos] = useState(false);
  const [pro, setPro] = useState<Professional | null>(null);
  const [pick, setPick] = useState(false);
  const { user, profile } = useAuth();
  const favs = useFavorites(user?.uid);
  const [canReview, setCanReview] = useState(false);
  const [favBusy, setFavBusy] = useState(false);
  const isClient = !profile || (profile.userType !== 'owner' && profile.userType !== 'professional');

  useEffect(() => {
    if (user && isClient) hasCompletedHere(user.uid, id).then(setCanReview).catch(() => setCanReview(false));
  }, [user, id, isClient]);

  useEffect(() => {
    let alive = true;
    window.scrollTo(0, 0);
    setBiz(undefined);
    getBusiness(id).then((b) => alive && setBiz(b)).catch(() => alive && setBiz(null));
    getServices(id).then((s) => alive && setServices(s)).catch(() => undefined);
    getProfessionals(id).then((p) => alive && setPros(p)).catch(() => undefined);
    getReviews(id, 50).then((r) => alive && setReviews(r)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [id]);

  useEffect(() => {
    const pid = params.get('prof');
    if (pid && pros.length) setPro(pros.find((p) => p.id === pid) || null);
  }, [params, pros]);

  useEffect(() => {
    if (biz) document.title = `${biz.name} | AgendMy`;
    return () => {
      document.title = 'AgendMy';
    };
  }, [biz]);

  const cats = useMemo(() => ['Todos', ...new Set(services.map((s) => s.category).filter(Boolean) as string[])], [services]);
  const shownServices = cat === 'Todos' ? services : services.filter((s) => s.category === cat);
  const mapList = useMemo(() => (biz ? [biz] : []), [biz]);

  if (biz === undefined) return <Spinner text="Carregando detalhes do estabelecimento..." />;
  if (biz === null) {
    return <div className="empty" style={{ paddingTop: 80 }}><h3>Estabelecimento não encontrado</h3><Link to="/" className="btn">Ver estabelecimentos</Link></div>;
  }

  const bookable = isBookable(biz);
  const address = fullAddress(biz);
  const route = directionsUrl(biz);
  const insta = instagramUrl(biz.instagram);
  const whats = whatsappUrl(biz.phone);
  const gallery = (biz.gallery || []).filter(Boolean);
  // Mural: fotos do estabelecimento e do portfolio de cada profissional ativo, alternadas.
  const team = pros
    .map((p) => ({ pro: p, first: p.name.trim().split(' ')[0], photos: (p.portfolioImages || []).filter(Boolean) }))
    .filter((t) => t.photos.length || t.pro.portfolioVideo);
  const sources = [gallery.map((path) => ({ path, by: undefined as string | undefined })), ...team.map((t) => t.photos.map((path) => ({ path, by: t.first })))];
  const wall = Array.from({ length: Math.max(...sources.map((l) => l.length)) }, (_, i) => sources.flatMap((l) => (l[i] ? [l[i]] : []))).flat();
  const isFav = !!favs?.some((f) => f.businessId === biz.id);
  const here = `/e/${biz.id}`;
  const onFav = async () => {
    if (!user) return nav(`/entrar?volta=${encodeURIComponent(here)}`);
    setFavBusy(true);
    try {
      await toggleFavorite(user.uid, biz, isFav);
      toast(isFav ? 'Removido dos favoritos' : 'Adicionado aos favoritos');
    } catch {
      toast('Não foi possível atualizar os favoritos.');
    } finally {
      setFavBusy(false);
    }
  };
  const onMessage = async () => {
    if (!user) return nav(`/entrar?volta=${encodeURIComponent(here)}`);
    if (!biz.ownerId) return toast('Este estabelecimento ainda não recebe mensagens.');
    try {
      const chatId = await openChatWith({ me: user.uid, meIsClient: true, other: biz.ownerId, businessId: biz.id, businessName: biz.name });
      nav(`/mensagens/${chatId}`);
    } catch {
      toast('Não foi possível abrir a conversa. Tente novamente.');
    }
  };
  const today = biz.workingHours?.[DAY_KEYS[new Date().getDay()]];
  const openToday = today && today.open !== false && today.start && today.end;
  const email = (biz as Business & { email?: string }).email;
  const ours = agendmyRatingOf(biz);
  const quick: { icon: string; label: string; href?: string }[] = [
    ...(whats ? [{ icon: 'forum', label: 'WhatsApp', href: whats }] : []),
    ...(isClient ? [{ icon: 'chat', label: 'Mensagem' }] : []),
    ...(biz.phone ? [{ icon: 'phone', label: 'Ligar', href: `tel:${biz.phone.replace(/[^\d+]/g, '')}` }] : []),
    ...(insta ? [{ icon: 'camera-alt', label: 'Instagram', href: insta }] : []),
    ...(route ? [{ icon: 'directions', label: 'Rota', href: route }] : []),
  ];
  // Menor preco entre os servicos que da para agendar.
  const prices = services.filter((s) => professionalsForService(pros, s).length).map(finalPrice).filter((p) => p > 0);
  const minPrice = prices.length ? Math.min(...prices) : 0;
  // Barras das avaliacoes: sobre as carregadas (as 50 mais recentes).
  const score = Number(biz.rating) > 0 ? Number(biz.rating) : reviews.reduce((t, r) => t + (Number(r.rating) || 0), 0) / (reviews.length || 1);
  const pctOf = (n: number) => Math.round((reviews.filter((r) => Math.round(Number(r.rating) || 0) === n).length / (reviews.length || 1)) * 100);
  const go = (s: Service) => nav(`/e/${biz.id}/agendar/${s.id}`);
  const bookNow = () => {
    if (!bookable) return;
    if (shownServices.length === 1) go(shownServices[0]);
    else setPick(true);
  };

  return (
    <div className="biz-page">
      <div className="biz-cover">
        <CoverPhoto src={biz.coverImage || biz.imageUrl} />
        <div className="ov">
          <BackButton />
          <span style={{ display: 'flex', gap: 10 }}>
            <button className="circle-btn" aria-label="Compartilhar" onClick={() => share(biz.name, `${window.location.origin}/e/${biz.id}`)}><MI n="share" /></button>
            {isClient ? <button className="circle-btn" aria-label={isFav ? 'Remover dos favoritos' : 'Adicionar aos favoritos'} disabled={favBusy} onClick={onFav}><MI n={isFav ? 'favorite' : 'favorite-border'} /></button> : null}
          </span>
        </div>
        <div className="biz-logo">{biz.logo ? <Img src={biz.logo} /> : <MI n="business" size={36} />}</div>
      </div>

      <div className="biz-info">
        <h1>{biz.name || 'Nome não disponível'}</h1>
        {biz.recommended ? <div style={{ margin: '6px 0' }}><Seal full /></div> : null}
        <div className="biz-meta">
          <span className="row-ic">
            <MI n="star" color="#FFC107" />
            {Number(biz.rating) > 0 ? <><b>{ratingText(biz.rating)}</b><span className="muted">({biz.reviewCount || 0} avaliações)</span></> : <span className="muted">Ainda sem avaliações</span>}
          </span>
          <span className={`open-tag${openToday ? '' : ' off'}`}>{openToday ? `Aberto hoje · ${today!.start} - ${today!.end}` : 'Fechado hoje'}</span>
        </div>
        {ours ? (
          <div className="row-ic">
            <MI n="workspace-premium" color="var(--brand-red)" />
            <span><b>Nota AgendMy: {ratingText(ours.score)}</b></span>
          </div>
        ) : null}
        <div className="row-ic"><MI n="location-on" /><span>{address || 'Endereço não disponível'}</span></div>
        {quick.length ? (
          <div className="quick">
            {quick.map((q) => {
              const body = <><span className="ic"><MI n={q.icon} /></span>{q.label}</>;
              return q.href
                ? <a key={q.label} href={q.href} {...(q.href.startsWith('tel:') ? {} : { target: '_blank', rel: 'noreferrer' })}>{body}</a>
                : <button key={q.label} onClick={onMessage}>{body}</button>;
            })}
          </div>
        ) : null}
      </div>

      {!bookable ? <div className="notice">Este estabelecimento não está recebendo agendamentos no momento.</div> : null}

      <div className="sec" id="servicos">
        <h2>Serviços</h2>
        {cats.length > 2 ? (
          <div className="chip-row">
            {cats.map((c) => <button key={c} className={`cat-btn${cat === c ? ' active' : ''}`} onClick={() => setCat(c)}>{c}</button>)}
          </div>
        ) : null}
        {shownServices.length ? shownServices.map((s) => {
          const promo = promoActive(s);
          const n = sessionsOf(s);
          const can = bookable && professionalsForService(pros, s).length > 0;
          return (
            <div className="svc-row" key={s.id}>
              <div className="info">
                <h3>{s.name}</h3>
                {s.description ? <p className="d">{s.description}</p> : null}
                <div className="det">
                  <span>⏱️ {formatDurationSafe(s.duration)}{n > 1 ? ' por sessão' : ''}</span>
                  {promo ? (
                    <span>
                      <span className="price-old">{money(s.price)}</span>
                      <span className="price-promo">{money(finalPrice(s))}</span>
                      {s.discountPercentage ? <span className="disc">-{s.discountPercentage}%</span> : null}
                    </span>
                  ) : <span className="price">{money(s.price)}</span>}
                  {n > 1 ? <span className="pkg-tag">Pacote: {n} sessões</span> : null}
                </div>
              </div>
              <button className="add-btn" aria-label={`Agendar ${s.name}`} disabled={!can} onClick={() => go(s)}>Agendar</button>
            </div>
          );
        }) : <p className="empty-text">Nenhum serviço encontrado para esta categoria.</p>}
      </div>

      {wall.length || biz.galleryVideo || team.length ? (
        <div className="sec">
          <div className="sec-head"><h2>Fotos</h2><button onClick={() => setPhotos(true)}>Ver todas</button></div>
          {wall.length
            ? <div className="strip">{wall.slice(0, 12).map((g) => <GalleryImage key={g.path} path={g.path} by={g.by} onOpen={setViewer} />)}</div>
            : <button className="cat-btn" onClick={() => setPhotos(true)}>Ver o vídeo</button>}
        </div>
      ) : null}

      {pros.length ? (
        <div className="sec">
          <h2>Nossos Especialistas</h2>
          <div className="pros">
            {pros.map((p) => (
              <button key={p.id} className="pro-card" onClick={() => setPro(p)}>
                <span className="ph">
                  <Avatar src={p.image} name={p.name} className="round" />
                  {(p.portfolioImages || []).length || p.portfolioVideo || p.instagram ? <span className="cam"><MI n="photo-camera" /></span> : null}
                </span>
                <h3>{p.name}</h3>
                {p.specialty ? <p>{p.specialty}</p> : null}
                {Number(p.rating) > 0 ? <span className="rt">{ratingText(p.rating)}</span> : null}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="sec">
        <div className="rev-head">
          <h2>Avaliações ({biz.reviewCount || reviews.length})</h2>
          {isClient ? <button className={`rev-add${canReview ? '' : ' off'}`} onClick={() => (canReview ? nav(`/avaliar/${biz.id}`) : toast(user ? 'Só é possível avaliar após realização de serviço.' : 'Entre na sua conta para avaliar.'))}>Avaliar</button> : null}
        </div>
        {reviews.length ? (
          <>
            <div className="rev-sum">
              <div className="n"><b>{ratingText(score)}</b><Stars value={score} /></div>
              <div className="bars">
                {[5, 4, 3, 2, 1].map((n) => (
                  <div key={n} aria-label={`${n} estrelas: ${pctOf(n)}%`}>{n}<i><u style={{ width: `${pctOf(n)}%` }} /></i></div>
                ))}
              </div>
            </div>
            {(allReviews ? reviews : reviews.slice(0, 4)).map((r) => (
              <div className="rev-card" key={r.id}>
                <div className="top">
                  <span className="nm">{r.userName || 'Cliente'}</span>
                  <span className="dt">{toMillis(r.date) ? new Date(toMillis(r.date)).toLocaleDateString('pt-BR') : ''}</span>
                </div>
                <Stars value={r.rating} />
                {r.comment ? <p className="cm">{r.comment}</p> : null}
                {r.response?.text ? (
                  <div className="owner-resp"><b><MI n="reply" />Resposta do estabelecimento</b><p>{r.response.text}</p></div>
                ) : null}
              </div>
            ))}
            {reviews.length > 4 ? (
              <button className="outline-red" onClick={() => setAllReviews(!allReviews)}>
                {allReviews ? 'Ver menos' : `Ver mais ${reviews.length - 4} avaliações`}
              </button>
            ) : null}
          </>
        ) : <p className="empty-text">Ainda não há avaliações para este estabelecimento.</p>}
      </div>

      {biz.description || biz.phone || email ? (
        <div className="sec">
          <h2>Sobre o estabelecimento</h2>
          {biz.description ? <p className="desc">{biz.description}</p> : null}
          {biz.phone ? <div className="row-ic"><MI n="phone" /><span>{biz.phone}</span></div> : null}
          {email ? <div className="row-ic"><MI n="email" /><span>{email}</span></div> : null}
        </div>
      ) : null}

      <div className="sec">
        <h2>Localização</h2>
        {biz.location ? <div className="biz-map"><BusinessMap businesses={mapList} zoom={16} /></div> : null}
        <p style={{ fontSize: 14 }}>{address || 'Endereço não informado'}</p>
        {route ? <a className="outline-red" href={route} target="_blank" rel="noreferrer">Como chegar</a> : null}
      </div>

      <div className="book-bar">
        {bookable && minPrice ? <div className="from"><small>a partir de</small><b>{money(minPrice)}</b></div> : null}
        <button className="book-btn" disabled={!bookable} onClick={bookNow}>{bookable ? 'Reservar' : 'Indisponível no momento'}</button>
      </div>

      {pick ? (
        <Sheet onClose={() => setPick(false)} label="Escolha o serviço">
          <h2>Escolha o serviço</h2>
          {shownServices.filter((s) => professionalsForService(pros, s).length).map((s) => (
            <button key={s.id} className="svc-row" style={{ width: '100%', textAlign: 'left' }} onClick={() => go(s)}>
              <div className="info"><h3>{s.name}</h3><span className="price">{money(finalPrice(s))}</span></div>
              <MI n="chevron-right" color="var(--light-text)" />
            </button>
          ))}
        </Sheet>
      ) : null}

      {photos ? (
        <Sheet onClose={() => setPhotos(false)} label="Fotos">
          <h2>{biz.name}</h2>
          {gallery.length ? <div className="gallery">{gallery.map((g) => <GalleryImage key={g} path={g} onOpen={setViewer} />)}</div> : null}
          {biz.galleryVideo ? <Video src={biz.galleryVideo} /> : null}
          {team.map((t) => (
            <div key={t.pro.id} className="team-photos">
              <h3><Avatar src={t.pro.image} name={t.pro.name} className="round" />Trabalhos de {t.pro.name}</h3>
              {t.photos.length ? <div className="gallery">{t.photos.map((g) => <GalleryImage key={g} path={g} onOpen={setViewer} />)}</div> : null}
              {t.pro.portfolioVideo ? <Video src={t.pro.portfolioVideo} /> : null}
            </div>
          ))}
        </Sheet>
      ) : null}

      {pro ? (
        <Sheet onClose={() => setPro(null)} label={pro.name}>
          <ProPortfolio pro={pro}>
          {bookable ? (
            <>
              <h3>Serviços com {pro.name.split(' ')[0]}</h3>
              {services.filter((s) => professionalsForService([pro], s).length).map((s) => (
                <div key={s.id} className="svc-row">
                  <div className="info"><h3>{s.name}</h3><span className="price">{money(finalPrice(s))}</span></div>
                  <Link className="add-btn" to={`/e/${biz.id}/agendar/${s.id}?pro=${pro.id}`} aria-label={`Agendar ${s.name}`}>Agendar</Link>
                </div>
              ))}
            </>
          ) : null}
          </ProPortfolio>
        </Sheet>
      ) : null}

      <PhotoViewer url={viewer} onClose={() => setViewer(null)} />
    </div>
  );
};
