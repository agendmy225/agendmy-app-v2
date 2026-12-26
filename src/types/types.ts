import { NavigatorScreenParams } from '@react-navigation/native';

// Tipos para a navegação do aplicativo

export type UserType = 'client' | 'owner' | 'professional';

// NEW: Define the param list for the stack navigator in the Home tab
export type HomeStackParamList = {
  Home: undefined;
  BusinessDetails: { businessId: string };
  AllBusinesses: {
    listType: 'recent' | 'topRated' | 'promotions' | 'all';
    userCity?: string;
    scope?: 'city' | 'radius10' | 'radius30' | 'all';
    city?: string;
    minRating?: number;
    onlyPromotions?: boolean;
  };
};

export type ClientTabParamList = {
  HomeStack: NavigatorScreenParams<HomeStackParamList>; // Changed from Home: undefined
  Appointments: undefined;
  Profile: undefined;
};

export type AppStackParamList = {
  // Telas de autenticação
  Welcome: undefined;
  Login: { userType: UserType };
  Register: { userType: UserType };
  ForgotPassword: undefined;
  EmailVerification: undefined;

  // Navegação principal
  ClientTabs: NavigatorScreenParams<ClientTabParamList>;
  OwnerTabs: NavigatorScreenParams<OwnerTabParamList>;
  ProfessionalTabs: undefined; // Area do profissional

  // Telas compartilhadas
  BusinessDetails: { businessId: string };
  AllBusinesses: HomeStackParamList['AllBusinesses'];

  // Telas do cliente
  // BusinessDetails moved to HomeStackParamList
  Chat: {
    chatId?: string;
    businessId?: string;
    businessName?: string;
    otherUserId: string;
    otherUserName: string;
    professionalId?: string;
    professionalName?: string;
    initialConversationId?: string; // Added
    chatWithUserName?: string; // Added
  };
  AppointmentDateTime: {
    businessId: string;
    serviceId: string;
    professionalId: string;
    serviceName: string;
    professionalName: string;
  }; BookingConfirmation: {
    businessId: string;
    serviceId: string;
    professionalId: string;
    date?: string;
    time?: string;
    sessions?: { date: string; time: string }[]; // Para pacotes com múltiplas sessões
    home?: boolean; // atendimento na casa do cliente (pet shop que atende nos dois lugares)
  };
  Review: {
    businessId: string;
    businessName: string;
    serviceId: string | null; // Allow null for general business reviews
    professionalId?: string;
    professionalName?: string;
    appointmentId?: string; // Tornar opcional para permitir avaliações gerais
  };
  Favorites: undefined; // Adicionar tela de Favoritos
  AppointmentDetails: { appointmentId: string }; // Detalhes do agendamento
  EditProfile: undefined; // Adicionar tela de Edição de Perfil
  PaymentMethods: undefined; // Tela de métodos de pagamento
  AddPaymentMethod: undefined; // Tela para adicionar cartão
  EditPaymentMethod: { paymentMethodId: string }; // Tela para editar cartão
  Support: undefined; // Tela de suporte
  ChatList: undefined; // Tela de lista de conversas

  // Telas do proprietário
  BusinessManagement: undefined; // Genérico, pode ser usado ou removido se não for o caso
  ServiceManagement: undefined; // Já existe, acessado via Hub
  AppointmentManagement: undefined; // Já existe, é uma aba e também pode ser acessado via Stack se necessário
  DashboardScreen: undefined; // Adicionando para navegação via Hub
  ProfessionalManagementScreen: undefined; // Adicionando para navegação via Hub
  ProfessionalAppointmentsScreen: undefined; // Nova tela para gerenciar agendamentos por profissional
  FinancialReportsScreen: undefined; // Adicionando para navegação via Hub
  ReviewsManagementScreen: undefined; // Adicionando para navegação via Hub
  BusinessSettingsScreen: undefined; // Adicionando para navegação via Hub
  PetTransport: undefined; // Dono de pet shop: leva e traz
  HomeService: undefined; // Dono de pet shop: onde atende
  AdminPanel: undefined; // Painel administrativo (somente admin)
  AdminEstablishments: undefined; // Admin: lista de estabelecimentos
  AdminUsers: undefined; // Admin: lista de usuarios
  AdminAnalytics: undefined; // Admin: analytics
  AdminReviews: undefined; // Admin: moderacao de avaliacoes
  AdminCategories: undefined; // Admin: categorias
  AdminNotifications: undefined; // Admin: comunicados
  Announcements: undefined; // Caixa de comunicados (cliente e dono)
  OwnerSubscription: undefined; // Dono: minha assinatura
  AdminOverdue: undefined; // Admin: inadimplentes
  ChatManagementScreen: undefined; // Adicionando para navegação via Hub
  PromotionManagement: undefined;
  BusinessHub: undefined; // A tela do Hub em si, caso precise ser navegada como Stack screen

  // Tela de Pagamento
  Payment: {
    appointmentId: string;
    amount: number; // Valor em unidade principal (ex: 10.50 para R$10,50)
    currency?: string; // ex: 'BRL', 'USD'
    description?: string; // Descrição do que está sendo pago
    businessName?: string; // Nome do estabelecimento para exibição
  };
};

// Tipos para navegação das abas do proprietário
export type OwnerTabParamList = {
  OwnerHome: undefined; // Nova aba inicial idêntica ao CLIENT
  AppointmentManagement: undefined; // Mantida
  BusinessHub: undefined; // Nova aba agregadora
  MyPage: undefined; // abre a pagina publica do estabelecimento
  // As telas abaixo agora são acessadas via Stack a partir do BusinessHub,
  // então elas devem estar no AppStackParamList se forem navegadas diretamente
  // ou serem parte de um Stack aninhado dentro do BusinessHub.
  // Dashboard: undefined;
  // ServiceManagement: undefined;
  // ProfessionalManagement: undefined;
  // FinancialReports: undefined;
  // ReviewsManagement: undefined;
  // BusinessSettings: undefined;
};
