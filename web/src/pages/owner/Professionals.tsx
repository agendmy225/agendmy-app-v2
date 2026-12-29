import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Page, StaffGate } from '../../components/StaffGate';
import { Avatar, MI, Sheet, Spinner, toast } from '../../components/ui';
import { PortfolioEditor, ScheduleEditor } from '../../components/ProEditors';
import {
  createInvite, createPro, deletePro, inviteMessage, planLimit, removeAccess, restoreAccess, revokeInvite, updatePro, useBusinessPros, usedSlots, watchInvites,
  saveBusiness, type Invite, type Pro,
} from '../../lib/owner';
import { showsProEarnings, upcomingAppts, type StaffAppt } from '../../lib/staff';
import { friendlyError, ratingText, shortDate } from '../../lib/format';
import { loadCommissions, normalizeRate, ownRate, parsePct, pctText, saveProRate } from '../../lib/commission';
import type { Business } from '../../lib/types';

const useInvites = (businessId: string) => {
  const [inv, setInv] = useState<Invite[]>([]);
  useEffect(() => watchInvites(businessId, setInv), [businessId]);
  return inv;
};

const accessLabel = (p: Pro, inv: Invite[]) =>
  p.appAccess && p.accessUserId ? 'Acessa a agenda' : inv.some((i) => i.professionalId === p.id) ? 'Convite enviado' : 'Sem acesso à agenda';

/** Liga ou desliga, para toda a equipe, a soma dos valores na agenda do profissional. */
const EarningsSwitch = ({ business }: { business: Business }) => {
  const on = showsProEarnings(business);
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    setBusy(true);
    try {
      await saveBusiness(business.id, { showProEarnings: !on });
      toast(on ? 'Os profissionais não veem mais os valores' : 'Os profissionais agora veem os próprios valores');
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="card" style={{ margin: '14px 0 0' }}>
      <div className="toggle-row">
        <span>Profissionais veem os próprios valores</span>
        <button className="switch" role="switch" aria-checked={on} aria-label="Profissionais veem os próprios valores" disabled={busy} onClick={toggle} />
      </div>
      <p style={{ fontSize: 13, color: 'var(--light-text)' }}>
        {on ? 'Cada um vê na agenda a soma em reais dos próprios atendimentos.' : 'A soma em reais não aparece na agenda deles. O preço de cada serviço continua aparecendo.'}
      </p>
    </div>
  );
};

const List = ({ business }: { business: Business }) => {
  const pros = useBusinessPros(business.id);
  const inv = useInvites(business.id);
  const nav = useNavigate();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [spec, setSpec] = useState('');
  const [busy, setBusy] = useState(false);

  const add = async () => {
    if (name.trim().length < 2 || !spec.trim()) return toast('Preencha nome e especialidade.');
    setBusy(true);
    try {
      const ref = await createPro({ businessId: business.id, name: name.trim(), specialty: spec.trim(), bio: '', image: null, instagram: null, portfolioImages: [], portfolioVideo: null });
      nav(`/negocio/profissionais/${ref.id}`);
    } catch (e) {
      toast(friendlyError(e));
      setBusy(false);
    }
  };

  if (pros === null) return <Spinner />;
  const used = usedSlots(pros, inv);
  return (
    <div className="form-page">
      <p style={{ fontSize: 13, color: 'var(--light-text)', marginBottom: 10 }}>
        Acesso à agenda: {used} de {planLimit(business)} vagas do plano usadas.
      </p>
      {!pros.length ? <div className="empty"><h3>Nenhum profissional ainda</h3><p>Cadastre a equipe para os clientes escolherem com quem agendar.</p></div> : (
        <div className="list-box">
          {pros.map((p) => (
            <Link key={p.id} to={`/negocio/profissionais/${p.id}`} className={`list-row${p.active === false ? ' svc-off' : ''}`}>
              <Avatar src={p.image} name={p.name} className="round" />
              <div className="grow">
                <h3>{p.name}</h3>
                <div className="meta">
                  {p.specialty ? <span>{p.specialty}</span> : null}
                  {Number(p.rating) > 0 ? <span className="star">{ratingText(p.rating)}</span> : null}
                  {p.active === false ? <span>Inativo</span> : null}
                </div>
                <div className="meta"><span>{accessLabel(p, inv)}</span></div>
              </div>
              <MI n="chevron-right" className="chev" />
            </Link>
          ))}
        </div>
      )}
      {pros.length ? <EarningsSwitch business={business} /> : null}
      <div className="save-bar"><button className="btn block" onClick={() => setAdding(true)}>+ Novo profissional</button></div>
      {adding ? (
        <Sheet onClose={() => !busy && setAdding(false)} label="Novo profissional">
          <h2>Novo profissional</h2>
          <label className="field"><span>Nome</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="field"><span>Especialidade</span><input value={spec} onChange={(e) => setSpec(e.target.value)} placeholder="Ex.: Cabeleireira" /></label>
          <div className="actions">
            <button className="btn ghost" disabled={busy} onClick={() => setAdding(false)}>Voltar</button>
            <button className="btn" disabled={busy} onClick={add}>{busy ? 'Salvando…' : 'Cadastrar'}</button>
          </div>
        </Sheet>
      ) : null}
    </div>
  );
};

export const Professionals = () => (
  <StaffGate role="owner">
    {({ business }) => <Page title="Gerenciar Profissionais" sub={business.name}><List business={business} /></Page>}
  </StaffGate>
);

type Tab = 'dados' | 'horarios' | 'portfolio' | 'acesso';

const DataForm = ({ pro, business }: { pro: Pro; business: Business & { defaultCommissionRate?: number } }) => {
  const nav = useNavigate();
  const [name, setName] = useState(pro.name || '');
  const [spec, setSpec] = useState(pro.specialty || '');
  const [bio, setBio] = useState(pro.bio || '');
  const [insta, setInsta] = useState(pro.instagram || '');
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState<{ what: 'delete' | 'off'; list: StaffAppt[] } | null>(null);
  const [rate, setRate] = useState('');
  /** undefined: ainda carregando (nao deixa salvar por cima); null: usa a padrao */
  const [rate0, setRate0] = useState<number | null | undefined>(undefined);
  const defaultRate = normalizeRate(business.defaultCommissionRate);

  useEffect(() => {
    let alive = true;
    loadCommissions(business.id, 0).then((c) => {
      if (!alive) return;
      const own = ownRate(c, pro.id);
      setRate0(own);
      setRate(own === null ? '' : pctText(own));
    }).catch(() => { if (alive) toast('Não foi possível carregar a comissão.'); });
    return () => { alive = false; };
  }, [business.id, pro.id]);

  const save = async () => {
    if (name.trim().length < 2 || !spec.trim()) return toast('Nome e especialidade são obrigatórios.');
    const newRate = parsePct(rate);
    if (newRate === undefined) return toast('A comissão precisa ser entre 0% e 100%.');
    setBusy(true);
    try {
      if (rate0 !== undefined && newRate !== rate0) {
        await saveProRate(business.id, defaultRate, pro.id, newRate);
        setRate0(newRate);
      }
      await updatePro(pro.id, { name: name.trim(), specialty: spec.trim(), bio: bio.trim(), instagram: insta.trim() || null });
      toast('Dados salvos');
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  /** Antes de tirar da equipe: quem ja esta marcado com este profissional. */
  const check = async (what: 'delete' | 'off') => {
    setBusy(true);
    try {
      setLeaving({ what, list: await upcomingAppts(business.id, pro.id) });
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  const toggleActive = async (sure = false) => {
    if (pro.active !== false && !sure) return check('off');
    setLeaving(null);
    try {
      await updatePro(pro.id, { active: pro.active === false });
      toast(pro.active === false ? 'Profissional ativado' : 'Profissional desativado');
    } catch (e) {
      toast(friendlyError(e));
    }
  };
  const del = async () => {
    try {
      await deletePro(business.id, pro.id);
      toast('Profissional excluído');
      nav('/negocio/profissionais', { replace: true });
    } catch (e) {
      toast(friendlyError(e));
    }
  };

  return (
    <>
      <label className="field"><span>Nome</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="field"><span>Especialidade</span><input value={spec} onChange={(e) => setSpec(e.target.value)} /></label>
      <label className="field"><span>Sobre (opcional)</span><textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} /></label>
      <label className="field"><span>Instagram (opcional)</span><input value={insta} onChange={(e) => setInsta(e.target.value)} placeholder="@perfil" /></label>
      <label className="field"><span>Comissão deste profissional (%)</span><input inputMode="decimal" value={rate} disabled={rate0 === undefined} onChange={(e) => setRate(e.target.value)} placeholder={defaultRate ? `Padrão: ${pctText(defaultRate)}` : 'Não definida'} /></label>
      <p className="hint" style={{ marginTop: -6 }}>Vazio usa a taxa padrão do estabelecimento. A mudança conta de hoje em diante. Os clientes e a equipe não veem esta porcentagem.</p>
      <div className="card" style={{ margin: '6px 0 0' }}>
        <div className="toggle-row">
          <span>Ativo (aparece para os clientes)</span>
          <button className="switch" role="switch" aria-checked={pro.active !== false} aria-label="Ativo" disabled={busy} onClick={() => toggleActive()} />
        </div>
      </div>
      <button className="btn danger-text" style={{ marginTop: 14 }} disabled={busy} onClick={() => check('delete')}>Excluir profissional</button>
      <div className="save-bar"><button className="btn block" disabled={busy} onClick={save}>{busy ? 'Salvando…' : 'Salvar dados'}</button></div>
      {leaving ? (
        <Sheet onClose={() => setLeaving(null)} label={leaving.what === 'delete' ? 'Excluir profissional' : 'Desativar profissional'}>
          <h2>{leaving.what === 'delete' ? 'Excluir' : 'Desativar'} {pro.name}?</h2>
          {leaving.list.length ? (
            <>
              <p><b>{leaving.list.length === 1 ? 'Ainda tem 1 atendimento marcado' : `Ainda tem ${leaving.list.length} atendimentos marcados`}</b> com {pro.name.split(' ')[0]}. {leaving.what === 'delete'
                ? 'Antes de excluir, passe cada um para outro profissional (toque em Remarcar) ou cancele. O cliente recebe o aviso.'
                : 'Eles continuam na agenda. Se a pessoa não vai atender, passe cada um para outro profissional (toque em Remarcar) ou cancele.'}</p>
              <div className="sessions" style={{ margin: '12px 0' }}>
                {leaving.list.slice(0, 5).map((a) => <div className="session-row" key={a.id}><span>{a.clientName}, {a.serviceName}</span><strong>{shortDate(a.date)}, {a.time}</strong></div>)}
              </div>
              {leaving.list.length > 5 ? <p className="hint">E mais {leaving.list.length - 5}.</p> : null}
              <Link className="btn block" to={`/painel?filtro=marcados&prof=${pro.id}`}>Ver na agenda</Link>
            </>
          ) : <p>{leaving.what === 'delete' ? 'Os agendamentos antigos continuam no histórico. Se a pessoa só saiu por um tempo, prefira desativar.' : 'Deixa de aparecer para os clientes. Você pode ativar de novo quando quiser.'}</p>}
          <div className="actions">
            <button className="btn ghost" onClick={() => setLeaving(null)}>Voltar</button>
            {leaving.what === 'off' ? <button className="btn warn" onClick={() => toggleActive(true)}>{leaving.list.length ? 'Desativar assim mesmo' : 'Desativar'}</button>
              : leaving.list.length ? null : <button className="btn warn" onClick={del}>Excluir</button>}
          </div>
        </Sheet>
      ) : null}
    </>
  );
};

const Access = ({ pro, business, ownerId }: { pro: Pro; business: Business; ownerId: string }) => {
  const inv = useInvites(business.id);
  const pros = useBusinessPros(business.id) || [];
  const mine = inv.find((i) => i.professionalId === pro.id);
  const [busy, setBusy] = useState(false);
  const used = usedSlots(pros, inv);

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast(ok);
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  const send = (code: string) => {
    const text = inviteMessage(pro.name, business.name, code);
    if (navigator.share) navigator.share({ text }).catch(() => undefined);
    else window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };

  if (pro.appAccess && pro.accessUserId) {
    return (
      <div className="card" style={{ margin: 0 }}>
        <h2>Tem acesso à agenda</h2>
        <p style={{ color: 'var(--cafe-2)' }}>{pro.name.split(' ')[0]} vê os próprios horários, confirma, remarca e faz encaixes, pelo app ou pelo site.</p>
        <button className="btn small ghost" style={{ marginTop: 12, color: 'var(--erro)' }} disabled={busy}
          onClick={() => act(() => removeAccess(pro.id), 'Acesso removido')}>Remover acesso</button>
      </div>
    );
  }
  if (mine) {
    return (
      <div className="card" style={{ margin: 0 }}>
        <h2>Convite enviado</h2>
        <p style={{ color: 'var(--cafe-2)' }}>Código de convite:</p>
        <p style={{ fontFamily: 'var(--display)', fontSize: 34, fontWeight: 800, letterSpacing: '0.12em', margin: '4px 0 10px' }}>{mine.code}</p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn small" onClick={() => send(mine.code)}>Enviar convite</button>
          <button className="btn small ghost" style={{ color: 'var(--erro)' }} disabled={busy} onClick={() => act(() => revokeInvite(mine.code), 'Convite cancelado')}>Cancelar convite</button>
        </div>
      </div>
    );
  }
  return (
    <div className="card" style={{ margin: 0 }}>
      {pro.accessUserId ? (
        <div style={{ marginBottom: 18 }}>
          <h2>Acesso desligado</h2>
          <p style={{ color: 'var(--cafe-2)' }}>{pro.name.split(' ')[0]} já tem conta e não vê mais a agenda. Se voltou para a equipe, devolva o acesso: a pessoa entra com o mesmo e-mail e senha.</p>
          <button className="btn small" style={{ marginTop: 12 }} disabled={busy} onClick={() => act(() => restoreAccess(business, pro, used), 'Acesso devolvido')}>Devolver acesso</button>
        </div>
      ) : null}
      <h2>{pro.accessUserId ? 'Ou convide outra conta' : 'Acesso à agenda'}</h2>
      <p style={{ color: 'var(--cafe-2)' }}>Gere um código e mande para {pro.name.split(' ')[0]}. Com ele, a pessoa cria a conta de profissional e passa a ver a própria agenda.</p>
      <p style={{ fontSize: 13, color: 'var(--cafe-2)', marginTop: 6 }}>Vagas usadas: {used} de {planLimit(business)}.</p>
      <button className="btn small" style={{ marginTop: 12 }} disabled={busy}
        onClick={() => act(async () => {
          const code = await createInvite({ business, pro, ownerId, usedSlots: used });
          send(code);
        }, 'Convite criado')}>Gerar código de convite</button>
    </div>
  );
};

/** Link de um profissional que ja foi excluido: avisa em vez de carregar sem fim. */
const Missing = ({ businessId, id }: { businessId: string; id: string }) => {
  const list = useBusinessPros(businessId);
  if (!list || list.some((p) => p.id === id)) return <Spinner />;
  return <div className="empty" style={{ paddingTop: 60 }}><h3>Profissional não encontrado</h3><p>O cadastro foi excluído ou o link está errado.</p></div>;
};

export const ProfessionalDetail = () => {
  const { id = '' } = useParams();
  const [tab, setTab] = useState<Tab>('dados');
  return (
    <StaffGate role="owner">
      {({ business, professionals }, profile) => {
        const pros = professionals as Pro[];
        const pro = pros.find((p) => p.id === id);
        if (!pro) return <Page title="Profissional" back="/negocio/profissionais"><Missing businessId={business.id} id={id} /></Page>;
        return (
          <Page title={pro.name} sub={pro.specialty} back="/negocio/profissionais">
            <div className="seg" role="tablist">
              {([['dados', 'Dados'], ['horarios', 'Horários'], ['portfolio', 'Fotos'], ['acesso', 'Acesso']] as [Tab, string][]).map(([k, l]) => (
                <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>
              ))}
            </div>
            <div className="form-page">
              {tab === 'dados' ? <DataForm key={pro.id} pro={pro} business={business} /> : null}
              {tab === 'horarios' ? <ScheduleEditor key={pro.id} pro={pro} business={business} /> : null}
              {tab === 'portfolio' ? <PortfolioEditor pro={pro} uploaderUid={profile.uid} /> : null}
              {tab === 'acesso' ? <Access pro={pro} business={business} ownerId={profile.uid} /> : null}
            </div>
          </Page>
        );
      }}
    </StaffGate>
  );
};
