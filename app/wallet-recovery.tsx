import { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Alert,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Colors } from '../constants/colors';
import { useTranslation } from 'react-i18next';
import { translateError } from '../lib/errors';
import { useAuth } from '../context/AuthContext';
import { getWalletPrivateKey, restoreWalletKey } from '../lib/auth';
import { getWalletAddress } from '../lib/blockchain';

export default function WalletRecovery() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [deviceAddress, setDeviceAddress] = useState<string | null>(null);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [importText, setImportText] = useState('');
  const [busy, setBusy] = useState(false);

  useFocusEffect(useCallback(() => { getWalletAddress().then(setDeviceAddress); }, []));

  const registeredAddress = user?.walletAddress ?? null;
  const matches = !!registeredAddress && !!deviceAddress
    && registeredAddress.toLowerCase() === deviceAddress.toLowerCase();

  async function handleReveal() {
    Alert.alert(
      t('walletRecovery.revealAlertTitle'),
      t('walletRecovery.revealAlertBody'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('walletRecovery.showIt'),
          onPress: async () => {
            const key = await getWalletPrivateKey();
            setRevealedKey(key);
          },
        },
      ]
    );
  }

  async function handleCopyRevealed() {
    if (!revealedKey) return;
    await Clipboard.setStringAsync(revealedKey);
    Alert.alert(t('walletRecovery.copiedTitle'), t('walletRecovery.copiedBody'));
  }

  async function handleRestore() {
    if (!user) return;
    const text = importText.trim();
    if (!text) return;

    setBusy(true);
    try {
      // Dry-run: derive the address this key controls before touching storage,
      // so we can warn if it doesn't match this account's registered wallet.
      const { getSmartAccountClient } = await import('../lib/zerodev');
      let derivedAddress: string;
      try {
        const result = await getSmartAccountClient(text.trim());
        derivedAddress = result.address;
      } catch {
        Alert.alert(t('walletRecovery.invalidKeyTitle'), t('walletRecovery.invalidKeyBody'));
        return;
      }

      const proceed = () =>
        restoreWalletKey(user.email, text).then(address => {
          setImportText('');
          setRevealedKey(null);
          getWalletAddress().then(setDeviceAddress);
          Alert.alert(t('walletRecovery.restoredTitle'), t('walletRecovery.restoredBody', { address }));
        }).catch(err => {
          Alert.alert(t('walletRecovery.restoreFailedTitle'), translateError(err instanceof Error ? err.message : String(err), 'common.somethingWentWrong'));
        });

      if (registeredAddress && derivedAddress.toLowerCase() !== registeredAddress.toLowerCase()) {
        Alert.alert(
          t('walletRecovery.mismatchTitle'),
          t('walletRecovery.mismatchBody', { derived: derivedAddress, registered: registeredAddress }),
          [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('walletRecovery.restoreAnyway'), style: 'destructive', onPress: proceed },
          ]
        );
      } else {
        await proceed();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <Text style={styles.title}>{t('walletRecovery.title')}</Text>
        <Text style={styles.subtitle}>
          {t('walletRecovery.subtitle')}
        </Text>

        <View style={styles.card}>
          <Text style={styles.label}>{t('walletRecovery.account')}</Text>
          <Text style={styles.value}>{user?.email ?? '—'}</Text>
          <Text style={styles.label}>{t('walletRecovery.registeredWallet')}</Text>
          <Text style={styles.value}>{registeredAddress ?? '—'}</Text>
          <Text style={styles.label}>{t('walletRecovery.deviceWallet')}</Text>
          <Text style={styles.value}>{deviceAddress ?? '—'}</Text>
          {registeredAddress && deviceAddress && (
            <Text style={[styles.status, matches ? styles.statusOk : styles.statusBad]}>
              {matches ? t('walletRecovery.statusOk') : t('walletRecovery.statusBad')}
            </Text>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t('walletRecovery.revealTitle')}</Text>
          <Text style={styles.hint}>
            {t('walletRecovery.revealHint')}
          </Text>
          {revealedKey ? (
            <>
              <Text selectable style={styles.keyText}>{revealedKey}</Text>
              <TouchableOpacity style={styles.button} onPress={handleCopyRevealed} activeOpacity={0.85}>
                <Text style={styles.buttonText}>{t('walletRecovery.copyKey')}</Text>
              </TouchableOpacity>
            </>
          ) : (
            <TouchableOpacity style={styles.button} onPress={handleReveal} activeOpacity={0.85}>
              <Text style={styles.buttonText}>{t('walletRecovery.showKey')}</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t('walletRecovery.restoreTitle')}</Text>
          <Text style={styles.hint}>
            {t('walletRecovery.restoreHint')}
          </Text>
          <TextInput
            style={styles.input}
            placeholder="0x..."
            placeholderTextColor={Colors.text.muted}
            value={importText}
            onChangeText={setImportText}
            autoCapitalize="none"
            autoCorrect={false}
            multiline
          />
          <TouchableOpacity
            style={[styles.button, (!importText.trim() || busy) && styles.buttonDisabled]}
            onPress={handleRestore}
            disabled={!importText.trim() || busy}
            activeOpacity={0.85}
          >
            <Text style={styles.buttonText}>{busy ? t('walletRecovery.restoring') : t('walletRecovery.restoreButton')}</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Text style={styles.backText}>{t('common.back')}</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  scroll: { padding: 20, paddingBottom: 40 },
  title: { fontSize: 22, fontWeight: '700', color: Colors.text.primary, marginBottom: 4 },
  subtitle: { fontSize: 13, color: Colors.text.secondary, marginBottom: 20 },
  card: {
    backgroundColor: Colors.bgCard,
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  sectionTitle: { fontSize: 15, fontWeight: '600', color: Colors.text.primary, marginBottom: 6 },
  hint: { fontSize: 12, color: Colors.text.secondary, marginBottom: 12 },
  label: { fontSize: 11, color: Colors.text.muted, marginTop: 8 },
  value: { fontSize: 13, color: Colors.text.primary, fontFamily: 'monospace' },
  status: { fontSize: 13, marginTop: 12, fontWeight: '600' },
  statusOk: { color: Colors.success },
  statusBad: { color: Colors.warning },
  keyText: {
    fontSize: 12,
    color: Colors.text.primary,
    fontFamily: 'monospace',
    backgroundColor: Colors.bgCardAlt,
    borderRadius: 8,
    padding: 10,
    marginBottom: 12,
  },
  input: {
    backgroundColor: Colors.bgCardAlt,
    borderRadius: 8,
    padding: 10,
    color: Colors.text.primary,
    fontFamily: 'monospace',
    fontSize: 12,
    minHeight: 60,
    textAlignVertical: 'top',
    marginBottom: 12,
  },
  button: {
    backgroundColor: Colors.teal,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: Colors.text.inverse, fontWeight: '700', fontSize: 14 },
  backButton: { alignItems: 'center', paddingVertical: 12 },
  backText: { color: Colors.text.secondary, fontSize: 14 },
});
