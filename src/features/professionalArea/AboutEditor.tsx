// src/features/professionalArea/AboutEditor.tsx
// O profissional edita o proprio texto de apresentacao e o Instagram.
import React, { useState } from 'react';
import { ActivityIndicator, Alert, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialIcons';
import { doc, serverTimestamp, updateDoc } from '@react-native-firebase/firestore';
import { firebaseDb } from '../../config/firebase';
import { colors } from '../../constants/colors';

const MAX_BIO = 500;

// "@perfil", "perfil" ou o link viram "@perfil"; vazio: null; invalido: undefined (igual ao site)
const cleanInstagram = (text: string): string | null | undefined => {
  if (!text.trim()) {
    return null;
  }
  const h = text.trim().replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, '').replace(/[/?#].*$/, '').replace(/^@/, '').trim();
  return /^[A-Za-z0-9._]{1,30}$/.test(h) ? `@${h}` : undefined;
};

interface Props {
  visible: boolean;
  onClose: () => void;
  professionalId: string;
  bio: string;
  instagram: string;
}

const AboutEditor: React.FC<Props> = ({ visible, onClose, professionalId, bio: savedBio, instagram: savedInstagram }) => {
  const [bio, setBio] = useState(savedBio);
  const [insta, setInsta] = useState(savedInstagram);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const instagram = cleanInstagram(insta);
    if (instagram === undefined) {
      Alert.alert('Confira o Instagram', 'Use só o nome do perfil, como @seuperfil.');
      return;
    }
    if (bio.trim().length > MAX_BIO) {
      Alert.alert('Texto muito longo', `A apresentação pode ter até ${MAX_BIO} letras.`);
      return;
    }
    try {
      setBusy(true);
      await updateDoc(doc(firebaseDb, 'professionals', professionalId), { bio: bio.trim(), instagram, updatedAt: serverTimestamp() });
      onClose();
    } catch {
      Alert.alert('Erro', 'Não foi possível salvar. Tente de novo.');
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Icon name="arrow-back" size={24} color={colors.white} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Apresentação e Instagram</Text>
          <View style={styles.headerSpacer} />
        </View>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.tip}>Os clientes veem na sua galeria, na página do estabelecimento.</Text>
          <Text style={styles.label}>Apresentação</Text>
          <TextInput
            style={[styles.input, styles.bio]}
            value={bio}
            onChangeText={setBio}
            maxLength={MAX_BIO}
            multiline
            placeholder="Conte sua experiência e o que você faz de melhor"
            placeholderTextColor={colors.lightText}
          />
          <Text style={styles.count}>{`${bio.length} de ${MAX_BIO}`}</Text>
          <Text style={styles.label}>Instagram</Text>
          <TextInput
            style={styles.input}
            value={insta}
            onChangeText={setInsta}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="@seuperfil"
            placeholderTextColor={colors.lightText}
          />
          <TouchableOpacity style={styles.save} onPress={save} disabled={busy}>
            {busy ? <ActivityIndicator size="small" color={colors.white} /> : <Text style={styles.saveText}>Salvar</Text>}
          </TouchableOpacity>
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16, backgroundColor: colors.primary },
  headerTitle: { flex: 1, textAlign: 'center', color: colors.white, fontSize: 18, fontWeight: 'bold' },
  headerSpacer: { width: 24 },
  content: { padding: 16, paddingBottom: 40 },
  tip: { fontSize: 13, color: colors.lightText, marginBottom: 12, textAlign: 'center' },
  label: { fontSize: 14, fontWeight: 'bold', color: colors.text, marginTop: 8, marginBottom: 6 },
  input: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.lightGray, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: colors.text },
  bio: { minHeight: 120, textAlignVertical: 'top' },
  count: { fontSize: 12, color: colors.lightText, textAlign: 'right', marginTop: 4 },
  save: { backgroundColor: colors.action, borderRadius: 10, paddingVertical: 14, alignItems: 'center', marginTop: 20 },
  saveText: { color: colors.white, fontWeight: 'bold', fontSize: 16 },
});

export default AboutEditor;
