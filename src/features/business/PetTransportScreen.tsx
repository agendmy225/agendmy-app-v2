// src/features/business/PetTransportScreen.tsx
// Leva e traz: o dono do pet shop liga, define os valores e a regiao atendida.
import React, { useState } from 'react';
import { Alert, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { colors } from '../../constants/colors';
import { Business } from '../../services/businesses';
import { inputMoney, isHomeOnly, isPetShop, parseMoney, savePetTransport } from '../../services/petServices';
import PetSettingsPage, { formStyles as styles } from './components/PetSettingsPage';

const Form: React.FC<{ business: Business }> = ({ business }) => {
  const t = business.petTransport;
  const [enabled, setEnabled] = useState(t?.enabled === true);
  const [roundTrip, setRoundTrip] = useState(t ? inputMoney(t.roundTrip) : '');
  const [oneWay, setOneWay] = useState(t ? inputMoney(t.oneWay) : '');
  const [area, setArea] = useState(t?.area || '');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const both = parseMoney(roundTrip);
    const one = parseMoney(oneWay);
    if (enabled && (both === null || one === null)) {
      Alert.alert('Confira os valores', 'Preencha os dois valores, até R$ 1.000,00. Use 0 para grátis.');
      return;
    }
    setBusy(true);
    try {
      await savePetTransport(business.id, { enabled, roundTrip: both ?? 0, oneWay: one ?? 0, area: area.trim() });
      Alert.alert('Salvo', enabled ? 'Leva e traz ligado.' : 'Leva e traz desligado.');
    } catch {
      Alert.alert('Erro', 'Não foi possível salvar. Verifique sua internet e tente novamente.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <View style={styles.card}>
        <View style={styles.flex}>
          <Text style={styles.cardTitle}>Oferecer leva e traz</Text>
          <Text style={styles.hint}>Os clientes escolhem ao agendar</Text>
        </View>
        <Switch
          value={enabled}
          onValueChange={setEnabled}
          trackColor={{ true: colors.action, false: colors.gray }}
          thumbColor={colors.white}
          accessibilityLabel="Oferecer leva e traz"
        />
      </View>
      {enabled ? (
        <>
          <Text style={styles.section}>Valores</Text>
          <Text style={styles.label}>Buscar e entregar, ida e volta (R$)</Text>
          <TextInput style={styles.input} keyboardType="decimal-pad" value={roundTrip} onChangeText={setRoundTrip} placeholder="25,00" placeholderTextColor={colors.placeholderText} />
          <Text style={styles.label}>Só buscar ou só entregar (R$)</Text>
          <TextInput style={styles.input} keyboardType="decimal-pad" value={oneWay} onChangeText={setOneWay} placeholder="15,00" placeholderTextColor={colors.placeholderText} />
          <Text style={styles.hint}>Use 0 para oferecer grátis. Em pacotes, o valor é cobrado em cada sessão. A taxa não entra na comissão do profissional.</Text>
          <Text style={styles.section}>Região atendida</Text>
          <Text style={styles.label}>Onde você busca e entrega</Text>
          <TextInput style={[styles.input, styles.textArea]} multiline maxLength={200} value={area} onChangeText={setArea} placeholder="Ex.: Somente em Marília" placeholderTextColor={colors.placeholderText} />
          <Text style={styles.hint}>O horário agendado é o do atendimento. Combine com o cliente a hora de buscar o pet.</Text>
        </>
      ) : null}
      <TouchableOpacity style={[styles.button, busy && styles.buttonDisabled]} disabled={busy} onPress={save}>
        <Text style={styles.buttonText}>{busy ? 'Salvando...' : 'Salvar'}</Text>
      </TouchableOpacity>
    </>
  );
};

const blocked = (b: Business) => {
  if (!isPetShop(b)) {
    return 'O leva e traz é só para estabelecimentos da categoria Pet Shops.';
  }
  return isHomeOnly(b) ? 'Você atende só na casa do cliente, então o leva e traz não é necessário.' : null;
};

const PetTransportScreen: React.FC = () => (
  <PetSettingsPage title="Leva e traz" blocked={blocked}>
    {(b) => <Form key={b.id} business={b} />}
  </PetSettingsPage>
);

export default PetTransportScreen;
