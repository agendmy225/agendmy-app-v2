// Aviso no card do agendamento: leva e traz ou atendimento na casa do cliente.
// "staff": quem vai ate o endereco ve o botao de rota e o tempo reservado.
import React from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialIcons';
import { colors } from '../constants/colors';
import { addressUrl, ApptExtra, TRANSPORT_LABEL } from '../services/petServices';

const TransportBox: React.FC<{ appt: ApptExtra; staff?: boolean }> = ({ appt, staff }) => {
  const { transport, homeVisit, travelMin } = appt;
  const info = homeVisit || transport;
  if (!info) {
    return null;
  }
  const address = info.address || '';
  const title = homeVisit
    ? (staff ? 'Atender na casa do cliente' : 'Atendimento na sua casa')
    : `Leva e traz: ${((transport && TRANSPORT_LABEL[transport.type]) || '').toLowerCase()}`;
  return (
    <View style={styles.box}>
      <View style={styles.row}>
        <Icon name={homeVisit ? 'home' : 'directions-car'} size={18} color={colors.action} />
        <Text style={styles.title}>{title}</Text>
      </View>
      {address ? <Text style={styles.text}>{address}</Text> : null}
      {address && info.reference ? <Text style={styles.small}>{info.reference}</Text> : null}
      {staff && homeVisit && travelMin ? (
        <Text style={styles.small}>{`${travelMin} min reservados para o deslocamento`}</Text>
      ) : null}
      {staff && address ? (
        <TouchableOpacity style={styles.route} onPress={() => Linking.openURL(addressUrl(address)).catch(() => undefined)}>
          <Icon name="directions" size={18} color={colors.action} />
          <Text style={styles.routeText}>Rota</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  box: { backgroundColor: '#fbe3e8', borderRadius: 10, padding: 10, marginTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, fontSize: 14, fontWeight: 'bold', color: colors.action, marginLeft: 6 },
  text: { fontSize: 14, color: colors.text, marginTop: 4 },
  small: { fontSize: 12, color: colors.lightText, marginTop: 2 },
  route: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', backgroundColor: colors.white, borderWidth: 1, borderColor: colors.action, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6, marginTop: 8 },
  routeText: { color: colors.action, fontWeight: '600', marginLeft: 4 },
});

export default TransportBox;
