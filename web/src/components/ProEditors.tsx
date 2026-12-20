// Editores do profissional usados pelo dono e pelo proprio profissional.
import { useState } from 'react';
import type { Business, Professional } from '../lib/types';
import { saveSchedule, updatePro, type WeekSchedule } from '../lib/owner';
import { checkVideo, pickFile, prepareImage, removeFile, uploadBlob } from '../lib/upload';
import { friendlyError, shortDate } from '../lib/format';
import { todayKey } from '../lib/schedule';
import { useImage } from '../lib/images';
import { Avatar, Img, toast } from './ui';

const WEEK: [string, string][] = [
  ['monday', 'Segunda'], ['tuesday', 'Terça'], ['wednesday', 'Quarta'], ['thursday', 'Quinta'],
  ['friday', 'Sexta'], ['saturday', 'Sábado'], ['sunday', 'Domingo'],
];
interface DayForm { on: boolean; start: string; end: string; breakStart: string; breakEnd: string }

export const ScheduleEditor = ({ pro, business }: { pro: Professional; business: Business }) => {
  const own = pro.schedule && Object.keys(pro.schedule).length > 0;
  const [days, setDays] = useState<Record<string, DayForm>>(() => Object.fromEntries(WEEK.map(([k]) => {
    const wh = business.workingHours?.[k];
    const src = own ? pro.schedule![k] : wh && wh.open !== false && wh.start && wh.end ? { start: wh.start, end: wh.end } : null;
    return [k, src
      ? { on: true, start: src.start, end: src.end, breakStart: (src as { breakStart?: string }).breakStart || '', breakEnd: (src as { breakEnd?: string }).breakEnd || '' }
      : { on: false, start: '09:00', end: '18:00', breakStart: '', breakEnd: '' }];
  })));
  const [blocked, setBlocked] = useState<string[]>(() => [...(pro.blockedDates || [])].sort());
  const [newBlock, setNewBlock] = useState('');
  const [busy, setBusy] = useState(false);
  const upd = (k: string, v: Partial<DayForm>) => setDays((p) => ({ ...p, [k]: { ...p[k], ...v } }));

  const save = async () => {
    const schedule: WeekSchedule = {};
    for (const [k, label] of WEEK) {
      const d = days[k];
      if (!d.on) {
        schedule[k] = null;
        continue;
      }
      if (!d.start || !d.end || d.start >= d.end) return toast(`${label}: o fim precisa ser depois do início.`);
      const hasBreak = d.breakStart || d.breakEnd;
      if (hasBreak && (!d.breakStart || !d.breakEnd || d.breakStart >= d.breakEnd || d.breakStart <= d.start || d.breakEnd >= d.end)) {
        return toast(`${label}: o intervalo precisa ficar dentro do horário, ou deixe vazio.`);
      }
      schedule[k] = { start: d.start, end: d.end, ...(d.breakStart && d.breakEnd ? { breakStart: d.breakStart, breakEnd: d.breakEnd } : {}) };
    }
    setBusy(true);
    try {
      await saveSchedule(pro.id, schedule, blocked.filter((b) => b >= todayKey()));
      toast('Horários salvos');
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {!own ? <p style={{ fontSize: 14, color: 'var(--cafe-2)', marginBottom: 8 }}>Ainda usa o horário do estabelecimento. Ajuste e salve para ter um horário próprio.</p> : null}
      <div className="white-box">
        {WEEK.map(([k, label]) => (
          <div className="hours-row" key={k}>
            <strong>{label}</strong>
            <button className="switch" role="switch" aria-checked={days[k].on} aria-label={`${label}: trabalha`} onClick={() => upd(k, { on: !days[k].on })} />
            {days[k].on ? (
              <>
                <div className="times">
                  das <input type="time" value={days[k].start} onChange={(e) => upd(k, { start: e.target.value })} />
                  às <input type="time" value={days[k].end} onChange={(e) => upd(k, { end: e.target.value })} />
                </div>
                <div className="times">
                  intervalo <input type="time" value={days[k].breakStart} onChange={(e) => upd(k, { breakStart: e.target.value })} />
                  às <input type="time" value={days[k].breakEnd} onChange={(e) => upd(k, { breakEnd: e.target.value })} />
                  {days[k].breakStart || days[k].breakEnd ? <button className="link-btn" style={{ fontSize: 13 }} onClick={() => upd(k, { breakStart: '', breakEnd: '' })}>sem intervalo</button> : null}
                </div>
              </>
            ) : <div className="times">Folga</div>}
          </div>
        ))}
      </div>

      <h2 className="form-title">Datas bloqueadas</h2>
      <p style={{ fontSize: 14, color: 'var(--cafe-2)', marginBottom: 8 }}>Folgas, consultas, viagens... Nesses dias ninguém consegue agendar.</p>
      <div style={{ display: 'flex', gap: 8 }}>
        <input type="date" min={todayKey()} value={newBlock} onChange={(e) => setNewBlock(e.target.value)}
          style={{ flex: 1, height: 46, borderRadius: 12, border: '1.5px solid var(--linha)', padding: '0 10px', fontSize: 16, background: '#fff' }} />
        <button className="btn small" disabled={!newBlock} onClick={() => {
          if (newBlock && !blocked.includes(newBlock)) setBlocked([...blocked, newBlock].sort());
          setNewBlock('');
        }}>Bloquear</button>
      </div>
      <div className="opts" style={{ marginTop: 10 }}>
        {blocked.filter((b) => b >= todayKey()).map((b) => (
          <button key={b} className="chip" onClick={() => setBlocked(blocked.filter((x) => x !== b))} aria-label={`Desbloquear ${shortDate(b)}`}>{shortDate(b)} ✕</button>
        ))}
        {!blocked.filter((b) => b >= todayKey()).length ? <span style={{ fontSize: 14, color: 'var(--cafe-2)' }}>Nenhuma data bloqueada.</span> : null}
      </div>
      <div className="save-bar"><button className="btn block" disabled={busy} onClick={save}>{busy ? 'Salvando…' : 'Salvar horários'}</button></div>
    </>
  );
};

const MAX_PHOTOS = 7;
const VideoPreview = ({ src }: { src: string }) => {
  const url = useImage(src);
  return url ? <video className="video" src={url} controls playsInline preload="metadata" /> : null;
};

/** Foto, portfolio e video. uploaderUid: pasta no Storage (igual ao app: uid de quem envia). */
/** Troca a foto do profissional (mesmo caminho do app). */
export const changeProPhoto = async (pro: Professional, uploaderUid: string) => {
  const f = await pickFile('image/*');
  if (!f) return false;
  const blob = await prepareImage(f, { maxW: 600, maxH: 600, crop: 1 });
  const { url } = await uploadBlob(`professional_images/${uploaderUid}/perfil_${Date.now()}.jpg`, blob, 'image/jpeg');
  await updatePro(pro.id, { image: url });
  return true;
};

export const PortfolioEditor = ({ pro, uploaderUid, hidePhoto }: { pro: Professional; uploaderUid: string; hidePhoto?: boolean }) => {
  const [busy, setBusy] = useState<string | null>(null);
  const photos = (pro.portfolioImages || []).filter(Boolean);
  const base = `professional_images/${uploaderUid}`;

  const run = async (k: string, fn: () => Promise<void>, ok: string) => {
    setBusy(k);
    try {
      await fn();
      toast(ok);
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(null);
    }
  };

  const changePhoto = async () => {
    const f = await pickFile('image/*');
    if (!f) return;
    await run('photo', async () => {
      const blob = await prepareImage(f, { maxW: 600, maxH: 600, crop: 1 });
      const { url } = await uploadBlob(`${base}/perfil_${Date.now()}.jpg`, blob, 'image/jpeg');
      await updatePro(pro.id, { image: url });
    }, 'Foto atualizada');
  };
  const addPhoto = async () => {
    if (photos.length >= MAX_PHOTOS) return toast(`Limite de ${MAX_PHOTOS} fotos.`);
    const f = await pickFile('image/*');
    if (!f) return;
    await run('port', async () => {
      const blob = await prepareImage(f, { maxW: 1600, maxH: 1600 });
      const { url } = await uploadBlob(`${base}/portfolio_${Date.now()}.jpg`, blob, 'image/jpeg');
      await updatePro(pro.id, { portfolioImages: [...photos, url] });
    }, 'Foto adicionada');
  };
  const removePhoto = (u: string) => run('port', async () => {
    await updatePro(pro.id, { portfolioImages: photos.filter((x) => x !== u) });
    await removeFile(u);
  }, 'Foto removida');
  const setVideo = async () => {
    const f = await pickFile('video/*');
    if (!f) return;
    await run('video', async () => {
      await checkVideo(f);
      const { url } = await uploadBlob(`${base}/video_${Date.now()}.mp4`, f, f.type || 'video/mp4');
      const old = pro.portfolioVideo;
      await updatePro(pro.id, { portfolioVideo: url });
      await removeFile(old);
    }, 'Vídeo salvo');
  };
  const removeVideo = () => run('video', async () => {
    const old = pro.portfolioVideo;
    await updatePro(pro.id, { portfolioVideo: null });
    await removeFile(old);
  }, 'Vídeo removido');

  return (
    <>
      {hidePhoto ? null : <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
        <Avatar src={pro.image} name={pro.name} className="lg round" />
        <div>
          <button className="btn small ghost" disabled={!!busy} onClick={changePhoto}>{busy === 'photo' ? 'Enviando…' : 'Trocar foto'}</button>
          <p style={{ fontSize: 13, color: 'var(--cafe-2)', marginTop: 6 }}>Aparece na página do estabelecimento.</p>
        </div>
      </div>}
      <h2 className="form-title">Portfólio ({photos.length} de {MAX_PHOTOS})</h2>
      <div className="thumbs">
        {photos.map((u) => (
          <div className="thumb" key={u}>
            <Img src={u} />
            <button className="rm" aria-label="Remover foto" disabled={!!busy} onClick={() => removePhoto(u)}>✕</button>
          </div>
        ))}
        {photos.length < MAX_PHOTOS ? <button className="thumb add" disabled={!!busy} onClick={addPhoto}>{busy === 'port' ? 'Enviando…' : '+ Adicionar foto'}</button> : null}
      </div>
      <h2 className="form-title">Vídeo (até 20 segundos)</h2>
      {pro.portfolioVideo ? <VideoPreview src={pro.portfolioVideo} /> : null}
      <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
        <button className="btn small ghost" disabled={!!busy} onClick={setVideo}>{busy === 'video' ? 'Enviando…' : pro.portfolioVideo ? 'Trocar vídeo' : 'Adicionar vídeo'}</button>
        {pro.portfolioVideo ? <button className="btn small ghost" style={{ color: 'var(--erro)' }} disabled={!!busy} onClick={removeVideo}>Remover</button> : null}
      </div>
    </>
  );
};
