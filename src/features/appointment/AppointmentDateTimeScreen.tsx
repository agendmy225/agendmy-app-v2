import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { colors } from '../../constants/colors';
import { AppStackParamList } from '../../types/types';
import { getServiceById } from '../../services/services';
import { getBusinessById } from '../../services/businesses';
import { toLocalDateString, parseLocalDate } from '../../utils/localDate';
import { getFreeSlots, getProfessionalData, parseDurationMin, resolveDayWindow } from '../../services/professionalSchedule';
import AgendaCalendar, { ymd } from '../professionalArea/AgendaCalendar';
import { feeText, homeOffer } from '../../services/petServices';
import OptionRow from '../../components/OptionRow';

type AppointmentDateTimeScreenRouteProp = RouteProp<AppStackParamList, 'AppointmentDateTime'>;
type AppointmentDateTimeScreenNavigationProp = StackNavigationProp<AppStackParamList, 'AppointmentDateTime'>;

// Função para gerar dias disponíveis (próximos 30 dias)
const generateAvailableDays = () => {
  const days = [];
  const today = new Date();

  for (let i = 0; i < 60; i++) {
    const date = new Date(today);
    date.setDate(today.getDate() + i);

    days.push({
      date: toLocalDateString(date),
      day: date.getDate(),
      month: date.toLocaleDateString('pt-BR', { month: 'short' }),
      weekday: date.toLocaleDateString('pt-BR', { weekday: 'short' }),
    });
  }

  return days;
};

// Função para gerar horários baseados no horário de funcionamento do estabelecimento
const generateTimeSlots = (startTime: string, endTime: string, intervalMinutes = 60): string[] => {
  const slots: string[] = [];

  const [startHour, startMinute] = startTime.split(':').map(Number);
  const [endHour, endMinute] = endTime.split(':').map(Number);

  const startTotalMinutes = startHour * 60 + startMinute;
  const endTotalMinutes = endHour * 60 + endMinute;

  for (let minutes = startTotalMinutes; minutes < endTotalMinutes; minutes += intervalMinutes) {
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    const timeSlot = `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;
    slots.push(timeSlot);
  }

  return slots;
};

const toMin = (t: string): number => {
  const [h, m] = t.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

const AppointmentDateTimeScreen: React.FC = () => {
  const route = useRoute<AppointmentDateTimeScreenRouteProp>();
  const navigation = useNavigation<AppointmentDateTimeScreenNavigationProp>();
  const { businessId, serviceId, professionalId, serviceName, professionalName } = route.params;

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedTime, setSelectedTime] = useState<string | null>(null);
  const [selectedSessions, setSelectedSessions] = useState<{ date: string; time: string }[]>([]);
  const [availableTimeSlots, setAvailableTimeSlots] = useState<{ time: string; available: boolean }[]>([]);
  const [loadingTimes, setLoadingTimes] = useState(false);
  const [isPackage, setIsPackage] = useState(false);
  const [requiredSessions, setRequiredSessions] = useState(1);
  const [business, setBusiness] = useState<any>(null);
  const [serviceDuration, setServiceDuration] = useState(60);
  const [profData, setProfData] = useState<Record<string, any> | null>(null);
  // pet shop que atende nos dois lugares: o cliente escolhe onde
  const [wantsHome, setWantsHome] = useState(false);
  const homeInfo = homeOffer(business);
  const atHome = homeInfo?.mode === 'home' || (homeInfo?.mode === 'both' && wantsHome);
  const travelMin = atHome && homeInfo ? homeInfo.travelMin : 0;
  const [calYear, setCalYear] = useState(() => new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(() => new Date().getMonth());

  // Generate available days (next 30 days)
  const availableDays = generateAvailableDays();

  // Load business data to get working hours
  useEffect(() => {
    const loadBusinessData = async () => {
      try {
        const businessData = await getBusinessById(businessId);
        setBusiness(businessData);
      } catch (error) {
        console.error('Error loading business data:', error);
      }
    };

    loadBusinessData();
  }, [businessId]);

  // agenda e bloqueios do profissional (para apagar os dias sem atendimento)
  useEffect(() => {
    getProfessionalData(professionalId)
      .then(setProfData)
      .catch(() => setProfData({}));
  }, [professionalId]);

  const isDayOff = (date: string): boolean =>
    !!business && !!profData && resolveDayWindow(profData, business.workingHours, date) === null;

  // abre ja no primeiro dia com atendimento
  useEffect(() => {
    if (selectedDate || !business || !profData) {
      return;
    }
    const first = availableDays.find((d) => resolveDayWindow(profData, business.workingHours, d.date) !== null);
    if (first) {
      setSelectedDate(first.date);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business, profData]);

  // Load service data to check if it's a package
  useEffect(() => {
    const loadServiceData = async () => {
      try {
        const serviceData = await getServiceById(businessId, serviceId);
        if (serviceData) {
          const isServicePackage = serviceData.numSessions && serviceData.numSessions > 1;
          setIsPackage(!!isServicePackage);
          setRequiredSessions(serviceData.numSessions || 1);
          setServiceDuration(parseDurationMin(serviceData.duration));
        }
      } catch (error) {

      }
    };

    loadServiceData();
  }, [businessId, serviceId]);

  // Load available time slots for selected date
  useEffect(() => {
    let active = true;
    const loadAvailableTimes = async () => {
      if (selectedDate && professionalId && business) {
        setLoadingTimes(true);
        try {
          // Horarios livres do profissional: duracao real do servico, intervalo,
          // folga, datas bloqueadas e horarios que ja passaram
          const free = await getFreeSlots({
            professionalId,
            date: selectedDate,
            durationMin: serviceDuration,
            businessWorkingHours: business.workingHours,
            home: atHome,
            travelMin,
          });
          if (!active) {
            return;
          }
          setAvailableTimeSlots(free.map((t: string) => ({ time: t, available: true })));
        } catch (error) {
          console.error('Error loading time slots:', error);
          // Fallback to empty array if there's an error
          if (active) {
            setAvailableTimeSlots([]);
          }
        } finally {
          if (active) {
            setLoadingTimes(false);
          }
        }
      } else {
        setAvailableTimeSlots([]);
      }
    };

    loadAvailableTimes();
    return () => { active = false; };
  }, [selectedDate, professionalId, business, serviceDuration, atHome, travelMin]);

  // os horarios livres mudam com o lugar: escolhe de novo
  const chooseHome = (v: boolean) => {
    if (v !== wantsHome) {
      setWantsHome(v);
      setSelectedTime(null);
      setSelectedSessions([]);
    }
  };

  const handleDateSelect = (date: string) => {
    if (isPackage) {
      // Para pacotes, permitir seleção múltipla mas não duplicar datas
      const alreadySelected = selectedSessions.some(session => session.date === date);
      if (alreadySelected) {
        // Se já está selecionada, remover todas as sessões desta data
        setSelectedSessions(prev => prev.filter(session => session.date !== date));
      }
      setSelectedDate(date);
      setSelectedTime(null);
    } else {
      // Para serviços únicos, comportamento normal
      setSelectedDate(date);
      setSelectedTime(null);
    }
  };

  const handleTimeSelect = (time: string) => {
    if (isPackage) {
      if (selectedDate && selectedSessions.length < requiredSessions) {
        // Verificar se essa combinação data/hora já foi selecionada
        const alreadyExists = selectedSessions.some(
          session => session.date === selectedDate && Math.abs(toMin(session.time) - toMin(time)) < serviceDuration + travelMin,
        );

        if (!alreadyExists) {
          setSelectedSessions(prev => [...prev, { date: selectedDate, time }]);
        }
      }
      setSelectedTime(time);
    } else {
      setSelectedTime(time);
    }
  };

  const removeSession = (sessionIndex: number) => {
    setSelectedSessions(prev => prev.filter((_, index) => index !== sessionIndex));
  };

  const handleContinue = () => {
    if (isPackage) {
      if (selectedSessions.length === requiredSessions) {
        navigation.navigate('BookingConfirmation', {
          businessId,
          serviceId,
          professionalId,
          sessions: selectedSessions, // Múltiplas sessões
          home: atHome,
        });
      }
    } else {
      if (selectedDate && selectedTime) {
        navigation.navigate('BookingConfirmation', {
          businessId,
          serviceId,
          professionalId,
          date: selectedDate,
          time: selectedTime,
          home: atHome,
        });
      }
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.backButtonText}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Escolha data e horário</Text>
        <View style={styles.placeholder} />
      </View>

      <ScrollView style={styles.content}>
        <View style={styles.appointmentInfo}>
          <Text style={styles.infoTitle}>Serviço:</Text>
          <Text style={styles.infoValue}>{serviceName}</Text>
          <Text style={styles.infoTitle}>Profissional:</Text>
          <Text style={styles.infoValue}>{professionalName}</Text>
          {isPackage && (
            <>
              <Text style={styles.infoTitle}>Pacote:</Text>
              <Text style={styles.infoValue}>{requiredSessions} sessões</Text>
              <Text style={styles.infoTitle}>Sessões selecionadas:</Text>
              <Text style={styles.infoValue}>{selectedSessions.length} de {requiredSessions}</Text>
            </>
          )}
        </View>

        {isPackage && selectedSessions.length > 0 && (
          <View style={styles.selectedSessionsSection}>
            <Text style={styles.sectionTitle}>Sessões selecionadas</Text>
            {selectedSessions.map((session, index) => (
              <View key={index} style={styles.sessionItem}>
                <View style={styles.sessionInfo}>
                  <Text style={styles.sessionDate}>
                    {parseLocalDate(session.date).toLocaleDateString('pt-BR', {
                      weekday: 'short',
                      day: '2-digit',
                      month: 'short',
                    })}
                  </Text>
                  <Text style={styles.sessionTime}>{session.time}</Text>
                </View>
                <TouchableOpacity
                  style={styles.removeSessionButton}
                  onPress={() => removeSession(index)}
                >
                  <Text style={styles.removeSessionText}>×</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}

        {homeInfo?.mode === 'both' ? (
          <View style={styles.dateSection}>
            <Text style={styles.sectionTitle}>Onde vai ser o atendimento?</Text>
            <OptionRow label="No pet shop" sub="Você leva o pet até lá" value="Grátis" selected={!wantsHome} onPress={() => chooseHome(false)} />
            <OptionRow
              label="Na minha casa"
              sub="O pet shop vai até você"
              value={feeText(homeInfo.fee)}
              valueNote={isPackage && homeInfo.fee ? 'por sessão' : undefined}
              selected={wantsHome}
              onPress={() => chooseHome(true)}
            />
          </View>
        ) : null}

        <View style={styles.dateSection}>
          <Text style={styles.sectionTitle}>Selecione uma data</Text>
          {(() => {
            // dias que nao podem ser escolhidos: passados, alem de 2 meses e sem atendimento
            const calToday = toLocalDateString(new Date());
            const lastDay = availableDays.length ? availableDays[availableDays.length - 1].date : calToday;
            const monthDays = new Date(calYear, calMonth + 1, 0).getDate();
            const calendarOff: string[] = [];
            for (let d = 1; d <= monthDays; d++) {
              const ds = ymd(calYear, calMonth, d);
              if (ds < calToday || ds > lastDay || isDayOff(ds)) {
                calendarOff.push(ds);
              }
            }
            return (
              <>
                <AgendaCalendar
                  entries={[]}
                  year={calYear}
                  month={calMonth}
                  onChangeMonth={(y: number, mo: number) => {
                    const first = ymd(y, mo, 1);
                    if (first < calToday.slice(0, 7) + '-01' || first > lastDay.slice(0, 7) + '-01') {
                      return;
                    }
                    setCalYear(y);
                    setCalMonth(mo);
                  }}
                  selectedDate={selectedDate || ''}
                  onSelectDate={(ds: string) => {
                    if (!calendarOff.includes(ds)) {
                      handleDateSelect(ds);
                    }
                  }}
                  today={calToday}
                  offDates={calendarOff}
                  statusColors={{}}
                  showLegend={false}
                />
                <Text style={styles.scrollHint}>Dias apagados: sem atendimento ou fora do prazo de 2 meses.</Text>
              </>
            );
          })()}
        </View>

        {selectedDate && (
          <View style={styles.timeSection}>
            <Text style={styles.sectionTitle}>Selecione um horário</Text>
            {loadingTimes ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color="#007AFF" />
                <Text style={styles.loadingText}>Carregando horários disponíveis...</Text>
              </View>
            ) : availableTimeSlots.length === 0 ? (
              <Text style={styles.loadingText}>Sem horários livres neste dia. Escolha outro dia.</Text>
            ) : (
              <View style={styles.timeSlotsContainer}>
                {availableTimeSlots.map((slot) => (
                  <TouchableOpacity
                    key={slot.time}
                    style={[
                      styles.timeSlot,
                      !slot.available && styles.unavailableTimeSlot,
                      selectedTime === slot.time && styles.selectedTimeSlot,
                    ]}
                    onPress={() => slot.available && handleTimeSelect(slot.time)}
                    disabled={!slot.available}
                  >
                    <Text style={[
                      styles.timeText,
                      !slot.available && styles.unavailableTimeText,
                      selectedTime === slot.time && styles.selectedTimeText,
                    ]}>
                      {slot.time}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity
          style={[
            styles.continueButton,
            (isPackage
              ? selectedSessions.length !== requiredSessions
              : (!selectedDate || !selectedTime)
            ) && styles.disabledButton,
          ]}
          onPress={handleContinue}
          disabled={isPackage
            ? selectedSessions.length !== requiredSessions
            : (!selectedDate || !selectedTime)
          }
        >
          <Text style={styles.continueButtonText}>
            {isPackage
              ? `Continuar (${selectedSessions.length}/${requiredSessions})`
              : 'Continuar'
            }
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.lightGray,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.lightGray,
    justifyContent: 'center',
    alignItems: 'center',
  },
  backButtonText: {
    fontSize: 24,
    color: colors.text,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.text,
  },
  placeholder: {
    width: 40,
  },
  content: {
    flex: 1,
    padding: 16,
  },
  appointmentInfo: {
    backgroundColor: colors.white,
    borderRadius: 10,
    padding: 16,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  infoTitle: {
    fontSize: 14,
    color: colors.lightText,
    marginBottom: 4,
  },
  infoValue: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.text,
    marginBottom: 12,
  },
  dateSection: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.text,
    marginBottom: 16,
  },
  daysContainer: {
    paddingRight: 16,
  },
  dayCard: {
    width: 70,
    height: 90,
    borderRadius: 10,
    backgroundColor: colors.white,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  scrollHint: {
    fontSize: 12,
    color: colors.lightText,
    marginTop: 6,
  },
  dayOffCard: {
    opacity: 0.35,
  },
  selectedDayCard: {
    backgroundColor: colors.action,
  },
  weekdayText: {
    fontSize: 14,
    color: colors.lightText,
    marginBottom: 4,
  },
  dayText: {
    fontSize: 24,
    fontWeight: 'bold',
    color: colors.text,
    marginBottom: 4,
  },
  monthText: {
    fontSize: 14,
    color: colors.lightText,
  },
  selectedText: {
    color: colors.white,
  },
  timeSection: {
    marginBottom: 24,
  },
  timeSlotsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  timeSlot: {
    width: '30%',
    height: 50,
    borderRadius: 10,
    backgroundColor: colors.white,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  unavailableTimeSlot: {
    backgroundColor: colors.lightGray,
    opacity: 0.6,
  },
  selectedTimeSlot: {
    backgroundColor: colors.action,
  },
  timeText: {
    fontSize: 16,
    color: colors.text,
  },
  unavailableTimeText: {
    color: colors.lightText,
  },
  selectedTimeText: {
    color: colors.white,
  },
  footer: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: colors.lightGray,
  },
  continueButton: {
    backgroundColor: colors.action,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  disabledButton: {
    backgroundColor: colors.lightGray,
  },
  continueButtonText: {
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
  selectedSessionsSection: {
    backgroundColor: colors.white,
    borderRadius: 10,
    padding: 16,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  sessionItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: colors.lightGray,
    borderRadius: 8,
    marginBottom: 8,
  },
  sessionInfo: {
    flex: 1,
  },
  sessionDate: {
    fontSize: 14,
    fontWeight: 'bold',
    color: colors.text,
  },
  sessionTime: {
    fontSize: 14,
    color: colors.lightText,
    marginTop: 2,
  },
  removeSessionButton: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.brandRed,
    justifyContent: 'center',
    alignItems: 'center',
  },
  removeSessionText: {
    fontSize: 16,
    color: colors.white,
    fontWeight: 'bold',
  },
});

export default AppointmentDateTimeScreen;
