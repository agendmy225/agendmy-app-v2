// src/features/business/HomeServiceScreen.tsx
// Onde voce atende: no proprio endereco, na casa do cliente (pet shop movel) ou nos dois.
import React, { useState } from 'react';
import { Alert, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { colors } from '../../constants/colors';
import OptionRow from '../../components/OptionRow';
import { Business } from '../../services/businesses';
import { HomeMode, homeOffer, inputMoney, isPetShop, parseMoney, saveHomeService } from '../../services/petServices';
import PetSettingsPage, { formStyles as styles } from './components/PetSettingsPage';

const MODES: [HomeMode, string, string][] = [
  ['shop', 'No meu endereço', 'O cliente leva o pet até você'],
  ['home', 'Na casa do cliente', 'Pet shop móvel. Seu endereço não aparece'],
  ['both', 'Nos dois', 'O cliente escolhe ao agendar'],
];
const TRAVEL: [number, string][] = [[0, 'Sem'], [15, '15 min'], [30, '30 min'], [45, '45 min'], [60, '1h']];

const Form: React.FC<{ business: Business }> = ({ business }) => {
  const h = business.homeService;
  const [mode, setMode] = useState<HomeMode>(homeOffer(business)?.mode || 'shop');
  const [fee, setFee] = useState(h ? inputMoney(h.fee) : '');
  const [travelMin, setTravelMin] = useState(h ? Number(h.travelMin) || 0 : 30);
  const [area, setArea] = useState(h?.area || '');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const value = parseMoney(fee);
    if (mode !== 'shop' && value === null) {
      Alert.alert('Confira a taxa', 'Preencha a taxa, até R$ 1.000,00. Use 0 para não cobrar.');
      return;
    }
    if (mode === 'home' && !(business.city && business.state)) {
      Alert.alert('Falta a cidade', 'Preencha antes a cidade e o estado em Configurações do Negócio.');
      return;
    }
    setBusy(true);
    try {
      await saveHomeService(business.id, { mode, fee: value ?? 0, travelMin, area: area.trim() });
      Alert.alert('Salvo', 'Onde você atende foi atualizado.');
    } catch {
      Alert.alert('Erro', 'Não foi possível salvar. Verifique sua internet e tente novamente.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {MODES.map(([m, label, sub]) => (
        <OptionRow key={m} label={label} sub={sub} selected={mode === m} onPress={() => setMode(m)} />
      ))}
      {mode !== 'shop' ? (
        <>
          <Text style={styles.section}>Atendimento em casa</Text>
          <Text style={styles.label}>Taxa de deslocamento (R$)</Text>
          <TextInput style={styles.input} keyboardType="decimal-pad" value={fee} onChangeText={setFee} placeholder="20,00" placeholderTextColor={colors.placeholderText} />
          <Text style={styles.hint}>Use 0 para não cobrar. Em pacotes, o valor é cobrado em cada sessão. A taxa não entra na comissão do profissional.</Text>
          <Text style={styles.section}>Tempo de deslocamento</Text>
          <View style={styles.chips}>
            {TRAVEL.map(([v, label]) => (
              <TouchableOpacity key={v} style={[styles.chip, travelMin === v && styles.chipActive]} onPress={() => setTravelMin(v)}>
                <Text style={[styles.chipText, travelMin === v && styles.chipTextActive]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.hint}>Fica reservado na agenda entre um cliente e outro. Vale para os próximos agendamentos.</Text>
          <Text style={styles.section}>Região atendida</Text>
          <Text style={styles.label}>Onde você atende</Text>
          <TextInput style={[styles.input, styles.textArea]} multiline maxLength={200} value={area} onChangeText={setArea} placeholder="Ex.: Somente em Marília" placeholderTextColor={colors.placeholderText} />
          {mode === 'home' ? (
            <Text style={styles.hint}>Os clientes veem só a sua cidade. A rua fica guardada e volta se você mudar de opção.</Text>
          ) : null}
        </>
      ) : null}
      <TouchableOpacity style={[styles.button, busy && styles.buttonDisabled]} disabled={busy} onPress={save}>
        <Text style={styles.buttonText}>{busy ? 'Salvando...' : 'Salvar'}</Text>
      </TouchableOpacity>
    </>
  );
};

const blocked = (b: Business) =>
  (isPetShop(b) ? null : 'Esta opção é só para estabelecimentos da categoria Pet Shops.');

const HomeServiceScreen: React.FC = () => (
  <PetSettingsPage title="Onde você atende" blocked={blocked}>
    {(b) => <Form key={b.id} business={b} />}
  </PetSettingsPage>
);

export default HomeServiceScreen;
