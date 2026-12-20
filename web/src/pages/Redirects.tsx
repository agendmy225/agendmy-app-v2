// Links antigos e links de profissional.
import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { Spinner } from '../components/ui';

/** /p/ID (e /professional/ID): abre o estabelecimento com o perfil do profissional. */
export const ProfessionalLink = () => {
  const { id = '' } = useParams();
  const [to, setTo] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    getDoc(doc(db, 'professionals', id))
      .then((s) => setTo(s.exists() && s.get('businessId') ? `/e/${s.get('businessId')}?prof=${id}` : null))
      .catch(() => setTo(null));
  }, [id]);
  if (to === undefined) return <Spinner />;
  if (to === null) {
    return (
      <div className="empty" style={{ paddingTop: 80 }}>
        <h3>Profissional não encontrado</h3>
        <p>O link pode estar errado ou o perfil foi removido.</p>
        <Link to="/" className="btn">Ver estabelecimentos</Link>
      </div>
    );
  }
  return <Navigate to={to} replace />;
};

export const LegacyBusiness = () => {
  const { id = '' } = useParams();
  return <Navigate to={`/e/${id}`} replace />;
};

/** Volta do "Esqueci a senha" do aplicativo. */
export const PasswordReset = () => (
  <div className="done">
    <div className="check">✓</div>
    <h1>Senha alterada</h1>
    <p>Agora é só entrar com a nova senha, no aplicativo ou aqui no site.</p>
    <Link to="/entrar" className="btn block" style={{ marginTop: 24 }}>Entrar no site</Link>
  </div>
);
