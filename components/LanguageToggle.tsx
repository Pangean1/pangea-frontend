import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { setLanguage, SUPPORTED_LANGUAGES, type Language } from '../lib/i18n';
import { Colors } from '../constants/colors';

// Small "EN | ES" switch. The choice is saved on the phone.
export function LanguageToggle() {
  const { i18n } = useTranslation();
  const current = i18n.language as Language;

  return (
    <View style={styles.wrap}>
      {SUPPORTED_LANGUAGES.map((lng) => {
        const active = current === lng;
        return (
          <TouchableOpacity
            key={lng}
            style={[styles.option, active && styles.optionActive]}
            onPress={() => { if (!active) setLanguage(lng); }}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
          >
            <Text style={[styles.label, active && styles.labelActive]}>
              {lng.toUpperCase()}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: Colors.tealBorder,
    borderRadius: 14,
    overflow: 'hidden',
  },
  option: {
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  optionActive: {
    backgroundColor: Colors.tealBg,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.text.muted,
  },
  labelActive: {
    color: Colors.teal,
  },
});
