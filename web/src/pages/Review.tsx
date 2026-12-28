// Avaliar: nota do estabelecimento + nota do profissional + comentario.
// O comentario e um so por cliente em cada estabelecimento; nas proximas avaliacoes, so estrelas.
import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../auth';
import { addReview, alreadyCommented, alreadyReviewed } from '../lib/client';
import { useImage } from '../lib/images';
import { MI, Spinner, toast } from '../components/ui';

const LABEL = ['Toque nas estrelas para avaliar', 'Muito Ruim', 'Ruim', 'Regular', 'Bom', 'Excelente'];
const StarsInput = ({ value, onChange }: { value: number; onChange: (n: number) => void }) => (
  <div className="stars-in">
    {[1, 2, 3, 4, 5].map((i) => (
      <button key={i} aria-label={`${i} estrela${i > 1 ? 's' : ''}`} onClick={() => onChange(i)}>
        <MI n={i <= value ? 'star' : 'star-border'} size={40} color={i <= value ? '#FFD700' : 'var(--light-text)'} />
      </button>
    ))}
  </div>
);

interface Ctx { businessName: string; serviceId?: string; serviceName?: string; professionalId?: string; professionalName?: string; professionalImage?: string }

export const ReviewPage = () => {
  const { businessId = '' } = useParams();
  const [sp] = useSearchParams();
  const appointmentId = sp.get('ag') || undefined;
  const { user, profile, ready } = useAuth();
  const nav = useNavigate();
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [rating, setRating] = useState(0);
  const [proRating, setProRating] = useState(0);
  const [comment, setComment] = useState('');
  const [commented, setCommented] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const proImg = useImage(ctx?.professionalImage || null);

  useEffect(() => {
    (async () => {
      const b = await getDoc(doc(db, 'businesses', businessId)).catch(() => null);
      const c: Ctx = { businessName: b?.get('name') || 'Estabelecimento' };
      if (appointmentId) {
        const a = await getDoc(doc(db, 'appointments', appointmentId)).catch(() => null);
        if (a?.exists()) {
          c.serviceId = a.get('serviceId');
          c.serviceName = a.get('serviceName');
          c.professionalId = a.get('professionalId') || undefined;
          c.professionalName = a.get('professionalName') || undefined;
        }
      }
      if (c.professionalId) {
        const p = await getDoc(doc(db, 'professionals', c.professionalId)).catch(() => null);
        c.professionalImage = p?.get('image') || undefined;
        c.professionalName = c.professionalName || p?.get('name');
      }
      setCtx(c);
    })();
  }, [businessId, appointmentId]);

  const uid = user?.uid;
  useEffect(() => {
    if (!uid) return undefined;
    let on = true;
    setCommented(null);
    // se a leitura falhar aqui, o envio confere de novo
    alreadyCommented(businessId, uid).catch(() => false).then((v) => { if (on) setCommented(v); });
    return () => { on = false; };
  }, [businessId, uid]);

  if (!ready) return <Spinner />;
  if (!user || !profile) return <Navigate to={`/entrar?volta=${encodeURIComponent(`/avaliar/${businessId}${appointmentId ? `?ag=${appointmentId}` : ''}`)}`} replace />;
  const back = () => (window.history.state?.idx > 0 ? nav(-1) : nav(`/e/${businessId}`));
  const needPro = !!(ctx?.professionalId && ctx.professionalName);

  const submit = async () => {
    if (!appointmentId) return toast('Abra a avaliação pelo atendimento: Agendamentos, aba Finalizado.');
    if (!rating) return toast('Por favor, selecione uma classificação de 1 a 5 estrelas.');
    if (needPro && !proRating) return toast(`Dê uma nota para o atendimento de ${ctx?.professionalName}.`);
    if (!commented && comment.trim().length < 10) return toast('Por favor, escreva um comentário de pelo menos 10 caracteres.');
    setBusy(true);
    try {
      if (await alreadyReviewed(businessId, user.uid, appointmentId).catch(() => false)) {
        toast('Você já avaliou este atendimento.');
        back();
        return;
      }
      if (!commented && await alreadyCommented(businessId, user.uid)) {
        setCommented(true);
        toast('Você já deixou seu comentário aqui. Agora é só enviar as estrelas.');
        return;
      }
      await addReview({
        businessId, userId: user.uid, userName: profile.name || profile.email.split('@')[0] || 'Cliente', rating, comment: commented ? '' : comment.trim(),
        serviceId: ctx?.serviceId, appointmentId, professionalId: ctx?.professionalId, professionalName: ctx?.professionalName,
        professionalRating: needPro && proRating ? proRating : undefined,
      });
      toast(commented
        ? 'Avaliação enviada! Depois que o estabelecimento aprovar, suas estrelas entram na nota.'
        : 'Avaliação enviada! Aguardando aprovação do estabelecimento. Depois de aprovada, ela aparece na página.');
      setTimeout(back, 1200);
    } catch {
      toast('Não foi possível enviar sua avaliação. Tente novamente.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="screen-header" style={{ background: '#fff' }}>
        <button aria-label="Voltar" onClick={back}><MI n="arrow-back" /></button>
        <h1>{appointmentId ? 'Avaliar Serviço' : 'Avaliar Estabelecimento'}</h1>
      </div>
      {!ctx || commented === null ? <Spinner /> : (
        <div className="form-page">
          <div className="white-box rv-info">
            <MI n="business" size={24} color="var(--primary)" />
            <div><b>{ctx.businessName}</b>{ctx.serviceName ? <small>{ctx.serviceName}</small> : null}{ctx.professionalName ? <small>Profissional: {ctx.professionalName}</small> : null}</div>
          </div>
          <div className="white-box rv-sec">
            <h3>Como foi sua experiência no estabelecimento?</h3>
            <StarsInput value={rating} onChange={setRating} />
            <p className="rv-lbl">{LABEL[rating]}</p>
          </div>
          {needPro ? (
            <div className="white-box rv-sec">
              <div className="rv-pro">{proImg ? <img src={proImg} alt="" /> : <span>{(ctx.professionalName || '?').charAt(0).toUpperCase()}</span>}</div>
              <h3>Como foi o atendimento de {ctx.professionalName}?</h3>
              <StarsInput value={proRating} onChange={setProRating} />
              <p className="rv-lbl">{LABEL[proRating]}</p>
            </div>
          ) : null}
          {commented ? (
            <div className="notice" style={{ margin: '12px 0 0' }}><MI n="info-outline" size={18} color="var(--primary)" /> Você já deixou seu comentário neste estabelecimento. Agora é só dar as estrelas.</div>
          ) : (
            <>
              <div className="white-box rv-sec" style={{ textAlign: 'left' }}>
                <h3>Conte-nos mais sobre sua experiência</h3>
                <textarea rows={4} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Escreva seu comentário aqui... (mínimo 10 caracteres)" />
                <small className="hint">{comment.trim().length}/500</small>
              </div>
              <div className="rv-tips">
                <b>💡 Dicas para uma boa avaliação:</b>
                <span>• Seja específico sobre o que gostou ou não gostou</span>
                <span>• Mencione a qualidade do atendimento</span>
                <span>• Comente sobre a pontualidade</span>
                <span>• Seja respeitoso em seus comentários</span>
              </div>
            </>
          )}
          <button className="btn block" style={{ marginTop: 14 }} disabled={busy || !rating || (needPro && !proRating)} onClick={submit}>{busy ? 'Enviando...' : 'Enviar Avaliação'}</button>
        </div>
      )}
    </>
  );
};
