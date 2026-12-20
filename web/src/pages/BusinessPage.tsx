// Pagina do estabelecimento: igual ao BusinessDetailsScreen do app.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Business, Professional, Review, Service } from '../lib/types';
import { getBusiness, getProfessionals, getReviews, getServices, isBookable } from '../lib/data';
import {
  directionsUrl, finalPrice, fullAddress, instagramUrl, money, professionalsForService, promoActive, ratingText, sessionsOf, toMillis, whatsappUrl,
} from '../lib/format';
import { formatDurationSafe } from '../lib/format';
import { useImage } from '../lib/images';
import { BusinessMap } from '../components/LazyMap';
import { Avatar, BackButton, Img, MI, Sheet, Spinner, Stars, toast } from '../components/ui';
import { useAuth } from '../auth';
import { hasCompletedHere, toggleFavorite, useFavorites } from '../lib/client';
import { openChatWith } from '../lib/chat';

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

const GalleryImage = ({ path, onOpen }: { path: string; onOpen: (url: string) => void }) => {
  const url = useImage(path);
  return <button onClick={() => url && onOpen(url)} aria-label="Ampliar foto">{url ? <img src={url} alt="" loading="lazy" /> : null}</button>;
};
const Video = ({ src }: { src: string }) => {
  const url = useImage(src);
  return url ? <video className="video" src={url} controls playsInline preload="metadata" /> : null;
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
  const go = (s: Service) => nav(`/e/${biz.id}/agendar/${s.id}`);
  const bookNow = () => {
    if (!bookable) return;
    if (shownServices.length === 1) go(shownServices[0]);
    else setPick(true);
  };

  return (
    <div style={{ paddingBottom: 8 }}>
      <div className="biz-cover">
        <Img src={biz.coverImage || biz.imageUrl} />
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
        <div className="row-ic">
          <MI n="star" color="#FFC107" />
          <b>{Number(biz.rating) > 0 ? ratingText(biz.rating) : 'N/A'}</b>
          <span className="muted">({biz.reviewCount || 0} avaliações)</span>
        </div>
        <div className="row-ic"><MI n="location-on" /><span>{address || 'Endereço não disponível'}</span></div>
        <div className="row-ic"><MI n="schedule" /><span>{openToday ? `Aberto hoje · ${today!.start} - ${today!.end}` : 'Fechado hoje'}</span></div>
        {gallery.length || biz.galleryVideo ? <button className="soft-btn" onClick={() => setPhotos(true)}>Ver todas as fotos</button> : null}
      </div>

      {!bookable ? <div className="notice">Este estabelecimento não está recebendo agendamentos no momento.</div> : null}

      {biz.description ? (
        <div className="sec"><h2>Sobre o estabelecimento</h2><p className="desc">{biz.description}</p></div>
      ) : null}

      <div className="sec">
        <h2>Contato</h2>
        {biz.phone ? (
          <a className="row-ic" href={`tel:${biz.phone.replace(/[^\d+]/g, '')}`}><MI n="phone" /><span>{biz.phone}</span></a>
        ) : <div className="row-ic"><MI n="phone" /><span>Telefone não informado</span></div>}
        {insta ? <a className="row-ic" href={insta} target="_blank" rel="noreferrer"><MI n="camera-alt" /><span style={{ color: '#d31027' }}>{biz.instagram}</span></a> : null}
        <div className="row-ic"><MI n="email" /><span>{email || 'Email não informado'}</span></div>
        {whats ? <a className="row-ic" href={whats} target="_blank" rel="noreferrer"><MI n="forum" /><span>WhatsApp</span></a> : null}
        {isClient ? <button className="primary-btn" onClick={onMessage}><MI n="chat" />Enviar Mensagem</button> : null}
      </div>

      {cats.length > 2 ? (
        <div className="chip-row">
          {cats.map((c) => <button key={c} className={`cat-btn${cat === c ? ' active' : ''}`} onClick={() => setCat(c)}>{c}</button>)}
        </div>
      ) : null}

      <div className="sec" id="servicos">
        <h2>Serviços</h2>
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
              <button className="add-btn" aria-label={`Agendar ${s.name}`} disabled={!can} onClick={() => go(s)}>+</button>
            </div>
          );
        }) : <p className="empty-text">Nenhum serviço encontrado para esta categoria.</p>}
      </div>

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

      <div className="sec">
        <h2>Localização</h2>
        {biz.location ? <div className="biz-map"><BusinessMap businesses={mapList} zoom={16} /></div> : null}
        <p style={{ fontSize: 14 }}>{address || 'Endereço não informado'}</p>
        {route ? <a className="outline-red" href={route} target="_blank" rel="noreferrer">Como chegar</a> : null}
      </div>

      <div className="book-bar">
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
        </Sheet>
      ) : null}

      {pro ? (
        <Sheet onClose={() => setPro(null)} label={pro.name}>
          <div style={{ textAlign: 'center' }}>
            <Avatar src={pro.image} name={pro.name} className="lg round" />
            <h2 style={{ margin: '10px 0 2px' }}>{pro.name}</h2>
            <div className="meta" style={{ justifyContent: 'center' }}>
              {pro.specialty ? <span>{pro.specialty}</span> : null}
              {Number(pro.rating) > 0 ? <span className="star">{ratingText(pro.rating)}{pro.reviewsCount ? ` (${pro.reviewsCount})` : ''}</span> : null}
            </div>
          </div>
          {pro.bio ? <p style={{ marginTop: 12, fontSize: 14 }}>{pro.bio}</p> : null}
          {instagramUrl(pro.instagram) ? <a className="row-ic" style={{ marginTop: 10 }} href={instagramUrl(pro.instagram)!} target="_blank" rel="noreferrer"><MI n="camera-alt" /><span style={{ color: '#d31027' }}>{pro.instagram}</span></a> : null}
          {(pro.portfolioImages || []).length ? (
            <><h3>Portfólio</h3><div className="gallery">{pro.portfolioImages!.map((g) => <GalleryImage key={g} path={g} onOpen={setViewer} />)}</div></>
          ) : null}
          {pro.portfolioVideo ? <Video src={pro.portfolioVideo} /> : null}
          {bookable ? (
            <>
              <h3>Serviços com {pro.name.split(' ')[0]}</h3>
              {services.filter((s) => professionalsForService([pro], s).length).map((s) => (
                <div key={s.id} className="svc-row">
                  <div className="info"><h3>{s.name}</h3><span className="price">{money(finalPrice(s))}</span></div>
                  <Link className="add-btn" to={`/e/${biz.id}/agendar/${s.id}?pro=${pro.id}`} aria-label={`Agendar ${s.name}`}>+</Link>
                </div>
              ))}
            </>
          ) : null}
        </Sheet>
      ) : null}

      {viewer ? (
        <div className="viewer" onClick={() => setViewer(null)}>
          <img src={viewer} alt="" />
          <button className="circle-btn" aria-label="Fechar"><MI n="close" /></button>
        </div>
      ) : null}
    </div>
  );
};
