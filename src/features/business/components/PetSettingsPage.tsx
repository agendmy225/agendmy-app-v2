// Base das telas "Leva e traz" e "Onde voce atende": cabecalho, carregamento e estilos.
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialIcons';
import { colors } from '../../../constants/colors';
import { Business, getBusinessById } from '../../../services/businesses';
import { useAuth } from '../../auth/context/AuthContext';

const PetSettingsPage: React.FC<{
  title: string;
  /** motivo para nao mostrar o formulario (ou null) */
  blocked: (b: Business) => string | null;
  children: (b: Business) => React.ReactNode;
}> = ({ title, blocked, children }) => {
  const navigation = useNavigation();
  const { user } = useAuth();
  const businessId = user?.businessId;
  const [business, setBusiness] = useState<Business | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const b = businessId ? await getBusinessById(businessId) : null;
      setBusiness(b);
      setFailed(!b);
    } catch {
      setFailed(true);
    }
  }, [businessId]);

  useEffect(() => {
    load();
  }, [load]);

  const reason = business ? blocked(business) : null;
  return (
    <KeyboardAvoidingView style={formStyles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={formStyles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} accessibilityLabel="Voltar" hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
          <Icon name="arrow-back" size={24} color={colors.white} />
        </TouchableOpacity>
        <Text style={formStyles.headerTitle}>{title}</Text>
        <View style={formStyles.headerSpacer} />
      </View>
      {failed ? (
        <View style={formStyles.center}>
          <Text style={formStyles.empty}>Não foi possível carregar os dados do seu negócio.</Text>
          <TouchableOpacity style={formStyles.button} onPress={load}>
            <Text style={formStyles.buttonText}>Tentar de novo</Text>
          </TouchableOpacity>
        </View>
      ) : !business ? (
        <View style={formStyles.center}><ActivityIndicator size="large" color={colors.primary} /></View>
      ) : reason ? (
        <View style={formStyles.center}><Text style={formStyles.empty}>{reason}</Text></View>
      ) : (
        <ScrollView contentContainerStyle={formStyles.content} keyboardShouldPersistTaps="handled">
          {children(business)}
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
};

export const formStyles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', padding: 18, backgroundColor: colors.primary },
  headerTitle: { flex: 1, textAlign: 'center', color: colors.white, fontSize: 20, fontWeight: 'bold' },
  headerSpacer: { width: 24 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  empty: { textAlign: 'center', color: colors.lightText, fontSize: 15, marginBottom: 16 },
  content: { padding: 16, paddingBottom: 40 },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.white, borderRadius: 12, padding: 16 },
  flex: { flex: 1 },
  cardTitle: { fontSize: 16, fontWeight: 'bold', color: colors.text },
  section: { fontSize: 17, fontWeight: 'bold', color: colors.text, marginTop: 20, marginBottom: 10 },
  label: { fontSize: 14, fontWeight: '600', color: colors.text, marginBottom: 6 },
  input: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.gray, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: colors.text, marginBottom: 12 },
  textArea: { minHeight: 70, textAlignVertical: 'top' },
  hint: { fontSize: 13, color: colors.lightText, lineHeight: 18 },
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.gray, marginRight: 8, marginBottom: 8 },
  chipActive: { backgroundColor: colors.action, borderColor: colors.action },
  chipText: { fontSize: 14, color: colors.text },
  chipTextActive: { color: colors.white, fontWeight: '600' },
  button: { backgroundColor: colors.action, borderRadius: 10, paddingVertical: 14, paddingHorizontal: 24, alignItems: 'center', marginTop: 24 },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: colors.white, fontSize: 16, fontWeight: 'bold' },
});

export default PetSettingsPage;
