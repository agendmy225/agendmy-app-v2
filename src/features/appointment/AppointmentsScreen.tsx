import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  FlatList,
  ActivityIndicator,
  RefreshControl,
  Alert,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack'; // Adicionar StackNavigationProp
import { AppStackParamList } from '../../types/types'; // Adicionar AppStackParamList
import { colors } from '../../constants/colors';
import { getClientAppointments, getBusinessAppointments, cancelAppointment, Appointment } from '../../services/appointments'; // Usar importação nomeada
import { getBusinessByOwnerId } from '../../services/businesses'; // Importar função para buscar negócio do proprietário
import { firebaseAuth } from '../../config/firebase';
import BusinessThumb from '../../components/BusinessThumb';
import { doc as fsDoc, firebaseDb as fsDb, updateDoc as fsUpdateDoc } from '../../config/firebase';
import { formatLocalDate, toLocalDateString } from '../../utils/localDate';
import { brl, extraFee, extraLabel } from '../../services/petServices';


// Usar o tipo Appointment importado, que é mais completo
type AppointmentType = Appointment & { image?: string }; // Adicionar image opcional se necessário para UI

type StatusTab = 'scheduled' | 'confirmed' | 'completed' | 'cancelled';
const TABS: { id: StatusTab; label: string; empty: string }[] = [
  { id: 'scheduled', label: 'Aguardando confirmação', empty: 'Você não tem agendamentos aguardando confirmação.' },
  { id: 'confirmed', label: 'Confirmado', empty: 'Você não tem agendamentos confirmados.' },
  { id: 'completed', label: 'Finalizado', empty: 'Você não tem agendamentos finalizados.' },
  { id: 'cancelled', label: 'Cancelado', empty: 'Você não tem agendamentos cancelados.' },
];
// falta (no_show) fica junto dos cancelados
const tabOf = (s: AppointmentType['status']): StatusTab => (s === 'no_show' ? 'cancelled' : s);

const AppointmentsScreen: React.FC = () => {
  const [pickedTab, setPickedTab] = useState<StatusTab | null>(null);
  const [appointments, setAppointments] = useState<AppointmentType[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isOwner, setIsOwner] = useState(false); // Adicionar estado para detectar se é proprietário
  const [businessId, setBusinessId] = useState<string | null>(null); // Adicionar estado para businessId
  const navigation = useNavigation<StackNavigationProp<AppStackParamList>>() as any; // Mover inicialização de navigation para cá

  // Detectar se o usuário é proprietário
  const checkUserType = async () => {
    try {
      const currentUser = firebaseAuth.currentUser;
      if (!currentUser) return false;

      // Verificar se o usuário possui um negócio (é proprietário)
      const business = await getBusinessByOwnerId(currentUser.uid);
      if (business) {
        setIsOwner(true);
        setBusinessId(business.id);
        console.log('✅ [AppointmentsScreen] Usuário é proprietário, businessId:', business.id);
        return true;
      } else {
        setIsOwner(false);
        setBusinessId(null);
        console.log('✅ [AppointmentsScreen] Usuário é cliente');
        return false;
      }
    } catch (error) {
      console.error('❌ [AppointmentsScreen] Erro ao verificar tipo de usuário:', error);
      setIsOwner(false);
      setBusinessId(null);
      return false;
    }
  };

  // Load user appointments from Firestore
  const loadAppointments = async () => {
    try {
      const currentUser = firebaseAuth.currentUser;
      if (!currentUser) {
        console.log('❌ [AppointmentsScreen] Usuário não autenticado');
        return;
      }

      console.log('🔍 [AppointmentsScreen] Carregando agendamentos...');
      
      // Verificar tipo de usuário primeiro
      const userIsOwner = await checkUserType();
      
      let userAppointments: Appointment[] = [];

      if (userIsOwner) {
        console.log('👑 [AppointmentsScreen] Carregando agendamentos como proprietário...');
        
        // Obter o businessId atualizado
        const business = await getBusinessByOwnerId(currentUser.uid);
        const currentBusinessId = business?.id;
        
        if (currentBusinessId) {
          // Para proprietários: carregar TANTO agendamentos como cliente QUANTO agendamentos do negócio
          const [clientAppointments, businessAppointments] = await Promise.all([
            getClientAppointments().catch(err => {
              console.warn('⚠️ [AppointmentsScreen] Erro ao carregar agendamentos como cliente:', err);
              return [];
            }),
            getBusinessAppointments(currentBusinessId).catch(err => {
              console.warn('⚠️ [AppointmentsScreen] Erro ao carregar agendamentos do negócio:', err);
              return [];
            })
          ]);

          // Combinar agendamentos e remover duplicatas (se existirem)
          const allAppointments = [...clientAppointments, ...businessAppointments];
          const uniqueAppointments = allAppointments.filter((appointment, index, self) => 
            index === self.findIndex(a => a.id === appointment.id)
          );

          userAppointments = uniqueAppointments;
          console.log('✅ [AppointmentsScreen] Agendamentos carregados para proprietário:', {
            clientAppointments: clientAppointments.length,
            businessAppointments: businessAppointments.length,
            total: userAppointments.length
          });
        } else {
          console.log('⚠️ [AppointmentsScreen] Proprietário sem negócio, carregando como cliente');
          userAppointments = await getClientAppointments();
        }
      } else {
        console.log('👤 [AppointmentsScreen] Carregando agendamentos como cliente...');
        
        // Para clientes: carregar apenas agendamentos como cliente
        userAppointments = await getClientAppointments();
        console.log('✅ [AppointmentsScreen] Agendamentos carregados para cliente:', userAppointments.length);
      }

      setAppointments(userAppointments);
    } catch (error) {
      console.error('❌ [AppointmentsScreen] Erro ao carregar agendamentos:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Load appointments on component mount
  // Recarrega sempre que a tela ganha foco (ex: depois de avaliar)
  // novidades vistas ao abrir a aba: a faixa "Novo" aparece nesta visita e o numero da aba some
  useEffect(() => {
    const uid = firebaseAuth.currentUser?.uid;
    if (!uid || isOwner) {
      return;
    }
    const ids = appointments
      .filter((a: any) => a.clientUnread === true && a.clientId === uid)
      .map((a: any) => a.id as string);
    if (!ids.length) {
      return;
    }
    const t = setTimeout(() => {
      ids.forEach((id) => fsUpdateDoc(fsDoc(fsDb, 'appointments', id), { clientUnread: false }).catch(() => undefined));
    }, 2500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appointments]);

  useFocusEffect(
    React.useCallback(() => {
      loadAppointments();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  // Handle pull-to-refresh
  const handleRefresh = () => {
    setRefreshing(true);
    loadAppointments();
  };

  const todayStr = toLocalDateString(new Date());
  const isOpenStatus = (s: AppointmentType['status']) => s === 'scheduled' || s === 'confirmed';
  const isUpcoming = (a: AppointmentType) => isOpenStatus(a.status) && a.date >= todayStr;

  const handleCancel = (item: AppointmentType) => {
    const start = new Date(`${item.date}T${item.time}:00`);
    const hoursLeft = (start.getTime() - Date.now()) / 3600000;
    const warning = hoursLeft < 24
      ? '\n\nFaltam menos de 24 horas. O estabelecimento pode cobrar pelo cancelamento.'
      : '';
    Alert.alert(
      'Cancelar agendamento',
      `${item.serviceName} em ${formatLocalDate(item.date)} às ${item.time}.${warning}`,
      [
        { text: 'Voltar', style: 'cancel' },
        {
          text: 'Cancelar agendamento',
          style: 'destructive',
          onPress: async () => {
            try {
              await cancelAppointment(item.id);
              loadAppointments();
            } catch {
              // cancelAppointment ja mostra o aviso de erro
            }
          },
        },
      ],
    );
  };

  const getStatusText = (status: AppointmentType['status']) => {
    switch (status) {
      case 'scheduled': // Adicionar 'scheduled'
        return 'Aguardando confirmação';
      case 'confirmed':
        return 'Confirmado';
      case 'completed':
        return 'Finalizado';
      case 'cancelled':
        return 'Cancelado';
      case 'no_show':
        return 'Não compareceu';
      default:
        return '';
    }
  };

  const getStatusColor = (status: AppointmentType['status']) => {
    switch (status) {
      case 'scheduled': // Manter 'scheduled'
        return colors.warning;
      case 'confirmed':
        return colors.primary;
      case 'completed':
        return colors.success;
      case 'cancelled':
      case 'no_show': // Adicionar no_show se for usado
        return colors.error;
      default:
        return colors.text;
    }
  };

  // pacotes: as sessoes do mesmo pacote viram um card so
  type AppointmentGroup = { key: string; main: AppointmentType; sessions: AppointmentType[] };
  const groupByPackage = (list: AppointmentType[]): AppointmentGroup[] => {
    const out: AppointmentGroup[] = [];
    const byPkg: Record<string, AppointmentGroup> = {};
    list.forEach((a) => {
      const pid = (a as any).packageId as string | undefined;
      if (pid) {
        if (!byPkg[pid]) {
          byPkg[pid] = { key: 'pkg_' + pid, main: a, sessions: [] };
          out.push(byPkg[pid]);
        }
        byPkg[pid].sessions.push(a);
      } else {
        out.push({ key: a.id, main: a, sessions: [a] });
      }
    });
    out.forEach((g) => {
      g.sessions.sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
      // pacote: vale a proxima sessao em aberto; sem nenhuma, a ultima finalizada
      const last = [...g.sessions].reverse();
      g.main = g.sessions.find(isUpcoming)
        || last.find((a) => isOpenStatus(a.status))
        || last.find((a) => a.status === 'completed')
        || last[0];
    });
    // primeiro os proximos (do mais perto ao mais longe), depois os que ja passaram (mais recentes antes)
    out.sort((a, b) => {
      const ua = isUpcoming(a.main);
      if (ua !== isUpcoming(b.main)) {
        return ua ? -1 : 1;
      }
      const ka = a.main.date + a.main.time;
      const kb = b.main.date + b.main.time;
      return ua ? ka.localeCompare(kb) : kb.localeCompare(ka);
    });
    return out;
  };
  const groups = groupByPackage(appointments);

  const openDetails = (item: AppointmentType) => navigation.navigate('AppointmentDetails', { appointmentId: item.id });

  // novidade que o cliente ainda nao viu (confirmado, remarcado, cancelado...)
  const NOTICE_LABELS: Record<string, string> = {
    confirmed: 'agendamento confirmado',
    rescheduled: 'horário alterado',
    cancelled: 'cancelado pelo estabelecimento',
    completed: 'atendimento concluído',
    no_show: 'falta registrada',
  };
  const unreadNotice = (g: AppointmentGroup): string | null => {
    if (isOwner) {
      return null;
    }
    const s = g.sessions.find((x) => (x as any).clientUnread === true);
    if (!s) {
      return null;
    }
    const t = (s as any).clientNotice && (s as any).clientNotice.type;
    return NOTICE_LABELS[t] || 'atualização';
  };

  // ao abrir: a aba que tem novidade; senao a primeira com agendamento em aberto
  const withNotice = groups.find((g) => unreadNotice(g) !== null);
  const activeTab: StatusTab = pickedTab
    || (withNotice && tabOf(withNotice.main.status))
    || (['scheduled', 'confirmed'] as const).find((t) => groups.some((g) => g.main.status === t && isUpcoming(g.main)))
    || 'scheduled';
  const shownGroups = groups.filter((g) => tabOf(g.main.status) === activeTab);

  const renderAppointmentItem = ({ item: group }: { item: AppointmentGroup }) => {
    const item = group.main;
    const isPackage = group.sessions.length > 1;
    const packageTotal = group.sessions.reduce((sum, s) => sum + (Number(s.price) || 0), 0);
    const extra = group.sessions.reduce((sum, s) => sum + extraFee(s), 0);
    const notice = unreadNotice(group);
    return (
    <View style={styles.appointmentCardContainer}>
      {notice ? (
        <View style={styles.newBanner}>
          <Text style={styles.newBannerText}>{`Novo: ${notice}`}</Text>
        </View>
      ) : null}
      <TouchableOpacity
        style={styles.appointmentCard}
        onPress={() => openDetails(item)}
      >
        <BusinessThumb businessId={item.businessId} name={item.businessName} style={styles.appointmentImage} />
        <View style={styles.appointmentInfo}>
          <Text style={styles.businessName}>{item.businessName}</Text>
          <Text style={styles.serviceName}>{item.serviceName}</Text>
          {item.professionalName ? <Text style={styles.serviceName}>com {item.professionalName}</Text> : null}
          {isOwner && item.clientName && (
            <Text style={styles.clientName}>Cliente: {item.clientName}</Text>
          )}
          {isPackage ? (
            <View style={styles.packageBox}>
              <Text style={styles.packageTitle}>{`Pacote: ${group.sessions.length} sessões`}</Text>
              {group.sessions.map((s, i) => (
                <Text key={s.id} style={styles.packageLine}>
                  {`Sessão ${i + 1}: ${formatLocalDate(s.date)} às ${s.time}  `}
                  <Text style={{ color: getStatusColor(s.status) }}>{getStatusText(s.status)}</Text>
                </Text>
              ))}
            </View>
          ) : (
            <View style={styles.appointmentDetails}>
              <Text style={styles.dateTime}>{`${formatLocalDate(item.date)} às ${item.time}`}</Text>
              <Text style={[styles.status, { color: getStatusColor(item.status) }]}>
                {getStatusText(item.status)}
              </Text>
            </View>
          )}
          {(isPackage ? packageTotal : item.price) ? <Text style={styles.price}>{`R$ ${(isPackage ? packageTotal : item.price).toFixed(2).replace('.', ',')}`}{Number(item.discountPercentage) > 0 ? <Text style={styles.discount}>{`   -${item.discountPercentage}%`}</Text> : null}</Text> : null}
          {extra ? <Text style={styles.serviceName}>{`+ ${extraLabel(item)} ${brl(extra)}`}</Text> : null}
          <Text style={styles.detailsHint}>Toque para ver os detalhes</Text>
        </View>
      </TouchableOpacity>
      {!isPackage && item.status === 'completed' && !isOwner && !(item as any).reviewed && (
        <TouchableOpacity
          style={styles.reviewButton}
          onPress={() => navigation.navigate('Review', {
            businessId: item.businessId,
            businessName: item.businessName,
            serviceId: item.serviceId,
            professionalId: item.professionalId,
            professionalName: item.professionalName,
            appointmentId: item.id,
          })}
        >
          <Text style={styles.reviewButtonText}>Avaliar Serviço</Text>
        </TouchableOpacity>
      )}
      {!isPackage && !isOwner && isOpenStatus(item.status) && item.date >= todayStr && (
        <TouchableOpacity style={styles.cancelButton} onPress={() => handleCancel(item)}>
          <Text style={styles.cancelButtonText}>Cancelar agendamento</Text>
        </TouchableOpacity>
      )}
    </View>
    );
  };

  // Show loading screen while fetching appointments
  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>
            {isOwner ? 'Agendamentos do Negócio' : 'Meus Agendamentos'}
          </Text>
        </View>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Carregando seus agendamentos...</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>
          {isOwner ? 'Agendamentos do Negócio' : 'Meus Agendamentos'}
        </Text>
      </View>

      <View style={styles.tabContainer}>
        {TABS.map((t) => (
          <TouchableOpacity
            key={t.id}
            style={[styles.tabButton, activeTab === t.id && styles.activeTabButton]}
            onPress={() => setPickedTab(t.id)}
          >
            <Text style={[styles.tabButtonText, activeTab === t.id && styles.activeTabButtonText]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {shownGroups.length > 0 ? (
        <FlatList
          data={shownGroups}
          renderItem={renderAppointmentItem}
          keyExtractor={(g) => g.key}
          contentContainerStyle={styles.appointmentsList}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={[colors.primary]}
            />
          }
        />
      ) : (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>{TABS.find((t) => t.id === activeTab)?.empty}</Text>
          {activeTab === 'scheduled' || activeTab === 'confirmed' ? (
            <TouchableOpacity style={styles.bookButton} onPress={() => navigation.navigate('HomeStack', { screen: 'Home' })}>
              <Text style={styles.bookButtonText}>Agendar Serviço</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    padding: 16,
    backgroundColor: colors.background,
    borderBottomWidth: 1,
    borderBottomColor: colors.lightGray,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.text,
  },
  tabContainer: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors.lightGray,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeTabButton: {
    borderBottomWidth: 2,
    borderBottomColor: colors.primary,
  },
  tabButtonText: {
    fontSize: 13,
    textAlign: 'center',
    color: colors.lightText,
  },
  activeTabButtonText: {
    color: colors.primary,
    fontWeight: 'bold',
  },
  appointmentsList: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  appointmentCardContainer: {
    marginBottom: 16,
    backgroundColor: colors.white,
    borderRadius: 12,
    elevation: 2,
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  appointmentCard: {
    flexDirection: 'row',
    padding: 12,
  },
  appointmentImage: {
    width: 80,
    height: 80,
    borderRadius: 8,
    marginRight: 12,
  },
  appointmentInfo: {
    flex: 1,
    justifyContent: 'space-between',
  },
  businessName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.text,
    marginBottom: 4,
  },
  serviceName: {
    fontSize: 14,
    color: colors.text,
    marginBottom: 8,
  },
  clientName: {
    fontSize: 12,
    color: colors.primary,
    marginBottom: 4,
    fontStyle: 'italic',
  },
  appointmentDetails: {
    marginTop: 2,
    marginBottom: 10,
  },
  dateTime: {
    fontSize: 13,
    color: colors.lightText,
    marginBottom: 4,
  },
  status: {
    fontSize: 13,
    fontWeight: 'bold',
  },
  price: {
    fontSize: 14,
    fontWeight: 'bold',
    color: colors.primary,
  },
  discount: {
    color: colors.success,
  },
  reviewButton: {
    backgroundColor: colors.action,
    paddingVertical: 10,
    alignItems: 'center',
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
  },
  newBanner: {
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
  },
  newBannerText: {
    color: colors.white,
    fontWeight: 'bold',
    fontSize: 13,
  },
  packageBox: {
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: colors.lightGray,
  },
  packageTitle: {
    fontSize: 13,
    fontWeight: 'bold',
    color: colors.text,
    marginBottom: 2,
  },
  packageLine: {
    fontSize: 13,
    color: colors.text,
    marginTop: 2,
  },
  detailsHint: {
    fontSize: 11,
    color: colors.lightText,
    marginTop: 4,
  },
  cancelButton: {
    paddingVertical: 10,
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.lightGray,
  },
  cancelButtonText: {
    color: colors.error,
    fontWeight: 'bold',
    fontSize: 14,
  },
  reviewButtonText: {
    color: colors.white,
    fontWeight: 'bold',
    fontSize: 14,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  emptyText: {
    fontSize: 16,
    color: colors.lightText,
    textAlign: 'center',
    marginBottom: 20,
  },
  bookButton: {
    backgroundColor: colors.action,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
  },
  bookButtonText: {
    color: colors.white,
    fontSize: 16,
    fontWeight: 'bold',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
  },
  loadingText: {
    fontSize: 16,
    color: colors.lightText,
    marginTop: 10,
    textAlign: 'center',
  },
});

export default AppointmentsScreen;
