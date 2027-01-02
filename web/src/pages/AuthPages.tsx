// Login e cadastro: mesmo visual das telas do app.
import { lazy, Suspense, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth';
import { EMAIL_ERROR, fakeTeamName, friendlyError, PASSWORD_ERROR, PHONE_ERROR, TEAM_NAME_ERROR, validEmail, validPassword, validPhone } from '../lib/format';
import { BackButton, MI, Sheet, Spinner } from '../components/ui';

// abre por cima do cadastro: a pessoa le sem perder o que ja digitou
const TermsText = lazy(() => import('./Legal').then((m) => ({ default: m.TermsText })));
const PrivacyText = lazy(() => import('./Legal').then((m) => ({ default: m.PrivacyText })));

const useBack = () => {
  const [params] = useSearchParams();
  const v = params.get('volta') || '/';
  // so volta para dentro do site, mesmo que o link venha com barra invertida ou tab
  return /^\/(?![/\\])[^\\\s]*$/.test(v) ? v : '/';
};

const Pass = ({ value, onChange, auto }: { value: string; onChange: (v: string) => void; auto: string }) => {
  const [show, setShow] = useState(false);
  return (
    <div className="auth-pass">
      <input type={show ? 'text' : 'password'} autoComplete={auto} required value={value} onChange={(e) => onChange(e.target.value)} placeholder="Digite sua senha" />
      <button type="button" onClick={() => setShow(!show)}>{show ? 'OCULTAR' : 'MOSTRAR'}</button>
    </div>
  );
};

type LoginKind = 'owner' | 'client' | 'professional';
const KIND_LABEL: Record<LoginKind, string> = { owner: 'PROPRIETÁRIO', client: 'CLIENTE', professional: 'PROFISSIONAL' };
const KIND_PARAM: Record<LoginKind, string> = { owner: 'proprietario', client: 'cliente', professional: 'profissional' };
const fromParam = (v: string | null): LoginKind | null =>
  v === 'proprietario' || v === 'estabelecimento' ? 'owner' : v === 'cliente' ? 'client' : v === 'profissional' ? 'professional' : null;

const WELCOME_OPTS: [LoginKind, string, string, string][] = [
  ['client', 'event', 'Sou cliente', 'Quero agendar um horário'],
  ['owner', 'storefront', 'Sou proprietário', 'Tenho um estabelecimento'],
  ['professional', 'work', 'Sou profissional', 'Atendo em um estabelecimento'],
];

/** Tela de escolha do tipo de conta. A seta sai para uma tela que abre sem login. */
const Welcome = ({ onPick, exit, back }: { onPick: (k: LoginKind) => void; exit: string; back: string }) => (
  <div className="auth welcome">
    <Link className="top-back" to={exit} replace aria-label="Voltar"><MI n="arrow-back" /></Link>
    <div className="auth-head">
      <div className="auth-logo">Agend<b>My</b></div>
      <p>Agende seu horário em poucos toques</p>
    </div>
    <h1>Como você quer entrar?</h1>
    <div className="welcome-opts">
      {WELCOME_OPTS.map(([k, icon, title, sub]) => (
        <button key={k} className={`welcome-opt${k === 'client' ? ' main' : ''}`} onClick={() => onPick(k)}>
          <span className="ic"><MI n={icon} /></span>
          <span className="tx"><b>{title}</b><small>{sub}</small></span>
          <MI n="chevron-right" />
        </button>
      ))}
    </div>
    <div className="welcome-foot">
      <Link to={`/cadastro?volta=${encodeURIComponent(back)}`}>Ainda não tem conta? <b>Cadastre-se</b></Link>
      <Link className="see" to="/" replace>Ver estabelecimentos sem entrar</Link>
    </div>
  </div>
);

export const Login = () => {
  const { login, resetPassword } = useAuth();
  const nav = useNavigate();
  const back = useBack();
  const [params, setParams] = useSearchParams();
  const kind = fromParam(params.get('tipo'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!kind) {
    return <Welcome exit={/^\/(e\/|explorar|conta|agendamentos)/.test(back) ? back : '/'} back={back} onPick={(k) => { const p = new URLSearchParams(params); p.set('tipo', KIND_PARAM[k]); setParams(p); }} />;
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!email.trim() || !password) return setErr('Por favor, preencha e-mail e senha.');
    setBusy(true);
    try {
      const p = await login(email, password, { remember, type: kind });
      const staff = p.userType === 'owner' || p.userType === 'professional';
      nav(staff && (back === '/' || back === '/agendamentos' || back === '/conta') ? (p.userType === 'owner' ? '/' : '/painel') : back, { replace: true });
    } catch (x) {
      setErr(friendlyError(x));
    } finally {
      setBusy(false);
    }
  };

  const forgot = async () => {
    setErr(null);
    setInfo(null);
    if (!email.trim()) return setErr('Digite seu e-mail acima e toque de novo em “Esqueci minha senha”.');
    try {
      await resetPassword(email);
      setInfo('Enviamos um link para redefinir a senha no seu e-mail.');
    } catch (x) {
      setErr(friendlyError(x));
    }
  };

  return (
    <div className="auth">
      <button className="top-back" aria-label="Voltar" onClick={() => { const p = new URLSearchParams(params); p.delete('tipo'); setParams(p); }}>
        <span className="mi">arrow_back</span>
      </button>
      <div className="auth-head" style={{ marginTop: 20 }}>
        <div className="auth-logo">Agend<b>My</b></div>
        <div className="auth-type">{KIND_LABEL[kind]}</div>
        <div className="auth-welcome">BEM-VINDO!</div>
        <div className="auth-sub">Já está cadastrado? Faça o login aqui.</div>
      </div>
      <form className="auth-form" onSubmit={submit}>
        <div className="auth-field">
          <label>E-MAIL</label>
          <input type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Digite seu e-mail" />
        </div>
        <div className="auth-field">
          <label>SENHA</label>
          <Pass value={password} onChange={setPassword} auto="current-password" />
        </div>
        <label className="remember">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          <span className="box">{remember ? '✓' : ''}</span>Lembrar-me
        </label>
        {err ? <div className="auth-err">{err}</div> : null}
        {info ? <div className="auth-ok">{info}</div> : null}
        <button className="auth-btn" disabled={busy}>{busy ? 'ENTRANDO…' : 'ENTRAR'}</button>
        <Link className="auth-link" to={`/cadastro?tipo=${kind === 'owner' ? 'estabelecimento' : KIND_PARAM[kind]}&volta=${encodeURIComponent(back)}`} replace>Cadastrar agora!</Link>
        <button type="button" className="auth-link sm" onClick={forgot}>Esqueci minha senha</button>
      </form>
      <div className="auth-foot">AGENDMY</div>
    </div>
  );
};

type Kind = 'client' | 'owner' | 'professional';
const KINDS: [Kind, string][] = [['client', 'CLIENTE'], ['owner', 'PROPRIETÁRIO'], ['professional', 'PROFISSIONAL']];

export const Signup = () => {
  const { signup } = useAuth();
  const nav = useNavigate();
  const back = useBack();
  const [params] = useSearchParams();
  const [kind, setKind] = useState<Kind>(() => {
    const t = params.get('tipo');
    return t === 'estabelecimento' || t === 'proprietario' ? 'owner' : t === 'profissional' ? 'professional' : 'client';
  });
  const [name, setName] = useState('');
  const [est, setEst] = useState('');
  const [code, setCode] = useState(() => (params.get('codigo') || '').toUpperCase());
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [reading, setReading] = useState<'terms' | 'privacy' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (name.trim().length < 2) return setErr('Digite seu nome.');
    if (kind === 'owner' && est.trim().length < 2) return setErr('Digite o nome do estabelecimento.');
    if (fakeTeamName(name) || (kind === 'owner' && fakeTeamName(est))) return setErr(TEAM_NAME_ERROR);
    if (kind === 'professional' && code.trim().length < 4) return setErr('Digite o código de convite que o estabelecimento te passou.');
    if (kind === 'client' ? phone.trim() && !validPhone(phone) : !validPhone(phone)) return setErr(PHONE_ERROR);
    if (!validEmail(email)) return setErr(EMAIL_ERROR);
    if (!validPassword(password)) return setErr(PASSWORD_ERROR);
    if (!accepted) return setErr('Para criar a conta, marque que você tem 18 anos ou mais e aceita os Termos de Uso.');
    setBusy(true);
    try {
      await signup(name, email, password, phone, kind, { establishmentName: est, inviteCode: code });
      if (kind === 'owner') nav('/negocio?novo=1', { replace: true });
      else if (kind === 'professional') nav('/painel', { replace: true });
      else nav(back, { replace: true });
    } catch (x) {
      const used = kind === 'professional' && (x as { code?: string })?.code === 'auth/email-already-in-use';
      setErr(used ? 'Já existe uma conta com esse e-mail. Se ela é sua conta de profissional, entre nela e digite o código do convite lá dentro.' : friendlyError(x));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <BackButton className="top-back" />
      <div className="auth-head" style={{ marginTop: 10 }}>
        <div className="auth-logo">Agend<b>My</b></div>
        <div className="auth-welcome" style={{ fontSize: 24 }}>CRIAR CONTA</div>
        <div className="auth-sub">Use no celular ou no computador.</div>
      </div>
      <div className="type-tabs" role="radiogroup" aria-label="Tipo de conta">
        {KINDS.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={kind === k} aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</button>)}
      </div>
      <form className="auth-form" style={{ marginTop: 24 }} onSubmit={submit}>
        {kind === 'professional' ? (
          <div className="auth-field"><label>CÓDIGO DE CONVITE</label>
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Ex.: K7M2PQ" maxLength={8} autoCapitalize="characters" />
          </div>
        ) : null}
        {kind === 'owner' ? (
          <div className="auth-field"><label>NOME DO ESTABELECIMENTO</label>
            <input value={est} onChange={(e) => setEst(e.target.value)} placeholder="Ex.: Studio Bella Hair" />
          </div>
        ) : null}
        <div className="auth-field"><label>NOME</label>
          <input autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Digite seu nome" />
        </div>
        <div className="auth-field"><label>CELULAR {kind === 'client' ? '(OPCIONAL)' : ''}</label>
          <input type="tel" autoComplete="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(16) 99999-9999" />
        </div>
        <div className="auth-field"><label>E-MAIL</label>
          <input type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Digite seu e-mail" />
        </div>
        <div className="auth-field"><label>SENHA</label><Pass value={password} onChange={setPassword} auto="new-password" /></div>
        <div className="accept">
          <label className="remember">
            <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} aria-label="Tenho 18 anos ou mais, aceito os Termos de Uso e li a Política de Privacidade" />
            <span className="box">{accepted ? '✓' : ''}</span>
          </label>
          <span>Tenho 18 anos ou mais, aceito os <button type="button" onClick={() => setReading('terms')}>Termos de Uso</button> e li a <button type="button" onClick={() => setReading('privacy')}>Política de Privacidade</button>.</span>
        </div>
        {err ? <div className="auth-err">{err}</div> : null}
        <button className="auth-btn" disabled={busy}>{busy ? 'CRIANDO…' : 'CADASTRAR'}</button>
        <Link className="auth-link" to={`/entrar?volta=${encodeURIComponent(back)}`} replace>Já tenho conta</Link>
      </form>
      {reading ? (
        <Sheet onClose={() => setReading(null)} label={reading === 'terms' ? 'Termos de Uso' : 'Política de Privacidade'}>
          <h2>{reading === 'terms' ? 'Termos de Uso' : 'Política de Privacidade'}</h2>
          <Suspense fallback={<Spinner />}>{reading === 'terms' ? <TermsText /> : <PrivacyText />}</Suspense>
        </Sheet>
      ) : null}
      <div className="auth-foot">AGENDMY</div>
    </div>
  );
};
