// Opcao de escolha unica (bolinha, titulo, explicacao e valor a direita).
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors } from '../constants/colors';

const OptionRow: React.FC<{
  label: string;
  sub?: string;
  value?: string;
  valueNote?: string;
  selected: boolean;
  onPress: () => void;
}> = ({ label, sub, value, valueNote, selected, onPress }) => (
  <TouchableOpacity
    style={[styles.row, selected && styles.rowActive]}
    onPress={onPress}
    accessibilityRole="radio"
    accessibilityState={{ checked: selected }}
  >
    <View style={[styles.dot, selected && styles.dotActive]}>
      {selected ? <View style={styles.dotInner} /> : null}
    </View>
    <View style={styles.flex}>
      <Text style={styles.label}>{label}</Text>
      {sub ? <Text style={styles.sub}>{sub}</Text> : null}
    </View>
    {value ? (
      <View style={styles.right}>
        <Text style={styles.value}>{value}</Text>
        {valueNote ? <Text style={styles.sub}>{valueNote}</Text> : null}
      </View>
    ) : null}
  </TouchableOpacity>
);

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.white, borderWidth: 1, borderColor: colors.gray, borderRadius: 10, padding: 12, marginBottom: 8 },
  rowActive: { borderColor: colors.action, backgroundColor: '#fbe3e8' },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.lightText, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  dotActive: { borderColor: colors.action },
  dotInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.action },
  flex: { flex: 1 },
  label: { fontSize: 15, fontWeight: '600', color: colors.text },
  sub: { fontSize: 12, color: colors.lightText, marginTop: 2 },
  right: { alignItems: 'flex-end', marginLeft: 8 },
  value: { fontSize: 14, fontWeight: 'bold', color: colors.action },
});

export default OptionRow;
