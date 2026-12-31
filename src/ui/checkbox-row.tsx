import { Pressable, StyleSheet, Text, View } from 'react-native';

import { MIN_TOUCH_TARGET, Radii, Spacing, useAppTheme } from './tokens';

export interface CheckboxRowProps {
  readonly label: string;
  readonly checked: boolean;
  readonly onToggle: () => void;
  readonly disabled?: boolean;
  readonly accessibilityLabel?: string;
}

export function CheckboxRow({
  label,
  checked,
  onToggle,
  disabled = false,
  accessibilityLabel,
}: CheckboxRowProps) {
  const theme = useAppTheme();

  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={onToggle}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: checked ? theme.primaryMuted : theme.surface,
          borderColor: checked ? theme.primary : theme.border,
          opacity: disabled ? 0.65 : pressed ? 0.85 : 1,
        },
      ]}>
      <View
        style={[
          styles.box,
          {
            backgroundColor: checked ? theme.primary : 'transparent',
            borderColor: checked ? theme.primary : theme.textSecondary,
          },
        ]}>
        {checked ? <Text style={[styles.checkmark, { color: theme.primaryText }]}>✓</Text> : null}
      </View>
      <Text style={[styles.label, { color: theme.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: MIN_TOUCH_TARGET + 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkmark: {
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 16,
  },
  label: {
    flex: 1,
    fontSize: 15,
    lineHeight: 21,
  },
});
