// Editores do profissional usados pelo dono e pelo proprio profissional.
import { useState } from 'react';
import type { Business, Professional } from '../lib/types';
import { saveSchedule, updatePro, type WeekSchedule } from '../lib/owner';
import { checkVideo, pickFile, pickFiles, prepareImage, removeFile, uploadBlob } from '../lib/upload';
import { cleanInstagram, friendlyError, shortDate } from '../lib/format';
import { todayKey } from '../lib/schedule';
import { useImage } from '../lib/images';
import { outsideHours, upcomingAppts, type StaffAppt } from '../lib/staff';
import { ConflictSheet } from './Conflicts';
import { Avatar, Img, MI, Sheet, toast } from './ui';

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
  const [brk, setBrk] = useState<Record<string, boolean>>({}); // dias com o campo de intervalo aberto
  const [busy, setBusy] = useState(false);
  const [conflicts, setConflicts] = useState<StaffAppt[] | null>(null);
  const upd = (k: string, v: Partial<DayForm>) => setDays((p) => ({ ...p, [k]: { ...p[k], ...v } }));

  // copia o horario de um dia para os outros dias em que trabalha
  const copyFrom = (k: string) => {
    const { on: _on, ...h } = days[k];
    setDays((p) => Object.fromEntries(WEEK.map(([x]) => [x, p[x].on ? { ...p[x], ...h } : p[x]])));
    toast('Horário copiado para os outros dias. Toque em Salvar.');
  };
  const firstOn = WEEK.find(([k]) => days[k].on)?.[0];
  const onCount = WEEK.filter(([k]) => days[k].on).length;

  const save = async (sure = false) => {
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
      if (!sure) {
        const wh = business.workingHours;
        const hit = (await upcomingAppts(business.id, pro.id)).filter((a) => outsideHours(a, { schedule, blockedDates: blocked }, wh) && !outsideHours(a, pro, wh));
        if (hit.length) return setConflicts(hit);
      }
      setConflicts(null);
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
                {!days[k].breakStart && !days[k].breakEnd && !brk[k] ? (
                  <div className="times">
                    <button className="link-btn" onClick={() => setBrk({ ...brk, [k]: true })}>+ Intervalo</button>
                    {k === firstOn && onCount > 1 ? <button className="link-btn" onClick={() => copyFrom(k)}>Repetir nos outros dias</button> : null}
                  </div>
                ) : <div className="times">
                  intervalo <input type="time" value={days[k].breakStart} onChange={(e) => upd(k, { breakStart: e.target.value })} />
                  às <input type="time" value={days[k].breakEnd} onChange={(e) => upd(k, { breakEnd: e.target.value })} />
                  <button className="link-btn" onClick={() => { upd(k, { breakStart: '', breakEnd: '' }); setBrk({ ...brk, [k]: false }); }}>Sem intervalo</button>
                  {k === firstOn && onCount > 1 ? <button className="link-btn" onClick={() => copyFrom(k)}>Repetir nos outros dias</button> : null}
                </div>}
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
      <div className="save-bar"><button className="btn block" disabled={busy} onClick={() => save()}>{busy ? 'Salvando…' : 'Salvar horários'}</button></div>
      {conflicts ? <ConflictSheet list={conflicts} busy={busy} onBack={() => setConflicts(null)} onSave={() => save(true)} /> : null}
    </>
  );
};

const MAX_BIO = 500;
/** Texto de apresentacao e Instagram, editados pelo proprio profissional. */
export const AboutEditor = ({ pro, onDone }: { pro: Professional; onDone: () => void }) => {
  const [bio, setBio] = useState(pro.bio || '');
  const [insta, setInsta] = useState(pro.instagram || '');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const instagram = cleanInstagram(insta);
    if (instagram === undefined) return toast('Confira o Instagram: use só o nome do perfil, como @seuperfil.');
    if (bio.trim().length > MAX_BIO) return toast(`A apresentação pode ter até ${MAX_BIO} letras.`);
    setBusy(true);
    try {
      await updatePro(pro.id, { bio: bio.trim(), instagram });
      toast('Apresentação salva');
      onDone();
    } catch (e) {
      toast(friendlyError(e));
      setBusy(false);
    }
  };
  return (
    <>
      <p className="hint"><MI n="storefront" size={16} />Os clientes veem na sua galeria, na página do estabelecimento.</p>
      <label className="field"><span>Apresentação</span>
        <textarea rows={5} maxLength={MAX_BIO} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Conte sua experiência e o que você faz de melhor" />
        <small className="count">{bio.length} de {MAX_BIO}</small>
      </label>
      <label className="field"><span>Instagram</span>
        <input value={insta} onChange={(e) => setInsta(e.target.value)} placeholder="@seuperfil" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      </label>
      <button className="btn block" disabled={busy} onClick={save}>{busy ? 'Salvando…' : 'Salvar'}</button>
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
  const [ask, setAsk] = useState<string | null>(null); // foto esperando confirmacao para remover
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
    const picked = await pickFiles('image/*');
    if (!picked.length) return;
    const files = picked.slice(0, MAX_PHOTOS - photos.length);
    await run('port', async () => {
      let saved = photos;
      for (const [i, f] of files.entries()) {
        const blob = await prepareImage(f, { maxW: 1600, maxH: 1600 });
        const { url } = await uploadBlob(`${base}/portfolio_${Date.now()}_${i}.jpg`, blob, 'image/jpeg');
        saved = [...saved, url];
        // grava a cada foto: se a internet cair no meio, as que ja subiram ficam
        await updatePro(pro.id, { portfolioImages: saved });
      }
    }, picked.length > files.length ? `Limite de ${MAX_PHOTOS} fotos: ${files.length === 1 ? 'entrou 1' : `entraram ${files.length}`}.` : files.length > 1 ? `${files.length} fotos adicionadas` : 'Foto adicionada');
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
      <h2 className="form-title">Fotos ({photos.length} de {MAX_PHOTOS})</h2>
      <p className="hint"><MI n="storefront" size={16} />Aparecem na galeria do profissional, na página do estabelecimento.</p>
      <div className="thumbs">
        {photos.map((u) => (
          <div className="thumb" key={u}>
            <Img src={u} />
            <button className="rm" aria-label="Remover foto" disabled={!!busy} onClick={() => setAsk(u)}>✕</button>
          </div>
        ))}
        {photos.length < MAX_PHOTOS ? <button className="thumb add" disabled={!!busy} onClick={addPhoto}>{busy === 'port' ? 'Enviando…' : '+ Adicionar fotos'}</button> : null}
      </div>
      <h2 className="form-title">Vídeo (até 20 segundos)</h2>
      {pro.portfolioVideo ? <VideoPreview src={pro.portfolioVideo} /> : null}
      <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
        <button className="btn small ghost" disabled={!!busy} onClick={setVideo}>{busy === 'video' ? 'Enviando…' : pro.portfolioVideo ? 'Trocar vídeo' : 'Adicionar vídeo'}</button>
        {pro.portfolioVideo ? <button className="btn small ghost" style={{ color: 'var(--erro)' }} disabled={!!busy} onClick={removeVideo}>Remover</button> : null}
      </div>
      {ask ? (
        <Sheet onClose={() => setAsk(null)} label="Remover foto">
          <h2>Remover esta foto?</h2>
          <div className="ask-photo"><Img src={ask} /></div>
          <p style={{ textAlign: 'center', fontSize: 14 }}>Ela sai da galeria do profissional na página do estabelecimento.</p>
          <div className="actions">
            <button className="btn ghost" onClick={() => setAsk(null)}>Voltar</button>
            <button className="btn warn" onClick={() => { const u = ask; setAsk(null); removePhoto(u); }}>Remover</button>
          </div>
        </Sheet>
      ) : null}
    </>
  );
};
