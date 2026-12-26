import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import Icon from 'react-native-vector-icons/MaterialIcons';
import { colors } from '../../constants/colors';
import { AppStackParamList } from '../../types/types';
import { useAuth } from '../auth/context/AuthContext';
import CreateBusinessCard from './components/CreateBusinessCard';
import { useChatUnreadCount } from '../../hooks/useChatUnreadCount';
import { doc, firebaseDb, onSnapshot } from '../../config/firebase';
import { isHomeOnly, isPetShop } from '../../services/petServices';

type BusinessHubNavigationProp = StackNavigationProp<AppStackParamList>;

const menuItems = [
  { id: 'dashboard', label: 'Dashboard', icon: 'dashboard', screen: 'DashboardScreen' },
  { id: 'services', label: 'Gerenciar Serviços', icon: 'content-cut', screen: 'ServiceManagement' },
  { id: 'professionals', label: 'Gerenciar Profissionais', icon: 'group', screen: 'ProfessionalManagementScreen' },
  { id: 'promotions', label: 'Gerenciar Promoções', icon: 'local-offer', screen: 'PromotionManagement' },
  { id: 'chats', label: 'Mensagens', icon: 'chat', screen: 'ChatManagementScreen' },
  { id: 'reports', label: 'Relatórios Financeiros', icon: 'assessment', screen: 'FinancialReportsScreen' },
  { id: 'reviews', label: 'Gerenciar Avaliações', icon: 'star-rate', screen: 'ReviewsManagementScreen' },
  { id: 'settings', label: 'Configurações do Negócio', icon: 'settings', screen: 'BusinessSettingsScreen' },
  { id: 'subscription', label: 'Minha Assinatura', icon: 'card-membership', screen: 'OwnerSubscription' },
] as const;

// so aparecem para pet shops, depois de Promocoes
const homeItem = { id: 'homeService', label: 'Onde você atende', icon: 'home', screen: 'HomeService' } as const;
const transportItem = { id: 'petTransport', label: 'Leva e traz', icon: 'directions-car', screen: 'PetTransport' } as const;

const BusinessHubScreen: React.FC = () => {
  const navigation = useNavigation<BusinessHubNavigationProp>();
  const { user, refreshUser, signOut, isAdmin } = useAuth();
  const chatUnread = useChatUnreadCount(user?.uid);
  const businessId = user?.businessId;
  const [business, setBusiness] = useState<Record<string, any> | null>(null);

  useEffect(() => {
    setBusiness(null);
    if (!businessId) {
      return;
    }
    return onSnapshot(
      doc(firebaseDb, 'businesses', businessId),
      (snap: { data: () => Record<string, any> | undefined }) => setBusiness(snap.data() || null),
      () => undefined,
    );
  }, [businessId]);

  const petItems = !isPetShop(business) ? [] : isHomeOnly(business) ? [homeItem] : [homeItem, transportItem];
  const petIndex = menuItems.findIndex((item) => item.id === 'promotions') + 1;
  const items = [...menuItems.slice(0, petIndex), ...petItems, ...menuItems.slice(petIndex)];

  const handleBusinessCreated = () => {
    if (refreshUser) {
      refreshUser();
    }
  };

  const handleLogout = async () => {
    try {
      await signOut();
    } catch {
      // Erro ao sair pode ser tratado aqui futuramente
    }
  };

  if (!user?.businessId) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.centerContainer}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Meu Negócio</Text>
        </View>
        <CreateBusinessCard onBusinessCreated={handleBusinessCreated} />
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Meu Negócio</Text>
      </View>
      <View style={styles.menuContainer}>
        {isAdmin && (
          <TouchableOpacity
            style={[styles.menuItem, styles.adminItem]}
            onPress={() => navigation.navigate('AdminPanel')}
          >
            <Icon name="admin-panel-settings" size={24} color={colors.brandRed} style={styles.menuIcon} />
            <Text style={[styles.menuText, styles.adminText]}>Painel Admin</Text>
            <Icon name="chevron-right" size={24} color={colors.lightText} />
          </TouchableOpacity>
        )}
        {items.map((item) => (
          <TouchableOpacity
            key={item.id}
            style={styles.menuItem}
            onPress={() => navigation.navigate(item.screen)}
          >
            <Icon name={item.icon} size={24} color={colors.primary} style={styles.menuIcon} />
            <Text style={styles.menuText}>{item.label}</Text>
            {item.id === 'chats' && chatUnread > 0 ? (
              <View style={styles.menuBadge}>
                <Text style={styles.menuBadgeText}>{chatUnread > 99 ? '99+' : chatUnread}</Text>
              </View>
            ) : null}
            <Icon name="chevron-right" size={24} color={colors.lightText} />
          </TouchableOpacity>
        ))}
        <TouchableOpacity
          style={[styles.menuItem, styles.logoutButton]}
          onPress={handleLogout}
        >
          <Icon name="exit-to-app" size={24} color={colors.error} style={styles.menuIcon} />
          <Text style={[styles.menuText, styles.logoutText]}>Sair</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  adminItem: {
    borderWidth: 1,
    borderColor: colors.brandRed,
  },
  adminText: {
    color: colors.brandRed,
    fontWeight: '600',
  },
  header: {
    padding: 20,
    backgroundColor: colors.primary,
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.white,
  },
  centerContainer: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  menuContainer: {
    padding: 10,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    paddingVertical: 15,
    paddingHorizontal: 20,
    borderRadius: 8,
    marginBottom: 10,
    elevation: 2,
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  menuBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  menuBadgeText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: 'bold',
  },
  menuIcon: {
    marginRight: 15,
  },
  menuText: {
    flex: 1,
    fontSize: 16,
    color: colors.text,
  },
  logoutButton: {
    marginTop: 20,
    borderTopWidth: 1,
    borderTopColor: colors.lightGray,
    paddingTop: 20,
  },
  logoutText: {
    color: colors.error,
    fontWeight: '500',
  },
});

export default BusinessHubScreen;
