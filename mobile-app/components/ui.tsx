import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  View,
  ViewStyle,
} from 'react-native';
import Svg, { Path, Rect, Circle } from 'react-native-svg';
import { Search, ShieldAlert, X } from 'lucide-react-native';
import { RADIUS, SPACING, ThemePalette } from '../constants/theme';

export function MediRecallLogo({ size = 44, primary = '#087F5B' }: { size?: number; primary?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" accessibilityLabel="MediRecall Logo">
      <Rect x="4" y="4" width="56" height="56" rx="16" fill={primary} />
      <Path
        d="M32 13L48 19.5V31.5C48 41.2 41.1 49.4 32 52C22.9 49.4 16 41.2 16 31.5V19.5L32 13Z"
        fill="#FFFFFF"
        fillOpacity={0.16}
        stroke="#FFFFFF"
        strokeWidth="2.5"
      />
      <Path
        d="M25 32.5L29.8 37.3L39.5 26.8"
        stroke="#FFFFFF"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <Circle cx="46" cy="18" r="5" fill="#10B981" stroke="#FFFFFF" strokeWidth="2" />
    </Svg>
  );
}

export function AppButton({
  title,
  onPress,
  theme,
  variant = 'primary',
  icon,
  disabled = false,
  loading = false,
  style,
}: {
  title: string;
  onPress: () => void;
  theme: ThemePalette;
  variant?: 'primary' | 'secondary' | 'danger' | 'outline';
  icon?: React.ReactNode;
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
}) {
  const bg =
    variant === 'primary'
      ? theme.primary
      : variant === 'danger'
        ? theme.match
        : variant === 'secondary'
          ? theme.primaryLight
          : 'transparent';
  const textColor =
    variant === 'primary' || variant === 'danger'
      ? theme.white
      : theme.primary;
  const borderColor = variant === 'outline' ? theme.primary : 'transparent';

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: bg,
          borderColor,
          borderWidth: variant === 'outline' ? 1.5 : 0,
          opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={textColor} size="small" />
      ) : (
        <View style={styles.buttonInner}>
          {icon ? <View style={styles.buttonIcon}>{icon}</View> : null}
          <Text style={[styles.buttonText, { color: textColor }]} numberOfLines={2}>
            {title}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

export function Card({
  children,
  theme,
  style,
}: {
  children: React.ReactNode;
  theme: ThemePalette;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function StatusBadge({
  label,
  tone,
  theme,
}: {
  label: string;
  tone: 'match' | 'nearMatch' | 'notListed' | 'primary' | 'incomplete';
  theme: ThemePalette;
}) {
  const colors = {
    match: { bg: theme.matchBg, text: theme.match, border: theme.matchBorder },
    nearMatch: { bg: theme.nearMatchBg, text: theme.nearMatch, border: theme.nearMatchBorder },
    notListed: { bg: theme.notListedBg, text: theme.notListed, border: theme.notListedBorder },
    primary: { bg: theme.primaryLight, text: theme.primary, border: theme.primary },
    incomplete: { bg: theme.incompleteBg, text: theme.incomplete, border: theme.incomplete },
  }[tone];

  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: colors.bg, borderColor: colors.border },
      ]}
    >
      <Text style={[styles.badgeText, { color: colors.text }]}>{label}</Text>
    </View>
  );
}

export function SearchBar({
  value,
  onChangeText,
  placeholder,
  theme,
}: {
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
  theme: ThemePalette;
}) {
  return (
    <View
      style={[
        styles.searchBar,
        { backgroundColor: theme.surface, borderColor: theme.border },
      ]}
    >
      <Search size={18} color={theme.textSecondary} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        style={[styles.searchInput, { color: theme.textPrimary }]}
        autoCapitalize="none"
        autoCorrect={false}
      />
      {value ? (
        <Pressable onPress={() => onChangeText('')} accessibilityLabel="Clear search" hitSlop={8}>
          <X size={18} color={theme.textSecondary} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function SectionHeader({
  title,
  actionLabel,
  onAction,
  theme,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  theme: ThemePalette;
}) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>{title}</Text>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} hitSlop={8}>
          <Text style={[styles.sectionAction, { color: theme.primary }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function EmptyState({
  title,
  subtitle,
  icon,
  theme,
}: {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  theme: ThemePalette;
}) {
  return (
    <View style={[styles.emptyState, { borderColor: theme.border, backgroundColor: theme.surface }]}>
      {icon ? <View style={{ marginBottom: SPACING.sm }}>{icon}</View> : null}
      <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>{title}</Text>
      {subtitle ? (
        <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>{subtitle}</Text>
      ) : null}
    </View>
  );
}

export function DisclaimerBanner({
  text,
  theme,
}: {
  text: string;
  theme: ThemePalette;
}) {
  return (
    <View
      style={[
        styles.disclaimer,
        { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
      ]}
    >
      <ShieldAlert size={16} color={theme.textSecondary} style={{ marginTop: 2 }} />
      <Text style={[styles.disclaimerText, { color: theme.textSecondary }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonIcon: {
    marginRight: SPACING.sm,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  card: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: SPACING.lg,
  },
  badge: {
    borderRadius: RADIUS.full,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignSelf: 'flex-start',
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    minHeight: 46,
    gap: SPACING.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 8,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  sectionAction: {
    fontSize: 14,
    fontWeight: '600',
  },
  emptyState: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: SPACING.xxl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    marginTop: 4,
  },
  disclaimer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  disclaimerText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
});
