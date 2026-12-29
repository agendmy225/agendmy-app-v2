export interface DayHours { open?: boolean; start?: string; end?: string }

/** Nota dada pelo AgendMy (1 a 5 em cada item); score e a media */
export interface AgendmyRating { service: number; place: number; punctuality: number; score: number; at?: unknown }

/** Leva e traz do pet shop: valores definidos pelo dono */
export interface PetTransportConfig { enabled?: boolean; roundTrip?: number; oneWay?: number; area?: string }
/** Onde o pet shop atende: no proprio endereco, na casa do cliente ou nos dois */
export interface HomeServiceConfig { mode?: 'shop' | 'home' | 'both'; fee?: number; travelMin?: number; area?: string }
/** Atendimento na casa do cliente; a taxa fica fora de "price" (nao entra na comissao) */
export interface HomeVisit { fee: number; address: string; reference?: string }
export type TransportType = 'both' | 'pickup' | 'dropoff';
/** Leva e traz escolhido no agendamento; a taxa fica fora de "price" (nao entra na comissao) */
export interface TransportInfo { type: TransportType; fee: number; address: string; reference?: string }

export interface Business {
  id: string;
  name: string;
  ownerId?: string;
  description?: string;
  address?: string;
  addressNumber?: string;
  addressComplement?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  phone?: string;
  instagram?: string;
  logo?: string;
  coverImage?: string;
  imageUrl?: string;
  location?: { latitude: number; longitude: number; address?: string; city?: string };
  category?: string;
  /** area escrita pelo dono quando a dele nao esta na lista (category fica "outros") */
  categoryRequest?: { text: string; at?: unknown };
  /** especialidades: codigos das subcategorias da categoria dele */
  subcategories?: string[];
  /** especialidade escrita pelo dono, esperando a resposta do Admin */
  subcategoryRequest?: { text: string; category: string; at?: unknown };
  rating?: number;
  reviewCount?: number;
  workingHours?: Record<string, DayHours>;
  active?: boolean;
  suspendedForPayment?: boolean;
  hasActivePromotions?: boolean;
  /** nomes dos servicos ativos, para a busca (gravado quando o dono mexe nos servicos) */
  serviceNames?: string[];
  /** selo AgendMy recomenda (calculado pelo Admin) */
  recommended?: boolean;
  agendmyRating?: AgendmyRating;
  /** destaque da tela inicial escolhido pelo Admin (sem valor: automatico, quem tem o selo) */
  featuredMode?: 'on' | 'off' | 'auto';
  /** agendamentos validos (mantido pela funcao contarAgendamentos) */
  appointmentsCount?: number;
  gallery?: string[];
  galleryVideo?: string;
  petTransport?: PetTransportConfig;
  homeService?: HomeServiceConfig;
  /** cancelamento e falta: horas de antecedencia e taxas (fracao do preco) */
  policies?: { cancellationTimeLimit?: number; cancellationFee?: number; noShowFee?: number; advanceBookingLimit?: number };
  /** profissional ve a soma dos valores dele na agenda (sem valor: ligado) */
  showProEarnings?: boolean;
  createdAt?: unknown;
}

export interface Service {
  id: string;
  name: string;
  description?: string;
  price: number;
  duration: string | number;
  category?: string;
  active?: boolean;
  isPromotionActive?: boolean;
  discountPercentage?: number;
  promotionalPrice?: number;
  numSessions?: number;
  professionalIds?: string[];
}

export interface ProfDay { start: string; end: string; breakStart?: string; breakEnd?: string }

export interface Professional {
  id: string;
  name: string;
  specialty?: string;
  bio?: string;
  image?: string;
  rating?: number;
  reviewsCount?: number;
  active?: boolean;
  instagram?: string;
  portfolioImages?: string[];
  portfolioVideo?: string;
  services?: string[];
  schedule?: Record<string, ProfDay | null>;
  blockedDates?: string[];
}

export interface Review {
  id: string;
  userName?: string;
  rating: number;
  comment?: string;
  professionalName?: string;
  date?: unknown;
  response?: { text: string; date?: unknown };
}

export type AppointmentStatus = 'scheduled' | 'confirmed' | 'completed' | 'cancelled' | 'no_show';

export interface Appointment {
  id: string;
  businessId: string;
  businessName: string;
  serviceId: string;
  serviceName: string;
  professionalId: string;
  professionalName: string;
  clientId: string;
  date: string;
  time: string;
  price: number;
  /** preço cheio e desconto, quando foi agendado em promoção */
  originalPrice?: number;
  discountPercentage?: number;
  duration: string;
  status: AppointmentStatus;
  packageId?: string;
  transport?: TransportInfo;
  homeVisit?: HomeVisit;
  travelMin?: number;
  clientUnread?: boolean;
  reviewed?: boolean;
  cancelledBy?: string;
}

export interface Subcategory { id: string; name: string; active: boolean }
export interface Category { id: string; name: string; order: number; active: boolean; icon?: string; subs?: Subcategory[] }
