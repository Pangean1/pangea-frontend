import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Image,
  Linking,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Colors } from '../../../constants/colors';
import { useTranslation } from 'react-i18next';
import { translateError } from '../../../lib/errors';
import { fetchCampaign } from '../../../lib/api';
import { shortenAddress } from '../../../lib/format';
import { executeDonation, getExplorerUrl, type DonationStatus } from '../../../lib/blockchain';

type Step = 'enter' | 'confirm' | 'success';

// First preset is $5 because the testnet faucet tops every new wallet up to
// exactly 5 USDC (backend/app/routes/faucet.py, _FUND_TARGET_USDC) — a $10
// first button always failed with "insufficient balance" for new users.
const PRESET_AMOUNTS = ['5', '25', '50', '100'];

// Translation keys for each on-chain step shown while the donation is sent.
const STATUS_LABELS: Record<DonationStatus, string> = {
  checking:       'donate.statusChecking',
  approving:      'donate.statusApproving',
  waiting_approve:'donate.statusWaitingApprove',
  donating:       'donate.statusDonating',
  confirming:     'donate.statusConfirming',
  syncing:        'donate.statusSyncing',
  done:           'donate.statusDone',
};

export default function DonateScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>('enter');
  const [amount, setAmount] = useState('');
  const [txHash, setTxHash] = useState<string>('');
  const [txStatus, setTxStatus] = useState<DonationStatus | null>(null);
  // Raw error text from the failed donation ('' = failed with no message, null = no error).
  // Turned into words while rendering (txErrorText) so it follows the EN/ES switch.
  const [txError, setTxError] = useState<string | null>(null);

  const { data: campaign } = useQuery({
    queryKey: ['campaign', id],
    queryFn: () => fetchCampaign(id),
    enabled: !!id,
  });

  const numericAmount = parseFloat(amount);
  const isValidAmount = !isNaN(numericAmount) && numericAmount >= 1;

  const handleConfirm = async () => {
    if (!campaign) return;
    setTxError(null);
    setTxStatus('checking');

    try {
      const hash = await executeDonation(
        campaign.on_chain_id,
        numericAmount,
        `Campaign: ${campaign.name}`,
        setTxStatus,
      );
      setTxHash(hash);
      setStep('success');
      // The campaign's raised amount/percent and the donor's history won't
      // reflect this donation until these are invalidated — otherwise the
      // 5-minute query staleTime leaves stale numbers on screen.
      queryClient.invalidateQueries({ queryKey: ['campaign', id] });
      queryClient.invalidateQueries({ queryKey: ['campaigns'] });
      queryClient.invalidateQueries({ queryKey: ['donations'] });
    } catch (e: any) {
      setTxStatus(null);
      setTxError(e?.message ?? '');
    }
  };

  function txErrorText(msg: string): string {
    if (msg.includes('insufficient') || msg.includes('balance') || msg.includes('Insufficient')) {
      return t('donate.errorInsufficient');
    }
    if (msg.includes('user rejected') || msg.includes('denied')) return t('donate.errorCancelled');
    if (msg.includes('Timed out')) return t('donate.errorTimeout');
    if (!msg) return t('donate.errorFailedGeneric');
    // English: "Transaction failed: <raw text>" as before. Spanish: known
    // messages translated, anything else a general Spanish message.
    const friendly = translateError(msg, 'donate.errorFailedGeneric');
    return friendly === msg ? t('donate.errorFailed', { message: msg }) : friendly;
  }

  if (step === 'success') {
    return (
      <SuccessScreen
        campaignName={campaign?.name ?? ''}
        amount={amount}
        txHash={txHash}
        onDone={() => router.replace('/donor')}
      />
    );
  }

  if (step === 'confirm') {
    const isSending = txStatus !== null;

    return (
      <SafeAreaView style={styles.screen}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => { if (!isSending) setStep('enter'); }}
          activeOpacity={isSending ? 1 : 0.7}
        >
          <Text style={[styles.backText, isSending && styles.backTextDisabled]}>{t('common.backArrow')}</Text>
        </TouchableOpacity>

        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={styles.pageTitle}>{t('donate.confirmTitle')}</Text>

          <View style={styles.summaryCard}>
            <SummaryRow label={t('donate.summaryCampaign')} value={campaign?.name ?? '…'} />
            <SummaryRow label={t('donate.summaryRecipient')} value={shortenAddress(campaign?.recipient_address ?? '')} />
            <View style={styles.divider} />
            <SummaryRow label={t('donate.summaryAmount')} value={`$${numericAmount.toFixed(2)} USDC`} highlight />
            <SummaryRow label={t('donate.summaryPlatformFee')} value="$0.00" />
            <SummaryRow label={t('donate.summaryGas')} value="~$0.01" />
            <View style={styles.divider} />
            <SummaryRow label={t('donate.summaryRecipientReceives')} value={`$${numericAmount.toFixed(2)} USDC`} highlight />
          </View>

          <View style={styles.transparencyNote}>
            <Text style={styles.transparencyText}>
              {t('donate.transparencyNote')}
            </Text>
          </View>

          {txError !== null ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{txErrorText(txError)}</Text>
            </View>
          ) : null}

          {isSending ? (
            <View style={styles.statusBox}>
              <ActivityIndicator size="small" color={Colors.teal} style={{ marginRight: 10 }} />
              <Text style={styles.statusText}>{t(STATUS_LABELS[txStatus!])}</Text>
            </View>
          ) : null}

          <TouchableOpacity
            style={[styles.confirmButton, isSending && styles.confirmButtonDisabled]}
            onPress={handleConfirm}
            disabled={isSending}
            activeOpacity={0.85}
          >
            {isSending ? (
              <ActivityIndicator size="small" color={Colors.text.inverse} />
            ) : (
              <Text style={styles.confirmButtonText}>
                {t('donate.donateWithWallet')}
              </Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.cardButton}
            disabled
          >
            <Text style={styles.cardButtonText}>
              {t('donate.donateWithCard')}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // Enter amount step
  return (
    <SafeAreaView style={styles.screen}>
      <TouchableOpacity style={styles.backButton} onPress={() => router.back()} activeOpacity={0.7}>
        <Text style={styles.backText}>{t('common.backArrow')}</Text>
      </TouchableOpacity>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Text style={styles.pageTitle}>{t('donate.donateTo')}</Text>
          <Text style={styles.campaignName}>{campaign?.name ?? '…'}</Text>

          {campaign?.media_url && (
            <View style={styles.mediaCard}>
              {campaign.media_type === 'image' ? (
                <Image source={{ uri: campaign.media_url }} style={styles.mediaImage} />
              ) : (
                <View style={styles.videoPreview}>
                  <Text style={styles.videoIcon}>🎬</Text>
                  <Text style={styles.videoLabel}>{t('common.videoFromBeneficiary')}</Text>
                </View>
              )}
              <Text style={styles.mediaCaption}>{t('common.sharedByBeneficiary')}</Text>
            </View>
          )}

          <View style={styles.amountCard}>
            <Text style={styles.amountLabel}>{t('donate.amountInUsdc')}</Text>
            <View style={styles.amountInputRow}>
              <Text style={styles.dollarSign}>$</Text>
              <TextInput
                style={styles.amountInput}
                value={amount}
                onChangeText={setAmount}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={Colors.text.muted}
                maxLength={8}
                autoFocus
              />
            </View>
            <View style={styles.presets}>
              {PRESET_AMOUNTS.map(preset => (
                <TouchableOpacity
                  key={preset}
                  style={[styles.presetPill, amount === preset && styles.presetPillActive]}
                  onPress={() => setAmount(preset)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.presetText, amount === preset && styles.presetTextActive]}>
                    ${preset}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <View style={styles.zeroFeeNote}>
            <Text style={styles.zeroFeeText}>{t('donate.zeroFee')}</Text>
          </View>

          <TouchableOpacity
            style={[styles.nextButton, !isValidAmount && styles.nextButtonDisabled]}
            onPress={() => isValidAmount && setStep('confirm')}
            activeOpacity={isValidAmount ? 0.85 : 1}
          >
            <Text style={styles.nextButtonText}>
              {isValidAmount ? t('donate.reviewDonation', { amount: numericAmount.toFixed(2) }) : t('donate.enterAmount')}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function SummaryRow({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <View style={styles.summaryRow}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={[styles.summaryValue, highlight && styles.summaryValueHighlight]}>{value}</Text>
    </View>
  );
}

function SuccessScreen({
  campaignName,
  amount,
  txHash,
  onDone,
}: {
  campaignName: string;
  amount: string;
  txHash: string;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.successContainer}>
        <View style={styles.successIcon}>
          <Text style={styles.successIconText}>✓</Text>
        </View>
        <Text style={styles.successTitle}>{t('donate.successTitle')}</Text>
        <Text style={styles.successAmount}>${parseFloat(amount).toFixed(2)}</Text>
        <Text style={styles.successCampaign}>{campaignName}</Text>
        <Text style={styles.successNote}>
          {t('donate.successNote')}
        </Text>

        {txHash ? (
          <TouchableOpacity
            style={styles.explorerButton}
            onPress={() => Linking.openURL(getExplorerUrl(txHash))}
            activeOpacity={0.8}
          >
            <Text style={styles.explorerButtonText}>{t('donate.viewOnPolygonscan')}</Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity style={styles.doneButton} onPress={onDone} activeOpacity={0.85}>
          <Text style={styles.doneButtonText}>{t('donate.backToDashboard')}</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  backButton: {
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  backText: {
    fontSize: 15,
    color: Colors.teal,
    fontWeight: '600',
  },
  backTextDisabled: {
    color: Colors.text.muted,
  },
  scroll: {
    padding: 20,
    gap: 16,
  },
  pageTitle: {
    fontSize: 16,
    color: Colors.text.secondary,
    fontWeight: '500',
  },
  campaignName: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.text.primary,
    lineHeight: 28,
    marginTop: -8,
  },
  amountCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 16,
    marginTop: 4,
  },
  amountLabel: {
    fontSize: 13,
    color: Colors.text.secondary,
    fontWeight: '600',
  },
  amountInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dollarSign: {
    fontSize: 36,
    fontWeight: '800',
    color: Colors.text.primary,
  },
  amountInput: {
    flex: 1,
    fontSize: 48,
    fontWeight: '900',
    color: Colors.teal,
    padding: 0,
  },
  presets: {
    flexDirection: 'row',
    gap: 8,
  },
  presetPill: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: Colors.bgCardAlt,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  presetPillActive: {
    backgroundColor: Colors.tealBg,
    borderColor: Colors.tealBorder,
  },
  presetText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.text.secondary,
  },
  presetTextActive: {
    color: Colors.teal,
  },
  mediaCard: {
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.bgCard,
  },
  mediaImage: {
    width: '100%',
    height: 200,
    resizeMode: 'cover',
  },
  videoPreview: {
    paddingVertical: 28,
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.bgCard,
  },
  videoIcon: {
    fontSize: 36,
  },
  videoLabel: {
    fontSize: 14,
    color: Colors.text.secondary,
    fontWeight: '600',
  },
  mediaCaption: {
    fontSize: 12,
    color: Colors.text.muted,
    textAlign: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    backgroundColor: Colors.bgCard,
  },
  zeroFeeNote: {
    paddingHorizontal: 4,
  },
  zeroFeeText: {
    fontSize: 12,
    color: Colors.text.muted,
  },
  nextButton: {
    backgroundColor: Colors.teal,
    borderRadius: 16,
    paddingVertical: 18,
    alignItems: 'center',
    marginTop: 4,
  },
  nextButtonDisabled: {
    backgroundColor: Colors.bgCardAlt,
  },
  nextButtonText: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.text.inverse,
  },
  summaryCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 14,
    marginTop: 8,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryLabel: {
    fontSize: 14,
    color: Colors.text.secondary,
  },
  summaryValue: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.text.primary,
    textAlign: 'right',
    flex: 1,
    paddingLeft: 16,
  },
  summaryValueHighlight: {
    color: Colors.teal,
    fontSize: 15,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.border,
    marginVertical: 2,
  },
  transparencyNote: {
    paddingHorizontal: 4,
  },
  transparencyText: {
    fontSize: 12,
    color: Colors.text.muted,
    lineHeight: 18,
  },
  errorBox: {
    backgroundColor: '#fef2f2',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#fecaca',
  },
  errorText: {
    fontSize: 13,
    color: '#dc2626',
    lineHeight: 18,
  },
  statusBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.tealBg,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.tealBorder,
  },
  statusText: {
    fontSize: 14,
    color: Colors.teal,
    fontWeight: '600',
  },
  confirmButton: {
    backgroundColor: Colors.teal,
    borderRadius: 16,
    paddingVertical: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    minHeight: 56,
  },
  confirmButtonDisabled: {
    opacity: 0.6,
  },
  confirmButtonText: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.text.inverse,
  },
  cardButton: {
    backgroundColor: Colors.border,
    borderRadius: 16,
    paddingVertical: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    minHeight: 56,
    opacity: 0.6,
  },
  cardButtonText: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.text.secondary,
  },
  successContainer: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 16,
  },
  successIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: Colors.tealBg,
    borderWidth: 2,
    borderColor: Colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  successIconText: {
    fontSize: 36,
    color: Colors.teal,
    fontWeight: '900',
  },
  successTitle: {
    fontSize: 28,
    fontWeight: '900',
    color: Colors.text.primary,
  },
  successAmount: {
    fontSize: 36,
    fontWeight: '900',
    color: Colors.teal,
  },
  successCampaign: {
    fontSize: 15,
    color: Colors.text.secondary,
    textAlign: 'center',
    lineHeight: 22,
  },
  successNote: {
    fontSize: 13,
    color: Colors.text.muted,
    textAlign: 'center',
    lineHeight: 20,
    marginTop: 8,
  },
  explorerButton: {
    borderWidth: 1,
    borderColor: Colors.tealBorder,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 24,
    marginTop: 8,
  },
  explorerButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.teal,
  },
  doneButton: {
    backgroundColor: Colors.teal,
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 40,
    marginTop: 8,
  },
  doneButtonText: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.text.inverse,
  },
});
