import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { Colors } from '../../constants/colors';
import { useTranslation } from 'react-i18next';
import { plural } from '../../lib/i18n';
import { LanguageToggle } from '../../components/LanguageToggle';
import { fetchCampaigns, fetchDonations, fetchImpactUpdates, fetchUser } from '../../lib/api';
import { formatUsdc, formatTimeAgo, formatMonthYear, shortenAddress } from '../../lib/format';
import { getWalletAddress } from '../../lib/blockchain';
import {
  Avatar,
  DonationRow,
  ImpactUpdateCard,
  CampaignRow,
  donationRecordToRow,
  impactUpdateRecordToCard,
} from '../../lib/donorShared';

// ─── Screen ───────────────────────────────────────────────────────────────────

// Translation keys for the 5 tracker steps.
const TRACKER_STEPS = ['donor.trackerInitiated', 'donor.trackerOnChain', 'donor.trackerArriving', 'donor.trackerNotified', 'donor.trackerImpactConfirmed'];

export default function DonorDashboard() {
  const { t } = useTranslation();
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  // Re-resolve on every focus, not just mount — otherwise switching to a
  // different signed-in account and returning to this tab keeps showing
  // the previous account's wallet/donations.
  useFocusEffect(useCallback(() => { getWalletAddress().then(setWalletAddress); }, []));

  // Own account only — GET /users/{wallet_address} is auth-gated to self,
  // so this only ever works for the signed-in donor's own wallet.
  const { data: user } = useQuery({
    queryKey: ['user', walletAddress],
    queryFn: () => fetchUser(walletAddress!),
    enabled: !!walletAddress,
    retry: false,
  });
  const emailLocalPart = user?.email ? user.email.split('@')[0] : null;

  const { data: campaigns, isLoading: campaignsLoading, isError: campaignsError } = useQuery({
    queryKey: ['campaigns'],
    queryFn: () => fetchCampaigns(),
  });

  // Separate, unfiltered list used only to resolve names for past
  // donations/updates — a donation's campaign may have since been
  // deactivated, but it should still show its real name, not "Unknown".
  const { data: allCampaigns } = useQuery({
    queryKey: ['campaigns', 'all'],
    queryFn: () => fetchCampaigns(false),
  });

  const { data: myDonationsData } = useQuery({
    queryKey: ['donations', walletAddress],
    queryFn: () => fetchDonations({ donor_address: walletAddress!, limit: 20 }),
    enabled: !!walletAddress,
  });
  const latestDonation = myDonationsData?.items[0];
  const latestDonationCampaign = allCampaigns?.find(
    c => c.on_chain_id === latestDonation?.on_chain_campaign_id
  );
  const myDonationRows = (myDonationsData?.items ?? []).map(d => {
    const campaignName = allCampaigns?.find(c => c.on_chain_id === d.on_chain_campaign_id)?.name
      ?? t('common.unknownCampaign');
    return donationRecordToRow(d, campaignName);
  });

  const totalDonatedWei = (myDonationsData?.items ?? [])
    .reduce((sum, d) => sum + BigInt(d.amount_wei), 0n)
    .toString();
  const donationCount = myDonationsData?.total ?? 0;

  const { data: impactUpdatesData } = useQuery({
    queryKey: ['impact-updates', walletAddress],
    queryFn: () => fetchImpactUpdates({ donor_address: walletAddress!, limit: 20 }),
    enabled: !!walletAddress,
  });
  const impactUpdateCards = (impactUpdatesData?.items ?? []).map(u => {
    const campaignName = allCampaigns?.find(c => c.id === u.campaign_id)?.name
      ?? t('common.unknownCampaign');
    return impactUpdateRecordToCard(u, campaignName);
  });

  // Stage 5 ("Impact confirmed") only checks once the beneficiary has
  // actually posted an update for the latest donation's campaign *after*
  // that donation — an older update says nothing about this donation.
  const latestDonationConfirmed = !!latestDonation && (impactUpdatesData?.items ?? []).some(
    u => u.campaign_id === latestDonation.campaign_id
      && new Date(u.created_at).getTime() > new Date(latestDonation.block_timestamp).getTime()
  );

  function handleBack() {
    router.replace('/');
  }

  async function handleCopyAddress() {
    if (!walletAddress) return;
    await Clipboard.setStringAsync(walletAddress);
    Alert.alert(t('common.addressCopied'), walletAddress);
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>

        {/* Header */}
        <View style={styles.header}>
          <Avatar
            initials={emailLocalPart ? emailLocalPart.slice(0, 2).toUpperCase() : (walletAddress ? walletAddress.slice(2, 4).toUpperCase() : '—')}
            color={Colors.teal}
            size={40}
          />
          <View style={{ flexShrink: 1 }}>
            <Text style={styles.headerRole}>{emailLocalPart ?? t('donor.dashboard')}</Text>
            {walletAddress ? (
              <TouchableOpacity onPress={handleCopyAddress}>
                <Text style={styles.walletAddress}>
                  {t('common.walletHeader', { address: shortenAddress(walletAddress) })}
                  {user ? t('common.memberSince', { date: formatMonthYear(user.created_at) }) : ''}
                  {'  ⧉'}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
          <View style={{ marginLeft: 'auto' }}>
            <LanguageToggle />
          </View>
        </View>

        {/* Stats row */}
        <View style={styles.statsRow}>
          <StatCard
            label={t('donor.totalDonated')}
            value={formatUsdc(totalDonatedWei)}
            sub={plural(t, 'donor.acrossDonations', donationCount)}
          />
          <StatCard label={t('donor.impactUpdates')} value={String(impactUpdatesData?.total ?? 0)} sub={t('donor.fromBeneficiaries')} />
        </View>

        {/* Latest donation tracker */}
        <SectionCard>
          <Text style={[styles.sectionTitle, { marginBottom: 6 }]}>{t('donor.latestDonationTitle')}</Text>
          {latestDonation ? (
            <>
              <Text style={styles.trackerSub}>
                {formatUsdc(latestDonation.amount_wei)} USDC → {latestDonationCampaign?.name ?? t('common.unknownCampaign')} · {formatTimeAgo(latestDonation.block_timestamp)}
              </Text>
              <TrackerBar currentStep={latestDonationConfirmed ? 5 : 3} />
            </>
          ) : (
            <Text style={styles.trackerSub}>{t('donor.noDonationsTracker')}</Text>
          )}
        </SectionCard>

        {/* My donations + Impact updates */}
        <View style={styles.twoCol}>

          {/* My donations */}
          <SectionCard style={styles.halfCard}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>{t('donor.myDonations')}</Text>
              <TouchableOpacity onPress={() => router.push('/(tabs)/all-donations')}>
                <Text style={styles.linkText}>{t('common.seeAll')}</Text>
              </TouchableOpacity>
            </View>
            {myDonationRows.length === 0 && (
              <Text style={styles.emptyText}>{t('common.noDonationsYet')}</Text>
            )}
            {myDonationRows.slice(0, 2).map(d => (
              <DonationRow key={d.id} item={d} />
            ))}
          </SectionCard>

          {/* Impact updates */}
          <SectionCard style={styles.halfCard}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>{t('donor.impactUpdatesFromBeneficiaries')}</Text>
              <TouchableOpacity onPress={() => router.push('/(tabs)/all-impact-updates')}>
                <Text style={styles.linkText}>{t('common.seeAll')}</Text>
              </TouchableOpacity>
            </View>
            {impactUpdateCards.length === 0 && (
              <Text style={styles.emptyText}>{t('common.noImpactUpdatesYet')}</Text>
            )}
            {impactUpdateCards.slice(0, 2).map(u => (
              <ImpactUpdateCard key={u.id} item={u} />
            ))}
          </SectionCard>

        </View>

        {/* Discover campaigns */}
        <SectionCard>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{t('donor.discoverCampaigns')}</Text>
            <TouchableOpacity onPress={() => router.push('/(tabs)/all-campaigns')}>
              <Text style={styles.linkText}>{t('common.seeAll')}</Text>
            </TouchableOpacity>
          </View>
          {campaignsLoading && (
            <ActivityIndicator color={Colors.teal} style={{ paddingVertical: 24 }} />
          )}
          {campaignsError && (
            <Text style={styles.errorText}>{t('common.couldNotLoadCampaignsCheck')}</Text>
          )}
          {campaigns?.slice(0, 2).map(c => (
            <CampaignRow key={c.id} item={c} />
          ))}
        </SectionCard>

        {/* Back */}
        <TouchableOpacity style={styles.backButton} onPress={handleBack}>
          <Text style={styles.backText}>{t('common.back')}</Text>
        </TouchableOpacity>

        {/* Wallet recovery */}
        <SectionCard>
          <TouchableOpacity onPress={() => router.push('/wallet-recovery')} style={styles.walletRecoveryLink}>
            <Text style={styles.walletRecoveryLinkText}>{t('common.walletRecoveryLink')}</Text>
          </TouchableOpacity>
          <Text style={styles.walletRecoveryHint}>
            {t('common.walletRecoveryHint')}
          </Text>
        </SectionCard>

      </ScrollView>
    </SafeAreaView>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <View style={styles.statCard}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
      {sub ? <Text style={styles.statSub}>{sub}</Text> : null}
    </View>
  );
}

function SectionCard({ children, style }: { children: React.ReactNode; style?: object }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

function TrackerBar({ currentStep }: { currentStep: number }) {
  const { t } = useTranslation();
  return (
    <View style={styles.trackerRow}>
      {TRACKER_STEPS.map((step, i) => {
        const done = i < currentStep;
        const active = i === currentStep;
        return (
          <View key={i} style={styles.trackerStep}>
            <View style={[
              styles.trackerDot,
              done && styles.trackerDotDone,
              active && styles.trackerDotActive,
            ]}>
              {done ? <Text style={styles.trackerCheck}>✓</Text> : (
                <Text style={[styles.trackerNum, active && styles.trackerNumActive]}>{i + 1}</Text>
              )}
            </View>
            {i < TRACKER_STEPS.length - 1 && (
              <View style={[styles.trackerLine, done && styles.trackerLineDone]} />
            )}
            <Text style={[styles.trackerLabel, (done || active) && styles.trackerLabelActive]}>
              {t(step)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  scroll: {
    padding: 16,
    gap: 12,
  },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 4,
  },
  headerRole: {
    fontSize: 12,
    color: Colors.text.secondary,
  },
  walletAddress: {
    fontSize: 11,
    color: Colors.text.muted,
    marginTop: 2,
  },

  // Stats row
  statsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  statCard: {
    flex: 1,
    backgroundColor: Colors.bgCard,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  statLabel: {
    fontSize: 10,
    color: Colors.text.secondary,
    marginBottom: 4,
    lineHeight: 14,
  },
  statValue: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.text.primary,
  },
  statSub: {
    fontSize: 9,
    color: Colors.text.muted,
    marginTop: 2,
    lineHeight: 13,
  },

  // Card
  card: {
    backgroundColor: Colors.bgCard,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.text.primary,
    flex: 1,
    marginRight: 8,
  },
  linkText: {
    fontSize: 12,
    color: Colors.teal,
    fontWeight: '600',
  },

  // Tracker
  trackerSub: {
    fontSize: 12,
    color: Colors.text.secondary,
    marginBottom: 16,
  },
  trackerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  trackerStep: {
    flex: 1,
    alignItems: 'center',
  },
  trackerDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Colors.bgCardAlt,
    borderWidth: 2,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  trackerDotDone: {
    backgroundColor: Colors.teal,
    borderColor: Colors.teal,
  },
  trackerDotActive: {
    borderColor: Colors.teal,
    backgroundColor: Colors.tealBg,
  },
  trackerLine: {
    position: 'absolute',
    top: 13,
    left: '50%',
    right: '-50%',
    height: 2,
    backgroundColor: Colors.border,
  },
  trackerLineDone: {
    backgroundColor: Colors.teal,
  },
  trackerCheck: {
    color: Colors.text.inverse,
    fontSize: 12,
    fontWeight: '900',
  },
  trackerNum: {
    color: Colors.text.muted,
    fontSize: 11,
    fontWeight: '700',
  },
  trackerNumActive: {
    color: Colors.teal,
  },
  trackerLabel: {
    fontSize: 9,
    color: Colors.text.muted,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 12,
  },
  trackerLabelActive: {
    color: Colors.text.secondary,
  },

  // Two-column layout
  twoCol: {
    gap: 12,
  },
  halfCard: {},

  errorText: {
    fontSize: 13,
    color: Colors.error,
    textAlign: 'center',
    paddingVertical: 16,
  },
  emptyText: {
    fontSize: 12,
    color: Colors.text.muted,
    paddingVertical: 8,
  },

  // Wallet recovery
  walletRecoveryLink: { alignItems: 'center', paddingVertical: 10 },
  walletRecoveryLinkText: { fontSize: 12, color: Colors.text.muted, textDecorationLine: 'underline' },
  walletRecoveryHint: { fontSize: 11, color: Colors.text.muted, textAlign: 'center', paddingHorizontal: 8, paddingBottom: 4 },

  // Back
  backButton: {
    alignItems: 'center',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    marginTop: 4,
  },
  backText: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.text.secondary,
  },
});
