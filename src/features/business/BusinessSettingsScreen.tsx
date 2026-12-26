import { Picker } from '@react-native-picker/picker';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { addDoc, collection, doc, firestore, getDoc, getDocs, limit, query, serverTimestamp, updateDoc, where } from '../../config/firebase';
import { useCategories } from '../../services/categories';
import { colors } from '../../constants/colors';
import { useAuth } from '../auth/context/AuthContext';
import { getCoordinatesFromAddress } from '../../services/maps';
import { cityCenter, isHomeOnly, PRIVATE_ADDRESS } from '../../services/petServices';
import { getAddressFromCep, formatCep } from '../../services/cep';
import {
  deleteImageFromFirebase,
  selectAndUploadImage,
  uploadImageToFirebase,
} from '../../services/imageUpload';
import StorageImage from '../../components/common/StorageImage';
import ImageCropModal from '../../components/common/ImageCropModal';
import { launchImageLibrary } from 'react-native-image-picker';
import BusinessGallerySection from './components/BusinessGallerySection';
import Config from 'react-native-config';

interface BusinessSettings {
  id?: string;
  name: string;
  description: string;
  address: string;
  addressNumber: string;
  addressComplement?: string;
  zipCode?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  phone: string;
  instagram?: string;
  email: string;
  logo: string;
  coverImage: string;
  category: string;
  location?: {
    latitude: number;
    longitude: number;
  };
  workingHours: {
    [day: string]: {
      open: boolean;
      start: string;
      end: string;
    };
  };
  policies: {
    cancellationTimeLimit: number; // horas antes do agendamento
    cancellationFee: number; // percentual do valor
    noShowFee: number; // percentual do valor
    advanceBookingLimit: number; // dias
  }; notifications: {
    confirmationEnabled: boolean;
    reminderEnabled: boolean;
    reminderTime: number; // horas antes do agendamento
  };
  paymentMethods: {
    cash: boolean;
    creditCard: boolean;
    debitCard: boolean;
    pix: boolean;
    transfer: boolean;
    inApp: boolean;
  };
  defaultCommissionRate: number; // taxa padrão de comissão (0-1)
  gallery?: string[];
  galleryVideo?: string;
}

const BusinessSettingsScreen: React.FC = () => {
  const { user, signOut } = useAuth(); // Adicionar signOut
  const categoryList = useCategories();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [businessId, setBusinessId] = useState<string | null>(null);

  // Estados para upload de imagens
  const [logoUploadProgress, setLogoUploadProgress] = useState<number | null>(null);
  const [coverUploadProgress, setCoverUploadProgress] = useState<number | null>(null);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [cropModalVisible, setCropModalVisible] = useState(false);
  const [cropImageUri, setCropImageUri] = useState<string | null>(null);
  const [cropConfig, setCropConfig] = useState<{
    aspectRatio: number;
    outputWidth: number;
    outputHeight: number;
    storageKey: string;
    onSuccess: (url: string, path: string) => void;
    title: string;
    instruction?: string;
  } | null>(null);
  const [settings, setSettings] = useState<BusinessSettings>({
    name: '',
    description: '',
    address: '',
    addressNumber: '',
    addressComplement: '',
    zipCode: '',
    neighborhood: '',
    city: '',
    state: '',
    phone: '',
          instagram: '',
    email: '',
    logo: 'https://via.placeholder.com/150',
    coverImage: 'https://via.placeholder.com/500x200',
    category: '',
    workingHours: {
      monday: { open: true, start: '09:00', end: '18:00' },
      tuesday: { open: true, start: '09:00', end: '18:00' },
      wednesday: { open: true, start: '09:00', end: '18:00' },
      thursday: { open: true, start: '09:00', end: '18:00' },
      friday: { open: true, start: '09:00', end: '18:00' },
      saturday: { open: true, start: '09:00', end: '14:00' },
      sunday: { open: false, start: '09:00', end: '18:00' },
    },
    policies: {
      cancellationTimeLimit: 24,
      cancellationFee: 0.5,
      noShowFee: 1.0,
      advanceBookingLimit: 30,
    }, notifications: {
      confirmationEnabled: true,
      reminderEnabled: true,
      reminderTime: 24,
    },
    paymentMethods: {
      cash: true,
      creditCard: true,
      debitCard: true,
      pix: true,
      transfer: false,
      inApp: false,
    },
    defaultCommissionRate: 0.5,
    gallery: [],
    galleryVideo: '',
  });
  // pet shop que so atende na casa do cliente: a rua fica guardada e nao aparece aqui
  const [homeOnly, setHomeOnly] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activeSection, setActiveSection] = useState('general');

  const handleSignOut = async () => {
    try {
      await signOut();
      // A navegação para a tela de login/welcome será tratada pelo AppNavigator
    } catch {
      Alert.alert('Erro', 'Não foi possível fazer logout. Tente novamente.');
    }
  };

  const fetchBusinessId = React.useCallback(async () => { // Envolver com useCallback
    if (!user) { return; }

    try {      // Buscar o ID do estabelecimento do proprietário atual
      const businessSnapshot = await getDocs(
        query(
          collection(firestore, 'businesses'),
          where('ownerId', '==', user.uid),
          limit(1),
        ),
      );

      if (!businessSnapshot.empty) {
        const businessDoc = businessSnapshot.docs[0];
        setBusinessId(businessDoc.id);
      } else {
        // Se não encontrar um estabelecimento, criar um novo com dados padrão
        const newBusinessData = {
          ownerId: user.uid,
          name: `Negócio de ${user.displayName || user.email}`,
          description: 'Descrição do seu novo estabelecimento.',
          address: '',
          addressNumber: '',
          addressComplement: '',
          phone: '',
          instagram: '',
          email: user.email || '',
          logo: 'https://via.placeholder.com/150',
          coverImage: 'https://via.placeholder.com/500x200',
          category: '',
          active: true,
          rating: 0,
          reviewCount: 0,
          workingHours: {
            monday: { open: true, start: '09:00', end: '18:00' },
            tuesday: { open: true, start: '09:00', end: '18:00' },
            wednesday: { open: true, start: '09:00', end: '18:00' },
            thursday: { open: true, start: '09:00', end: '18:00' },
            friday: { open: true, start: '09:00', end: '18:00' },
            saturday: { open: true, start: '09:00', end: '14:00' },
            sunday: { open: false, start: '09:00', end: '18:00' },
          },
          policies: {
            cancellationTimeLimit: 24,
            cancellationFee: 0.5,
            noShowFee: 1.0,
            advanceBookingLimit: 30,
          },
          notifications: {
            confirmationEnabled: true,
            reminderEnabled: true,
            reminderTime: 24,
          },
          paymentMethods: {
            cash: true,
            creditCard: true,
            debitCard: true,
            pix: true,
            transfer: false,
            inApp: false,
          },
          defaultCommissionRate: 0.5,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        const newBusinessRef = await addDoc(collection(firestore, 'businesses'), newBusinessData);
        setBusinessId(newBusinessRef.id);
      }
    } catch (error) {
      console.error("Erro ao buscar ou criar negócio:", error);
      Alert.alert("Erro", "Não foi possível carregar ou criar os dados do seu negócio.");
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetchBusinessId();
  }, [fetchBusinessId]); // Adicionar fetchBusinessId como dependência

  const loadBusinessSettings = React.useCallback(async () => {
    if (!businessId) { return; }

    try {
      setLoading(true);      // Buscar configurações do estabelecimento
      const businessDoc = await getDoc(doc(firestore, 'businesses', businessId));

      if (businessDoc.exists()) {
        const businessData = businessDoc.data() as BusinessSettings;        // Garantir que todos os campos existam
        // Usar uma cópia do estado 'settings' para evitar referências stale no merge
        setHomeOnly(isHomeOnly(businessData));
        setSettings(prevSettings => ({
          id: businessDoc.id,
          name: businessData.name || prevSettings.name,
          description: businessData.description || prevSettings.description,
          address: businessData.address || prevSettings.address,
          addressNumber: businessData.addressNumber || prevSettings.addressNumber,
          addressComplement: businessData.addressComplement || prevSettings.addressComplement,
          zipCode: businessData.zipCode || prevSettings.zipCode || '',
          neighborhood: businessData.neighborhood || prevSettings.neighborhood || '',
          city: businessData.city || prevSettings.city || '',
          state: businessData.state || prevSettings.state || '',
          phone: businessData.phone || prevSettings.phone,
          instagram: businessData.instagram || prevSettings.instagram || '',
          email: businessData.email || prevSettings.email,
          logo: businessData.logo || prevSettings.logo,
          coverImage: businessData.coverImage || prevSettings.coverImage,
          category: businessData.category || prevSettings.category,
          workingHours: businessData.workingHours || prevSettings.workingHours,
          policies: {
            ...prevSettings.policies,
            ...(businessData.policies || {}),
          },
          notifications: {
            ...prevSettings.notifications,
            ...(businessData.notifications || {}),
          },
          paymentMethods: {
            ...prevSettings.paymentMethods,
            ...(businessData.paymentMethods || {}),
          },
          gallery: businessData.gallery || prevSettings.gallery || [],
          galleryVideo: businessData.galleryVideo || prevSettings.galleryVideo || '',
          defaultCommissionRate: businessData.defaultCommissionRate !== undefined
            ? businessData.defaultCommissionRate
            : prevSettings.defaultCommissionRate,
        }));
      }

      setLoading(false);
    } catch (error) {
      console.error("Erro ao carregar configurações do negócio:", error);
      setLoading(false);
    }
  }, [businessId]); // Remover settings daqui, pois usamos prevSettings

  useEffect(() => {
    if (businessId) {
      loadBusinessSettings();
    }
  }, [businessId, loadBusinessSettings]);


  const onRefresh = React.useCallback(async () => { // Envolver com useCallback
    setRefreshing(true);
    await loadBusinessSettings();
    setRefreshing(false);
  }, [loadBusinessSettings]); // Adicionar loadBusinessSettings como dependência
  const handleSaveSettings = async () => {
    if (!businessId) { return; }

    try {
      setSaving(true);      // Validar dados
      if (!settings.name.trim()) {
        Alert.alert('Erro', 'O nome do estabelecimento é obrigatório.');
        setSaving(false);
        return;
      }

      if (!settings.category || settings.category.trim() === '') {
        Alert.alert('Erro', 'A categoria do estabelecimento é obrigatória.');
        setSaving(false);
        return;
      }

      // cidade e estado sao usados para mostrar o negocio aos clientes da cidade
      if (!settings.city || !settings.city.trim() || !settings.state || !settings.state.trim()) {
        Alert.alert('Endereço incompleto', 'Preencha a cidade e o estado (UF). Eles são usados para mostrar seu negócio aos clientes da sua cidade.');
        setSaving(false);
        return;
      }

      // Preparar dados para salvar
      const dataToSave: Record<string, any> = {
        ...settings,
        updatedAt: serverTimestamp(),
      };
      const businessDocRef = doc(firestore, 'businesses', businessId);
      const current = (await getDoc(businessDocRef)).data() || {};
      const onlyHome = isHomeOnly(current);
      let mapResult = ''; // onde o endereco foi achado no mapa      // Geocodificação automática do endereço
      if (onlyHome || homeOnly) {
        // so atende na casa do cliente: a rua nao volta para o cadastro publico
        // (e, se a opcao mudou com esta tela aberta, nao apaga a rua que acabou de voltar)
        PRIVATE_ADDRESS.forEach((k) => { delete dataToSave[k]; });
        if (settings.city !== current.city || settings.state !== current.state) {
          const center = onlyHome ? await cityCenter(settings.city, settings.state) : null;
          if (center) {
            dataToSave.location = center;
          }
        }
      } else if (settings.address && settings.address.trim()) {
        try {
          // Concatenar endereço completo para geocodificação
          let fullAddress = settings.address.trim();
          if (settings.addressNumber && settings.addressNumber.trim()) {
            fullAddress += `, ${settings.addressNumber.trim()}`;
          }
          if (settings.neighborhood && settings.neighborhood.trim()) {
            fullAddress += `, ${settings.neighborhood.trim()}`;
          }
          if (settings.city && settings.city.trim()) {
            fullAddress += `, ${settings.city.trim()}`;
          }
          if (settings.state && settings.state.trim()) {
            fullAddress += ` - ${settings.state.trim()}`;
          }

          console.log('[BusinessSettings] geocoding endereço:', fullAddress);
          const coordinates = await getCoordinatesFromAddress(fullAddress);
          console.log('[BusinessSettings] coordinates recebidas:', coordinates);
          if (coordinates) {
            dataToSave.location = {
              latitude: coordinates.latitude,
              longitude: coordinates.longitude,
            };
            mapResult = coordinates.address || 'encontrado';
          } else {
            mapResult = 'nao-encontrado';
          }
        } catch (error) {
          console.error("Erro ao validar endereço:", error);
          Alert.alert(
            'Aviso',
            'Erro ao validar o endereço. O negócio pode não aparecer corretamente no mapa.',
            [{ text: 'OK' }],
          );
        }
      }      // Atualizar configurações no Firestore
      await updateDoc(businessDocRef, dataToSave);

      setHasChanges(false);
      if (mapResult && mapResult !== 'nao-encontrado') { Alert.alert('Configurações salvas', `Seu endereço foi encontrado no mapa:\n\n${mapResult}\n\nO mapa dos clientes atualiza em até 1 minuto.`); } else if (mapResult === 'nao-encontrado') { Alert.alert('Configurações salvas', 'Mas o endereço não foi encontrado no mapa. O pin continua no lugar anterior. Confira rua, número, bairro, cidade e UF.'); } else { Alert.alert('Sucesso', 'Configurações salvas!'); }

      setSaving(false);
    } catch (error) {
      console.error("Erro ao salvar configurações:", error);
      Alert.alert('Erro', 'Ocorreu um erro ao salvar as configurações. Tente novamente.');
      setSaving(false);
    }
  };

  const updateSettings = <K extends keyof BusinessSettings>(field: K, value: BusinessSettings[K]) => {
    setSettings(prev => ({
      ...prev,
      [field]: value,
    }));
    setHasChanges(true);
  };

  const updateNestedSettings = <K extends keyof BusinessSettings, SubK extends keyof BusinessSettings[K]>(
    category: K,
    field: SubK,
    value: BusinessSettings[K][SubK],
  ) => {
    setSettings(prev => ({
      ...prev,
      [category]: {
        ...(prev[category] as object),
        [field]: value,
      },
    }));
    setHasChanges(true);
  };

  const updateWorkingHours = (day: string, field: 'open' | 'start' | 'end', value: string | boolean) => {
    setSettings(prev => ({
      ...prev,
      workingHours: {
        ...prev.workingHours,
        [day]: {
          ...prev.workingHours[day],
          [field]: value,
        },
      },
    }));
    setHasChanges(true);
  };
  const startImageCrop = async (
    aspectRatio: number,
    outputWidth: number,
    outputHeight: number,
    storageKey: string,
    title: string,
    instruction: string,
    onSuccess: (url: string, path: string) => void,
  ) => {
    launchImageLibrary(
      {
        mediaType: 'photo',
        includeBase64: false,
        quality: 1,
      },
      (response) => {
        if (response.didCancel || response.errorMessage) {
          return;
        }
        const asset = response.assets?.[0];
        if (!asset?.uri) return;

        console.log('[startImageCrop] Salvando cropConfig, tipo de onSuccess:', typeof onSuccess);
        const configToSave = {
          aspectRatio,
          outputWidth,
          outputHeight,
          storageKey,
          title,
          instruction,
          onSuccess,
        };
        console.log('[startImageCrop] configToSave keys:', Object.keys(configToSave));
        console.log('[startImageCrop] onSuccess no objeto:', typeof configToSave.onSuccess);
        setCropConfig(configToSave);
        setCropImageUri(asset.uri);
        setCropModalVisible(true);
      },
    );
  };

  const handleCropConfirm = async (croppedUri: string) => {
    if (!cropConfig) {
      console.error('[handleCropConfirm] cropConfig esta nulo no início');
      return;
    }
    // Salvar referencias antes de limpar state (evita race condition)
    const config = cropConfig;
    const storageKey = config.storageKey;
    const onSuccess = config.onSuccess;
    
    setCropModalVisible(false);
    
    try {
      console.log('[handleCropConfirm] Iniciando upload, storageKey:', storageKey);
      console.log('[handleCropConfirm] Tipo de uploadImageToFirebase:', typeof uploadImageToFirebase);
      const downloadURL = await uploadImageToFirebase(croppedUri, {
        storageKey: storageKey,
      });
      console.log('[handleCropConfirm] Upload concluído, downloadURL:', downloadURL);
      console.log('[handleCropConfirm] Tipo de onSuccess:', typeof onSuccess);
      
      if (typeof onSuccess === 'function') {
        await onSuccess(downloadURL, storageKey);
        console.log('[handleCropConfirm] onSuccess executado com sucesso');
      } else {
        console.error('[handleCropConfirm] onSuccess nao eh function:', onSuccess);
      }
    } catch (err) {
      Alert.alert('Erro', 'Não foi possível fazer upload da imagem.');
      console.error('[Crop] Erro no upload:', err);
    } finally {
      setCropImageUri(null);
      setCropConfig(null);
    }
  };

  const handleCropCancel = () => {
    setCropModalVisible(false);
    setCropImageUri(null);
    setCropConfig(null);
  };

  const handleUploadLogo = async () => {
    if (!businessId) {
      Alert.alert('Erro', 'ID do negócio não encontrado');
      return;
    }
    if (!user) {
      Alert.alert('Erro', 'Usuário não autenticado. Faça login novamente.');
      return;
    }
    const storageKey = `businesses/${businessId}/logo_${Date.now()}.jpg`;
    startImageCrop(
      1,
      512,
      512,
      storageKey,
      'Ajustar Logo',
      '',
      async (_url, path) => {
        console.log('[Logo] onSuccess callback iniciado, path:', path);
        try {
          if (settings.logo && !settings.logo.includes('placeholder')) {
            console.log('[Logo] Tipo de deleteImageFromFirebase:', typeof deleteImageFromFirebase);
            await deleteImageFromFirebase(settings.logo);
          }
          console.log('[Logo] Tipo de updateSettings:', typeof updateSettings);
          updateSettings('logo', path);
          Alert.alert('Sucesso', 'Logo atualizado com sucesso!');
        } catch (err) {
          console.error('[Logo] Erro no callback onSuccess:', err);
          throw err;
        }
      },
    );
  };
  const handleUploadCoverImage = async () => {
    if (!businessId) {
      Alert.alert('Erro', 'ID do negócio não encontrado');
      return;
    }
    if (!user) {
      Alert.alert('Erro', 'Usuário não autenticado. Faça login novamente.');
      return;
    }
    const storageKey = `businesses/${businessId}/cover_${Date.now()}.jpg`;
    startImageCrop(
      3,
      1200,
      400,
      storageKey,
      'Ajustar Capa',
      '📸 Tire a foto com o celular na horizontal para enquadrar melhor a capa',
      async (_url, path) => {
        console.log('[Cover] onSuccess callback iniciado, path:', path);
        try {
          console.log('[Cover] settings.coverImage:', settings.coverImage);
          if (settings.coverImage && !settings.coverImage.includes('placeholder')) {
            console.log('[Cover] Chamando deleteImageFromFirebase com:', settings.coverImage);
            console.log('[Cover] Tipo de deleteImageFromFirebase:', typeof deleteImageFromFirebase);
            await deleteImageFromFirebase(settings.coverImage);
            console.log('[Cover] Imagem anterior deletada');
          }
          console.log('[Cover] Tipo de updateSettings:', typeof updateSettings);
          console.log('[Cover] Chamando updateSettings com path:', path);
          updateSettings('coverImage', path);
          console.log('[Cover] updateSettings concluído');
          Alert.alert('Sucesso', 'Imagem de capa atualizada com sucesso!');
        } catch (err) {
          console.error('[Cover] Erro no callback onSuccess:', err);
          throw err;
        }
      },
    );
  };

  const handleRemoveLogo = async () => {
    Alert.alert(
      'Remover Logo',
      'Tem certeza de que deseja remover o logo atual?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Remover',
          style: 'destructive',
          onPress: async () => {
            try {
              if (settings.logo && !settings.logo.includes('placeholder')) {
                await deleteImageFromFirebase(settings.logo);
              }
              updateSettings('logo', 'https://via.placeholder.com/150');
              Alert.alert('Sucesso', 'Logo removido com sucesso!');
            } catch (error) {
              console.error("Erro ao remover logo:", error);
              Alert.alert('Erro', 'Não foi possível remover o logo.');
            }
          },
        },
      ],
    );
  };

  const handleRemoveCoverImage = async () => {
    Alert.alert(
      'Remover Imagem de Capa',
      'Tem certeza de que deseja remover a imagem de capa atual?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Remover',
          style: 'destructive',
          onPress: async () => {
            try {
              if (settings.coverImage && !settings.coverImage.includes('placeholder')) {
                await deleteImageFromFirebase(settings.coverImage);
              }
              updateSettings('coverImage', 'https://via.placeholder.com/500x200');
              Alert.alert('Sucesso', 'Imagem de capa removida com sucesso!');
            } catch (error) {
              console.error("Erro ao remover imagem de capa:", error);
              Alert.alert('Erro', 'Não foi possível remover a imagem de capa.');
            }
          },
        },
      ],
    );
  };

  // Busca endereco pelo CEP via ViaCEP e preenche os campos automaticamente
  const buscarCep = async (cepValue: string) => {
    const cleaned = (cepValue || '').replace(/\D/g, '');
    if (cleaned.length !== 8) { return; }
    try {
      const result = await getAddressFromCep(cleaned);
      if (result) {
        setSettings((prev) => ({
          ...prev,
          address: result.street || prev.address,
          neighborhood: result.neighborhood || prev.neighborhood,
          city: result.city || prev.city,
          state: result.state || prev.state,
        }));
      } else {
        Alert.alert('CEP não encontrado', 'Verifique o CEP ou preencha o endereço manualmente.');
      }
    } catch (e) {
      console.warn('[buscarCep] erro:', e);
    }
  };

  const renderGeneralSettings = () => (
    <View style={styles.sectionContent}>
      <View style={styles.inputContainer}>
        <Text style={styles.inputLabel}>Nome do Estabelecimento *</Text>
        <TextInput
          style={styles.input}
          value={settings.name}
          onChangeText={(value) => updateSettings('name', value)}
          placeholder="Nome do seu estabelecimento"
        />
      </View>

      <View style={styles.inputContainer}>
        <Text style={styles.inputLabel}>Descrição</Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          value={settings.description}
          onChangeText={(value) => updateSettings('description', value)}
          placeholder="Descreva seu estabelecimento"
          multiline
          numberOfLines={4} />
      </View>

      {homeOnly ? (
        <Text style={styles.homeOnlyNote}>
          Você atende só na casa do cliente. Os clientes veem apenas a cidade; a rua está guardada e não aparece.
        </Text>
      ) : (
        <>
          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>CEP</Text>
            <TextInput
              style={styles.input}
              value={settings.zipCode || ''}
              onChangeText={(value) => {
                const formatted = formatCep(value);
                updateSettings('zipCode', formatted);
                const cleaned = value.replace(/\D/g, '');
                if (cleaned.length === 8) { buscarCep(cleaned); }
              }}
              placeholder="00000-000"
              keyboardType="numeric"
              maxLength={9}
            />
          </View>

          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>Rua/Avenida</Text>
            <TextInput
              style={styles.input}
              value={settings.address}
              onChangeText={(value) => updateSettings('address', value)}
              placeholder="Nome da rua, avenida, etc."
            />
          </View>

          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>Número</Text>
            <TextInput
              style={styles.input}
              value={settings.addressNumber}
              onChangeText={(value) => updateSettings('addressNumber', value)}
              placeholder="123"
              keyboardType="numeric"
            />
          </View>

          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>Complemento (opcional)</Text>
            <TextInput
              style={styles.input}
              value={settings.addressComplement || ''}
              onChangeText={(value) => updateSettings('addressComplement', value)}
              placeholder="Apto, sala, andar, etc."
            />
          </View>

          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>Bairro</Text>
            <TextInput
              style={styles.input}
              value={settings.neighborhood || ''}
              onChangeText={(value) => updateSettings('neighborhood', value)}
              placeholder="Bairro"
            />
          </View>
        </>
      )}

      <View style={styles.inputContainer}>
        <Text style={styles.inputLabel}>Cidade</Text>
        <TextInput
          style={styles.input}
          value={settings.city || ''}
          onChangeText={(value) => updateSettings('city', value)}
          placeholder="Cidade"
        />
      </View>

      <View style={styles.inputContainer}>
        <Text style={styles.inputLabel}>Estado (UF)</Text>
        <TextInput
          style={styles.input}
          value={settings.state || ''}
          onChangeText={(value) => updateSettings('state', value.toUpperCase())}
          placeholder="SP"
          maxLength={2}
          autoCapitalize="characters"
        />
      </View>

      <View style={styles.inputContainer}>
        <Text style={styles.inputLabel}>Telefone</Text>
        <TextInput
          style={styles.input}
          value={settings.phone}
          onChangeText={(value) => updateSettings('phone', value)}
          placeholder="(00) 00000-0000"
          keyboardType="phone-pad"
        />
      </View>

        <View style={styles.inputContainer}>
          <Text style={styles.inputLabel}>Instagram</Text>
          <TextInput
            style={styles.input}
            value={settings.instagram || ''}
            onChangeText={(value) => updateSettings('instagram', value)}
            placeholder="@seu_instagram"
            autoCapitalize="none"
          />
        </View>

      <View style={styles.inputContainer}>
        <Text style={styles.inputLabel}>E-mail</Text>
        <TextInput
          style={styles.input}
          value={settings.email}
          onChangeText={(value) => updateSettings('email', value)}
          placeholder="email@exemplo.com"
          keyboardType="email-address" />
      </View>

      <View style={styles.inputContainer}>
        <Text style={styles.inputLabel}>Logo do Negócio</Text>

        {settings.logo && (
          <View style={styles.imagePreviewContainer}>
            <StorageImage
              storagePath={settings.logo}
              style={styles.logoPreview}
            />
          </View>
        )}

        <View style={styles.imageButtonsContainer}>
          <TouchableOpacity
            style={[styles.imageButton, styles.uploadButton]}
            onPress={handleUploadLogo}
            disabled={isUploadingLogo}
          >
            {isUploadingLogo ? (
              <ActivityIndicator size="small" color={colors.white} />
            ) : (
              <Text style={styles.imageButtonText}>
                {settings.logo.includes('placeholder') ? 'Adicionar Logo' : 'Alterar Logo'}
              </Text>
            )}
          </TouchableOpacity>

          {!settings.logo.includes('placeholder') && (
            <TouchableOpacity
              style={[styles.imageButton, styles.removeButton]}
              onPress={handleRemoveLogo}
              disabled={isUploadingLogo}
            >
              <Text style={styles.imageButtonText}>Remover</Text>
            </TouchableOpacity>
          )}
        </View>

        {logoUploadProgress !== null && logoUploadProgress < 100 && (
          <View style={styles.progressContainer}>
            <View style={[styles.progressBar, { width: `${logoUploadProgress}%` }]} />
            <Text style={styles.progressText}>{Math.round(logoUploadProgress)}%</Text>
          </View>)}
      </View>

      <View style={styles.inputContainer}>
        <Text style={styles.inputLabel}>Imagem de Capa do Negócio</Text>

        {settings.coverImage && (
          <View style={styles.imagePreviewContainer}>
            <StorageImage
              storagePath={settings.coverImage}
              style={styles.coverPreview}
            />
          </View>
        )}

        <View style={styles.imageButtonsContainer}>
          <TouchableOpacity
            style={[styles.imageButton, styles.uploadButton]}
            onPress={handleUploadCoverImage}
            disabled={isUploadingCover}
          >
            {isUploadingCover ? (
              <ActivityIndicator size="small" color={colors.white} />
            ) : (
              <Text style={styles.imageButtonText}>
                {settings.coverImage.includes('placeholder') ? 'Adicionar Imagem' : 'Alterar Imagem'}
              </Text>
            )}
          </TouchableOpacity>

          {!settings.coverImage.includes('placeholder') && (
            <TouchableOpacity
              style={[styles.imageButton, styles.removeButton]}
              onPress={handleRemoveCoverImage}
              disabled={isUploadingCover}
            >
              <Text style={styles.imageButtonText}>Remover</Text>
            </TouchableOpacity>
          )}
        </View>

        {coverUploadProgress !== null && coverUploadProgress < 100 && (
          <View style={styles.progressContainer}>
            <View style={[styles.progressBar, { width: `${coverUploadProgress}%` }]} />
            <Text style={styles.progressText}>{Math.round(coverUploadProgress)}%</Text>
          </View>)}
      </View>

      {businessId && (


        <BusinessGallerySection


          businessId={businessId}


          gallery={settings.gallery || []}


          galleryVideo={settings.galleryVideo || ''}


          onGalleryChange={(g) => updateSettings('gallery', g)}


          onVideoChange={(v) => updateSettings('galleryVideo', v)}


        />


      )}


      <View style={styles.inputContainer}>


        <Text style={styles.inputLabel}>Categoria *</Text>
        <View style={styles.pickerContainer}>
          <Picker
            selectedValue={settings.category}
            onValueChange={(value: string) => updateSettings('category', value)}
            style={styles.picker}
          >
            <Picker.Item label="Selecione uma categoria..." value="" />
            {categoryList.map((cat) => (
              <Picker.Item key={cat.id} label={cat.name} value={cat.id} />
            ))}
          </Picker>
        </View>
        <Text style={styles.inputHelper}>Escolha uma categoria que melhor descreve seu negócio</Text>
      </View>
    </View>
  );

  const renderWorkingHoursSettings = () => {
    const days = [
      { key: 'monday', label: 'Segunda-feira' },
      { key: 'tuesday', label: 'Terça-feira' },
      { key: 'wednesday', label: 'Quarta-feira' },
      { key: 'thursday', label: 'Quinta-feira' },
      { key: 'friday', label: 'Sexta-feira' },
      { key: 'saturday', label: 'Sábado' },
      { key: 'sunday', label: 'Domingo' },
    ];

    return (
      <View style={styles.sectionContent}>
        {days.map((day) => (
          <View key={day.key} style={styles.dayContainer}>
            <View style={styles.dayHeader}>
              <Text style={styles.dayLabel}>{day.label}</Text>
              <Switch
                value={settings.workingHours[day.key].open}
                onValueChange={(value) => updateWorkingHours(day.key, 'open', value)}
                trackColor={{ false: colors.lightGray, true: colors.primary }}
                thumbColor={colors.white}
              />
            </View>

            {settings.workingHours[day.key].open && (
              <View style={styles.timeContainer}>
                <View style={styles.timeInputContainer}>
                  <Text style={styles.timeLabel}>Abertura</Text>
                  <TextInput
                    style={styles.timeInput}
                    value={settings.workingHours[day.key].start}
                    onChangeText={(value) => updateWorkingHours(day.key, 'start', value)}
                    placeholder="09:00"
                  />
                </View>
                <Text style={styles.timeSeparator}>até</Text>
                <View style={styles.timeInputContainer}>
                  <Text style={styles.timeLabel}>Fechamento</Text>
                  <TextInput
                    style={styles.timeInput}
                    value={settings.workingHours[day.key].end}
                    onChangeText={(value) => updateWorkingHours(day.key, 'end', value)}
                    placeholder="18:00"
                  />
                </View>
              </View>
            )}
          </View>
        ))}
      </View>
    );
  };

  const renderPoliciesSettings = () => (
    <View style={styles.sectionContent}>
      <View style={styles.inputContainer}>
        <Text style={styles.inputLabel}>Limite de Tempo para Cancelamento (horas)</Text>
        <TextInput
          style={styles.input}
          value={settings.policies.cancellationTimeLimit.toString()}
          onChangeText={(value) => {
            const numValue = parseInt(value, 10) || 0;
            updateNestedSettings('policies', 'cancellationTimeLimit', numValue);
          }}
          placeholder="24"
          keyboardType="numeric"
        />
        <Text style={styles.inputHelper}>
          Tempo mínimo antes do agendamento para cancelamento sem taxa
        </Text>
      </View>

      <View style={styles.inputContainer}>
        <Text style={styles.inputLabel}>Taxa de Cancelamento (%)</Text>
        <TextInput
          style={styles.input}
          value={(settings.policies.cancellationFee * 100).toString()}
          onChangeText={(value) => {
            const numValue = parseFloat(value) || 0;
            updateNestedSettings('policies', 'cancellationFee', numValue / 100);
          }}
          placeholder="50"
          keyboardType="numeric"
        />
        <Text style={styles.inputHelper}>
          Percentual cobrado por cancelamentos fora do prazo
        </Text>
      </View>

      <View style={styles.inputContainer}>
        <Text style={styles.inputLabel}>Taxa de Não Comparecimento (%)</Text>
        <TextInput
          style={styles.input}
          value={(settings.policies.noShowFee * 100).toString()}
          onChangeText={(value) => {
            const numValue = parseFloat(value) || 0;
            updateNestedSettings('policies', 'noShowFee', numValue / 100);
          }}
          placeholder="100"
          keyboardType="numeric"
        />
        <Text style={styles.inputHelper}>
          Percentual cobrado quando o cliente não comparece
        </Text>
      </View>

      <View style={styles.inputContainer}>
        <Text style={styles.inputLabel}>Limite de Agendamento Antecipado (dias)</Text>
        <TextInput
          style={styles.input}
          value={settings.policies.advanceBookingLimit.toString()}
          onChangeText={(value) => {
            const numValue = parseInt(value, 10) || 0;
            updateNestedSettings('policies', 'advanceBookingLimit', numValue);
          }}
          placeholder="30"
          keyboardType="numeric"
        />
        <Text style={styles.inputHelper}>
          Quantos dias no futuro os clientes podem agendar
        </Text>
      </View>
    </View>
  );

  const renderNotificationsSettings = () => (
    <View style={styles.sectionContent}>
      <View style={styles.switchContainer}>
        <Text style={styles.switchLabel}>Confirmação de Agendamento</Text>
        <Switch
          value={settings.notifications.confirmationEnabled}
          onValueChange={(value) => updateNestedSettings('notifications', 'confirmationEnabled', value)}
          trackColor={{ false: colors.lightGray, true: colors.primary }}
          thumbColor={colors.white}
        />
      </View>
      <Text style={styles.switchHelper}>
        Enviar notificação ao cliente quando um agendamento for confirmado
      </Text>

      <View style={styles.switchContainer}>
        <Text style={styles.switchLabel}>Lembrete de Agendamento</Text>
        <Switch
          value={settings.notifications.reminderEnabled}
          onValueChange={(value) => updateNestedSettings('notifications', 'reminderEnabled', value)}
          trackColor={{ false: colors.lightGray, true: colors.primary }}
          thumbColor={colors.white}
        />
      </View>

      {settings.notifications.reminderEnabled && (
        <View style={styles.inputContainer}>
          <Text style={styles.inputLabel}>Tempo do Lembrete (horas antes)</Text>
          <TextInput
            style={styles.input}
            value={settings.notifications.reminderTime.toString()}
            onChangeText={(value) => {
              const numValue = parseInt(value, 10) || 0;
              updateNestedSettings('notifications', 'reminderTime', numValue);
            }}
            placeholder="24"
            keyboardType="numeric"
          />
        </View>
      )}
    </View>
  );

  const renderPaymentSettings = () => (
    <View style={styles.sectionContent}>
      <View style={styles.switchContainer}>
        <Text style={styles.switchLabel}>Dinheiro</Text>
        <Switch
          value={settings.paymentMethods.cash}
          onValueChange={(value) => updateNestedSettings('paymentMethods', 'cash', value)}
          trackColor={{ false: colors.lightGray, true: colors.primary }}
          thumbColor={colors.white}
        />
      </View>

      <View style={styles.switchContainer}>
        <Text style={styles.switchLabel}>Cartão de Crédito</Text>
        <Switch
          value={settings.paymentMethods.creditCard}
          onValueChange={(value) => updateNestedSettings('paymentMethods', 'creditCard', value)}
          trackColor={{ false: colors.lightGray, true: colors.primary }}
          thumbColor={colors.white}
        />
      </View>

      <View style={styles.switchContainer}>
        <Text style={styles.switchLabel}>Cartão de Débito</Text>
        <Switch
          value={settings.paymentMethods.debitCard}
          onValueChange={(value) => updateNestedSettings('paymentMethods', 'debitCard', value)}
          trackColor={{ false: colors.lightGray, true: colors.primary }}
          thumbColor={colors.white}
        />
      </View>

      <View style={styles.switchContainer}>
        <Text style={styles.switchLabel}>PIX</Text>
        <Switch
          value={settings.paymentMethods.pix}
          onValueChange={(value) => updateNestedSettings('paymentMethods', 'pix', value)}
          trackColor={{ false: colors.lightGray, true: colors.primary }}
          thumbColor={colors.white}
        />
      </View>

      <View style={styles.switchContainer}>
        <Text style={styles.switchLabel}>Transferência Bancária</Text>
        <Switch
          value={settings.paymentMethods.transfer}
          onValueChange={(value) => updateNestedSettings('paymentMethods', 'transfer', value)}
          trackColor={{ false: colors.lightGray, true: colors.primary }}
          thumbColor={colors.white}
        />
      </View>

      <View style={styles.switchContainer}>
        <Text style={styles.switchLabel}>Pagamento no App</Text>
        <Switch
          value={settings.paymentMethods.inApp}
          onValueChange={(value) => updateNestedSettings('paymentMethods', 'inApp', value)}
          trackColor={{ false: colors.lightGray, true: colors.primary }}
          thumbColor={colors.white}
        />
      </View>

      <View style={styles.divider} />

      <View style={styles.inputContainer}>
        <Text style={styles.inputLabel}>Taxa de Comissão Padrão (%)</Text>
        <TextInput
          style={styles.input}
          value={(settings.defaultCommissionRate * 100).toString()}
          onChangeText={(value) => {
            const numValue = parseFloat(value) || 0;
            updateSettings('defaultCommissionRate', numValue / 100);
          }}
          placeholder="50"
          keyboardType="numeric"
        />
        <Text style={styles.inputHelper}>
          Percentual padrão de comissão para profissionais
        </Text>
      </View>
    </View>
  );

  const renderContent = () => {
    switch (activeSection) {
      case 'general':
        return renderGeneralSettings();
      case 'workingHours':
        return renderWorkingHoursSettings();
      case 'policies':
        return renderPoliciesSettings();
      case 'notifications':
        return renderNotificationsSettings();
      case 'payment':
        return renderPaymentSettings();
      default:
        return renderGeneralSettings();
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>Carregando configurações...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Configurações do Estabelecimento</Text>
      </View>

      <View style={styles.tabsContainer}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsScrollContainer}>
          <TouchableOpacity
            style={[styles.tabButton, activeSection === 'general' && styles.activeTabButton]}
            onPress={() => setActiveSection('general')}
          >
            <Text style={[styles.tabText, activeSection === 'general' && styles.activeTabText]}>
              Geral
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabButton, activeSection === 'workingHours' && styles.activeTabButton]}
            onPress={() => setActiveSection('workingHours')}
          >
            <Text style={[styles.tabText, activeSection === 'workingHours' && styles.activeTabText]}>
              Horários
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabButton, activeSection === 'policies' && styles.activeTabButton]}
            onPress={() => setActiveSection('policies')}
          >
            <Text style={[styles.tabText, activeSection === 'policies' && styles.activeTabText]}>
              Políticas
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabButton, activeSection === 'notifications' && styles.activeTabButton]}
            onPress={() => setActiveSection('notifications')}
          >
            <Text style={[styles.tabText, activeSection === 'notifications' && styles.activeTabText]}>
              Notificações
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabButton, activeSection === 'payment' && styles.activeTabButton]}
            onPress={() => setActiveSection('payment')}
          >
            <Text style={[styles.tabText, activeSection === 'payment' && styles.activeTabText]}>
              Pagamento
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </View>

      <ScrollView
        style={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {renderContent()}

        {/* Botão de Logout */}
        <TouchableOpacity style={styles.logoutButton} onPress={handleSignOut}>
          <Text style={styles.logoutButtonText}>Sair da Conta</Text>
        </TouchableOpacity>
      </ScrollView>

      {hasChanges && !saving && ( // Mostrar botão Salvar apenas se houver mudanças e não estiver salvando
        <View style={styles.footer}>
          <TouchableOpacity
            style={styles.saveButton}
            onPress={handleSaveSettings}
            disabled={saving}
          >
            <Text style={styles.saveButtonText}>Salvar Alterações</Text>
          </TouchableOpacity>
        </View>
      )}
      {saving && ( // Indicador de salvamento no footer
        <View style={styles.footer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      )}
    
      {/* Modal de Crop de Imagem */}
      {cropConfig && (
        <ImageCropModal
          visible={cropModalVisible}
          imageUri={cropImageUri}
          aspectRatio={cropConfig.aspectRatio}
          outputWidth={cropConfig.outputWidth}
          outputHeight={cropConfig.outputHeight}
          title={cropConfig.title}
          instruction={cropConfig.instruction}
          onConfirm={handleCropConfirm}
          onCancel={handleCropCancel}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 10,
    fontSize: 16,
    color: colors.text,
  },
  header: {
    padding: 20,
    backgroundColor: colors.primary,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: colors.white,
    textAlign: 'center',
  },
  tabsContainer: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.lightGray,
  },
  tabsScrollContainer: {
    paddingHorizontal: 10,
  },
  tabButton: {
    paddingVertical: 15,
    paddingHorizontal: 20,
  },
  activeTabButton: {
    borderBottomWidth: 3,
    borderBottomColor: colors.primary,
  },
  tabText: {
    fontSize: 16,
    color: colors.lightText,
  },
  activeTabText: {
    color: colors.primary,
    fontWeight: 'bold',
  },
  content: {
    flex: 1,
  },
  sectionContent: {
    // This style is a container for different sections, so it might not need specific styles
  },
  inputContainer: {
    marginBottom: 15,
  },
  homeOnlyNote: {
    fontSize: 14,
    color: colors.lightText,
    lineHeight: 20,
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 14,
    color: colors.text,
    marginBottom: 5,
  },
  input: {
    backgroundColor: colors.white,
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.lightGray,
  },
  textArea: {
    height: 100,
    textAlignVertical: 'top',
  },
  inputHelper: {
    fontSize: 12,
    color: colors.lightText,
    marginTop: 5,
  },
  pickerContainer: {
    borderWidth: 1,
    borderColor: colors.lightGray,
    borderRadius: 8,
    backgroundColor: colors.white,
    overflow: 'hidden',
  },
  picker: {
    height: 50,
    color: colors.text,
  },
  imagePreviewContainer: {
    marginBottom: 15,
    alignItems: 'center',
  },
  logoPreview: {
    width: 100,
    height: 100,
    borderRadius: 50,
    marginTop: 10,
  },
  coverPreview: {
    width: '100%',
    height: 150,
    borderRadius: 8,
    marginTop: 10,
  },
  imageButtonsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: 10,
  },
  imageButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    marginHorizontal: 5,
  },
  uploadButton: {
    backgroundColor: colors.action,
  },
  removeButton: {
    backgroundColor: colors.brandRed,
  },
  imageButtonText: {
    color: colors.white,
    fontWeight: 'bold',
  },
  progressContainer: {
    height: 10,
    backgroundColor: colors.lightGray,
    borderRadius: 5,
    marginTop: 10,
  },
  progressBar: {
    height: '100%',
    backgroundColor: colors.primary,
    borderRadius: 5,
  },
  progressText: {
    textAlign: 'center',
    marginTop: 5,
    color: colors.text,
  },
  dayContainer: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.lightGray,
  },
  dayHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  dayLabel: {
    fontSize: 16,
    color: colors.text,
  },
  timeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  timeInputContainer: {
    flex: 1,
  },
  timeLabel: {
    fontSize: 12,
    color: colors.lightText,
    marginBottom: 5,
  },
  timeInput: {
    backgroundColor: colors.white,
    borderRadius: 8,
    padding: 10,
    fontSize: 16,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.lightGray,
    textAlign: 'center',
  },
  timeSeparator: {
    fontSize: 16,
    color: colors.text,
    marginHorizontal: 10,
  },
  switchContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
  },
  switchLabel: {
    fontSize: 16,
    color: colors.text,
  },
  switchHelper: {
    fontSize: 12,
    color: colors.lightText,
    marginTop: -5,
    marginBottom: 10,
  },
  divider: {
    height: 1,
    backgroundColor: colors.lightGray,
    marginVertical: 20,
  },
  footer: {
    padding: 20,
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.lightGray,
  },
  saveButton: {
    backgroundColor: colors.action,
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
  },
  saveButtonText: {
    color: colors.white,
    fontSize: 16,
    fontWeight: 'bold',
  },
  logoutButton: {
    margin: 20,
    padding: 15,
    borderRadius: 8,
    backgroundColor: colors.brandRed,
    alignItems: 'center',
  },
  logoutButtonText: {
    color: colors.white,
    fontSize: 16,
    fontWeight: 'bold',
  },
});

export default BusinessSettingsScreen;
