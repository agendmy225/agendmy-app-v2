// Convite para ativar as notificacoes (confirmacao, lembrete, remarcacao).
import { useEffect, useState } from 'react';
import { useAuth } from '../auth';
import { enablePush, pushState, type PushState } from '../lib/push';
import { friendlyError } from '../lib/format';
import { useInstall } from './InstallBanner';
import { IconIosShare } from './icons';

export const usePushState = () => {
  const [st, setSt] = useState<PushState | null>(null);
  useEffect(() => {
    let alive = true;
    pushState().then((s) => alive && setSt(s));
    return () => {
      alive = false;
    };
  }, []);
  return [st, setSt] as const;
};

/** compact: versao curta para o topo de Agendamentos (some quando nao ha o que fazer). */
export const PushCard = ({ compact = false }: { compact?: boolean }) => {
  const { user } = useAuth();
  const [st, setSt] = usePushState();
  const { canPrompt, prompt } = useInstall();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!user || st === null || st === 'off' || st === 'unsupported') return null;
  if (compact && (st === 'granted' || st === 'denied')) return null;

  const activate = async () => {
    setBusy(true);
    setErr(null);
    try {
      setSt(await enablePush(user.uid));
    } catch (e) {
      setErr(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card push-card" style={compact ? { marginTop: 12 } : undefined}>
      <h2>{st === 'granted' ? 'Notificações ativadas' : 'Receba os avisos no celular'}</h2>
      {st === 'granted' ? (
        <p>Você vai receber a confirmação, os lembretes e qualquer mudança de horário neste aparelho.</p>
      ) : st === 'denied' ? (
        <p>As notificações estão bloqueadas para este site. Libere nas configurações do navegador (cadeado ao lado do endereço → Notificações → Permitir).</p>
      ) : st === 'ios-install' ? (
        <>
          <p>No iPhone, os avisos chegam pelo AgendMy instalado na tela de início:</p>
          <ol className="steps-list">
            <li>Toque em <IconIosShare className="ios-share" /> <strong>Compartilhar</strong>, no Safari.</li>
            <li>Escolha <strong>Adicionar à Tela de Início</strong>.</li>
            <li>Abra o AgendMy pelo ícone, entre na conta e toque em <strong>Ativar notificações</strong>.</li>
          </ol>
        </>
      ) : (
        <>
          <p>Avisamos quando o estabelecimento confirmar ou mudar o horário, e lembramos antes do atendimento.</p>
          <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
            <button className="btn small" disabled={busy} onClick={activate}>{busy ? 'Ativando…' : 'Ativar notificações'}</button>
            {canPrompt && !compact ? <button className="btn small ghost" onClick={prompt}>Instalar o AgendMy</button> : null}
          </div>
        </>
      )}
      {err ? <p className="form-error" style={{ marginTop: 10, marginBottom: 0 }}>{err}</p> : null}
    </div>
  );
};
