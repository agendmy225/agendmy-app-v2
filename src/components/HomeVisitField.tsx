// Encaixe na casa do cliente: chave liga/desliga (quando o dono atende nos dois lugares) e endereco.
import React from 'react';
import { StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { colors } from '../constants/colors';
import { brl, HomeOffer } from '../services/petServices';

const HomeVisitField: React.FC<{
  offer: HomeOffer;
  inHome: boolean;
  onToggle: (v: boolean) => void;
  address: string;
  onAddress: (v: string) => void;
}> = ({ offer, inHome, onToggle, address, onAddress }) => (
  <View style={styles.wrap}>
    {offer.mode === 'both' ? (
      <View style={styles.row}>
        <Text style={styles.toggleText}>Atender na casa do cliente</Text>
        <Switch
          value={inHome}
          onValueChange={onToggle}
          trackColor={{ true: colors.action, false: colors.gray }}
          thumbColor={colors.white}
          accessibilityLabel="Atender na casa do cliente"
        />
      </View>
    ) : null}
    {inHome ? (
      <>
        <Text style={styles.label}>{`Endereço do cliente${offer.fee ? ` (deslocamento ${brl(offer.fee)})` : ''}`}</Text>
        <TextInput
          style={styles.input}
          value={address}
          maxLength={200}
          onChangeText={onAddress}
          placeholder="Rua, número e bairro"
          placeholderTextColor={colors.placeholderText}
        />
      </>
    ) : null}
  </View>
);

const styles = StyleSheet.create({
  wrap: { marginTop: 12 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  toggleText: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.text },
  label: { fontSize: 13, fontWeight: '600', color: colors.text, marginTop: 8, marginBottom: 6 },
  input: { backgroundColor: colors.card, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colors.text },
});

export default HomeVisitField;
