// Protege contra a tela em branco: sem internet, ou logo depois de uma publicacao, o arquivo da
// tela pode nao carregar. Na versao nova o site recarrega sozinho; sem internet, mostra um aviso.
import { Component, type ReactNode } from 'react';
import { Spinner } from './ui';

const KEY = 'agendmy.recarregou';
let reloading = false;

/** Os arquivos da versao antiga sairam do ar: recarrega uma vez para pegar a nova. */
export const reloadOnNewVersion = () => {
  window.addEventListener('vite:preloadError', () => {
    if (reloading || !navigator.onLine) return;
    try {
      // no maximo uma vez por minuto, para nunca ficar recarregando sem parar
      if (Date.now() - Number(sessionStorage.getItem(KEY) || 0) < 60000) return;
      sessionStorage.setItem(KEY, String(Date.now()));
    } catch {
      return;
    }
    reloading = true;
    window.location.reload();
  });
};

interface Props { children: ReactNode; /** muda de tela: tenta de novo */ resetKey?: string; /** no lugar do aviso */ fallback?: ReactNode }

export class LoadGuard extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidUpdate(prev: Props) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    if (reloading) return <Spinner />;
    if (this.props.fallback !== undefined) return this.props.fallback;
    return (
      <div className="empty" style={{ paddingTop: 80 }}>
        <h3>Não foi possível abrir esta tela</h3>
        <p>Confira a internet e tente de novo.</p>
        <button className="btn" onClick={() => window.location.reload()}>Tentar de novo</button>
      </div>
    );
  }
}
