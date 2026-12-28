// Profissional sem estabelecimento (ou com o acesso desligado): entra com um codigo de convite novo.
import { useState } from 'react';
import { useAuth } from '../auth';
import { friendlyError } from '../lib/format';
import { useLeave } from '../lib/leave';
import { MI, toast } from './ui';

export const NoBusiness = ({ off }: { off: boolean }) => {
  const { joinWithCode } = useAuth();
  const leave = useLeave();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const join = async () => {
    if (code.trim().length < 4) return toast('Digite o código de convite.');
    setBusy(true);
    try {
      await joinWithCode(code);
      toast('Pronto! Você já tem acesso à agenda.');
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="empty" style={{ paddingTop: 80 }}>
      <MI n="lock" size={48} color="var(--light-text)" />
      <h3 style={{ marginTop: 12 }}>{off ? 'Acesso à agenda desativado' : 'Você não está ligado a um estabelecimento'}</h3>
      <p>{off ? 'O estabelecimento desligou o seu acesso. Peça ao responsável para devolver, ou use um código de convite novo.' : 'Peça um código de convite ao estabelecimento e digite aqui.'}</p>
      <label className="field" style={{ margin: '18px auto 0', maxWidth: 280, textAlign: 'left' }}><span>Código de convite</span>
        <input value={code} maxLength={8} autoCapitalize="characters" placeholder="Ex.: K7M2PQ" onChange={(e) => setCode(e.target.value.toUpperCase())} />
      </label>
      <button className="btn" disabled={busy} onClick={join}>{busy ? 'Entrando…' : 'Usar código'}</button>
      <button className="link-btn" style={{ display: 'block', margin: '18px auto 0' }} onClick={leave}>Sair da conta</button>
    </div>
  );
};
