import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { lazy, Suspense, useEffect, type ComponentType } from 'react';
import { AuthProvider, isStaff, useAuth } from './auth';
import { Spinner, ToastHost } from './components/ui';
import { HomeProvider } from './lib/home';
import { Home } from './pages/Home';
import { BusinessPage } from './pages/BusinessPage';
import { LoadGuard } from './components/LoadGuard';
import { TabBar } from './components/TabBar';
import { ManageBar } from './components/ManageBar';
import { useManaged } from './lib/adminView';
import { scrollToTop } from './lib/scroll';

// Telas carregadas so quando abertas (o site abre mais rapido).
const named = (load: () => Promise<unknown>, name: string) =>
  lazy(() => load().then((m) => ({ default: (m as Record<string, ComponentType>)[name] })));
const Explore = named(() => import('./pages/Explore'), 'Explore');
const Booking = named(() => import('./pages/Booking'), 'Booking');
const Appointments = named(() => import('./pages/Appointments'), 'Appointments');
const Account = named(() => import('./pages/Account'), 'Account');
const Login = named(() => import('./pages/AuthPages'), 'Login');
const Signup = named(() => import('./pages/AuthPages'), 'Signup');
const LegacyBusiness = named(() => import('./pages/Redirects'), 'LegacyBusiness');
const PasswordReset = named(() => import('./pages/Redirects'), 'PasswordReset');
const ProfessionalLink = named(() => import('./pages/Redirects'), 'ProfessionalLink');
const Panel = named(() => import('./pages/Panel'), 'Panel');
const MyArea = named(() => import('./pages/MyArea'), 'MyArea');
const MyHours = named(() => import('./pages/MyArea'), 'MyHours');
const BusinessMenu = named(() => import('./pages/owner/BusinessMenu'), 'BusinessMenu');
const BusinessConfig = named(() => import('./pages/owner/BusinessMenu'), 'BusinessConfig');
const BusinessData = named(() => import('./pages/owner/BusinessData'), 'BusinessData');
const BusinessHours = named(() => import('./pages/owner/BusinessHours'), 'BusinessHours');
const BusinessPhotos = named(() => import('./pages/owner/BusinessPhotos'), 'BusinessPhotos');
const Services = named(() => import('./pages/owner/Services'), 'Services');
const Professionals = named(() => import('./pages/owner/Professionals'), 'Professionals');
const ProfessionalDetail = named(() => import('./pages/owner/Professionals'), 'ProfessionalDetail');
const HomeService = named(() => import('./pages/owner/HomeService'), 'HomeService');
const PetTransport = named(() => import('./pages/owner/PetTransport'), 'PetTransport');
const Preferences = named(() => import('./pages/owner/Preferences'), 'Preferences');
const Dashboard = named(() => import('./pages/owner/Dashboard'), 'Dashboard');
const Reviews = named(() => import('./pages/owner/Reviews'), 'Reviews');
const Reports = named(() => import('./pages/owner/Reports'), 'Reports');
const ChatList = named(() => import('./pages/Chat'), 'ChatList');
const ChatRoom = named(() => import('./pages/Chat'), 'ChatRoom');
const Subscription = named(() => import('./pages/owner/Subscription'), 'Subscription');
const AdminPanel = named(() => import('./pages/admin/Admin'), 'AdminPanel');
const AdminEstablishments = named(() => import('./pages/admin/Admin'), 'AdminEstablishments');
const AdminOverdue = named(() => import('./pages/admin/Admin'), 'AdminOverdue');
const AdminUsers = named(() => import('./pages/admin/Admin'), 'AdminUsers');
const AdminAnalytics = named(() => import('./pages/admin/Admin'), 'AdminAnalytics');
const AdminReviews = named(() => import('./pages/admin/Admin'), 'AdminReviews');
const AdminCategories = named(() => import('./pages/admin/Admin'), 'AdminCategories');
const AdminNotices = named(() => import('./pages/admin/Admin'), 'AdminNotices');
const AdminBanners = named(() => import('./pages/admin/Admin'), 'AdminBanners');
const AdminSeals = named(() => import('./pages/admin/Admin'), 'AdminSeals');
const AdminBusiness = named(() => import('./pages/admin/AdminAccess'), 'AdminBusiness');
const AdminUser = named(() => import('./pages/admin/AdminAccess'), 'AdminUserPage');
const AdminSupport = named(() => import('./pages/admin/AdminAccess'), 'AdminSupport');
const EditProfile = named(() => import('./pages/Profile'), 'EditProfile');
const Support = named(() => import('./pages/Profile'), 'Support');
const Favorites = named(() => import('./pages/Favorites'), 'Favorites');
const ReviewPage = named(() => import('./pages/Review'), 'ReviewPage');
const Terms = named(() => import('./pages/Legal'), 'Terms');
const Privacy = named(() => import('./pages/Legal'), 'Privacy');
const Announcements = named(() => import('./pages/Announcements'), 'Announcements');

/** Toque numa notificacao: cliente vai para Agendamentos, dono/profissional para a Agenda. */
const Notices = () => {
  const { profile, ready } = useAuth();
  if (!ready) return <Spinner />;
  return <Navigate to={isStaff(profile) ? '/painel' : '/agendamentos'} replace />;
};

const Shell = () => {
  const loc = useLocation();
  const { profile } = useAuth();
  const managing = !!useManaged() && profile?.role === 'admin';
  const bare = /^\/(entrar|cadastro|auth)/.test(loc.pathname) || /\/agendar\//.test(loc.pathname) || /^\/mensagens\/./.test(loc.pathname);
  useEffect(() => {
    if (!/^\/e\//.test(loc.pathname)) scrollToTop();
  }, [loc.pathname]);
  return (
    <div className={`app${managing ? ' managing' : ''}`} style={bare ? { paddingBottom: 0 } : undefined}>
      {managing ? <ManageBar /> : null}
      <LoadGuard resetKey={loc.pathname}>
      <Suspense fallback={<Spinner />}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/explorar" element={<Explore />} />
        <Route path="/e/:id" element={<BusinessPage />} />
        <Route path="/e/:id/agendar/:serviceId" element={<Booking />} />
        <Route path="/agendamentos" element={<Appointments />} />
        <Route path="/conta" element={<Account />} />
        <Route path="/entrar" element={<Login />} />
        <Route path="/cadastro" element={<Signup />} />
        <Route path="/painel" element={<Panel />} />
        <Route path="/negocio" element={<BusinessMenu />} />
        <Route path="/negocio/config" element={<BusinessConfig />} />
        <Route path="/negocio/config/dados" element={<BusinessData />} />
        <Route path="/negocio/config/horarios" element={<BusinessHours />} />
        <Route path="/negocio/config/fotos" element={<BusinessPhotos />} />
        <Route path="/negocio/config/preferencias" element={<Preferences />} />
        <Route path="/negocio/onde-atende" element={<HomeService />} />
        <Route path="/negocio/leva-e-traz" element={<PetTransport />} />
        <Route path="/negocio/servicos" element={<Services />} />
        <Route path="/negocio/profissionais" element={<Professionals />} />
        <Route path="/negocio/profissionais/:id" element={<ProfessionalDetail />} />
        <Route path="/negocio/dashboard" element={<Dashboard />} />
        <Route path="/negocio/avaliacoes" element={<Reviews />} />
        <Route path="/negocio/relatorios" element={<Reports />} />
        <Route path="/negocio/assinatura" element={<Subscription />} />
        <Route path="/mensagens" element={<ChatList />} />
        <Route path="/mensagens/:id" element={<ChatRoom />} />
        <Route path="/comunicados" element={<Announcements />} />
        <Route path="/editar-perfil" element={<EditProfile />} />
        <Route path="/suporte" element={<Support />} />
        <Route path="/favoritos" element={<Favorites />} />
        <Route path="/avaliar/:businessId" element={<ReviewPage />} />
        <Route path="/admin" element={<AdminPanel />} />
        <Route path="/admin/estabelecimentos" element={<AdminEstablishments />} />
        <Route path="/admin/estabelecimentos/:id" element={<AdminBusiness />} />
        <Route path="/admin/usuarios/:uid" element={<AdminUser />} />
        <Route path="/admin/suporte" element={<AdminSupport />} />
        <Route path="/admin/inadimplentes" element={<AdminOverdue />} />
        <Route path="/admin/usuarios" element={<AdminUsers />} />
        <Route path="/admin/analytics" element={<AdminAnalytics />} />
        <Route path="/admin/avaliacoes" element={<AdminReviews />} />
        <Route path="/admin/categorias" element={<AdminCategories />} />
        <Route path="/admin/comunicados" element={<AdminNotices />} />
        <Route path="/admin/propagandas" element={<AdminBanners />} />
        <Route path="/admin/selo" element={<AdminSeals />} />

        <Route path="/meus-horarios" element={<MyHours />} />
        <Route path="/meu-perfil" element={<MyArea />} />
        <Route path="/termos" element={<Terms />} />
        <Route path="/privacidade" element={<Privacy />} />
        <Route path="/avisos" element={<Notices />} />
        <Route path="/p/:id" element={<ProfessionalLink />} />
        <Route path="/professional/:id" element={<ProfessionalLink />} />
        <Route path="/business/:id" element={<LegacyBusiness />} />
        <Route path="/auth/reset-password" element={<PasswordReset />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </Suspense>
      </LoadGuard>
      {!bare ? <TabBar /> : null}
      <ToastHost />
    </div>
  );
};

export const App = () => (
  <BrowserRouter>
    <AuthProvider>
      <HomeProvider>
        <Shell />
      </HomeProvider>
    </AuthProvider>
  </BrowserRouter>
);
