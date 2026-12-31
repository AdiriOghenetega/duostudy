import { StyleSheet, View } from 'react-native';

import { Radii, useAppTheme } from './tokens';

export interface ProgressBarProps {
  readonly value: number;
  readonly max: number;
  readonly accessibilityLabel: string;
}

export function ProgressBar({ value, max, accessibilityLabel }: ProgressBarProps) {
  const theme = useAppTheme();
  const safeMax = Math.max(1, max);
  const clamped = Math.min(Math.max(0, value), safeMax);
  const percentage = Math.round((clamped / safeMax) * 100);

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: safeMax, now: clamped }}
      style={[styles.track, { backgroundColor: theme.surfaceSubtle }]}>
      <View
        style={[
          styles.fill,
          {
            width: `${percentage}%`,
            backgroundColor: clamped >= safeMax ? theme.success : theme.primary,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: 10,
    borderRadius: Radii.pill,
    overflow: 'hidden',
    width: '100%',
  },
  fill: {
    height: '100%',
    borderRadius: Radii.pill,
  },
});
