import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import {
  Button,
  Card,
  ProgressBar,
  ScreenContainer,
  Spacing,
  useAppTheme,
} from '@/ui';

import { useStudy } from './study-context';

export interface SummaryScreenProps {
  readonly onBackHome?: () => void;
  readonly onPracticeMore?: () => void;
}

export function SummaryScreen({
  onBackHome,
  onPracticeMore,
}: SummaryScreenProps = {}) {
  const theme = useAppTheme();
  const { lastSessionSummary, dailyGoalStatus, eligibleDailyQuestions } = useStudy();

  const handleBackHome = (): void => {
    if (onBackHome !== undefined) {
      onBackHome();
      return;
    }
    router.replace('/');
  };

  const handlePracticeMore = (): void => {
    if (onPracticeMore !== undefined) {
      onPracticeMore();
      return;
    }
    router.push({ pathname: '/session', params: { mode: 'daily' } });
  };

  const accuracyPercent =
    lastSessionSummary !== null && lastSessionSummary.totalQuestions > 0
      ? Math.round(
          (lastSessionSummary.passedFirstTryCount /
            lastSessionSummary.totalQuestions) *
            100
        )
      : 0;

  return (
    <ScreenContainer>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
          Session Complete
        </Text>
        <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
          {dailyGoalStatus.goalMetToday
            ? 'Daily goal reached — nice consistency!'
            : 'Keep going to hit today’s goal.'}
        </Text>
      </View>

      {lastSessionSummary !== null ? (
        <Card>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            Session Breakdown
          </Text>
          <View style={styles.statsGrid}>
            <View
              accessible
              accessibilityLabel={`Cleared ${lastSessionSummary.completedCount} questions`}
              style={styles.statItem}>
              <Text style={[styles.statValue, { color: theme.text }]}>
                {lastSessionSummary.completedCount}
              </Text>
              <Text style={[styles.statLabel, { color: theme.textSecondary }]}>
                Cleared
              </Text>
            </View>
            <View
              accessible
              accessibilityLabel={`First-try accuracy ${accuracyPercent} percent`}
              style={styles.statItem}>
              <Text style={[styles.statValue, { color: theme.text }]}>
                {accuracyPercent}%
              </Text>
              <Text style={[styles.statLabel, { color: theme.textSecondary }]}>
                First-try
              </Text>
            </View>
            <View
              accessible
              accessibilityLabel={`Retried ${lastSessionSummary.retriedCount} questions`}
              style={styles.statItem}>
              <Text style={[styles.statValue, { color: theme.text }]}>
                {lastSessionSummary.retriedCount}
              </Text>
              <Text style={[styles.statLabel, { color: theme.textSecondary }]}>
                Retried
              </Text>
            </View>
          </View>
        </Card>
      ) : null}

      <Card>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          Daily Goal & Streak
        </Text>
        <Text style={[styles.goalMetric, { color: theme.text }]}>
          {dailyGoalStatus.passedCount} / {dailyGoalStatus.effectiveGoal} questions today
        </Text>
        <ProgressBar
          value={dailyGoalStatus.passedCount}
          max={dailyGoalStatus.effectiveGoal}
          accessibilityLabel="Daily goal progress"
        />
        <Text style={[styles.streakLine, { color: theme.textSecondary }]}>
          Current streak: {dailyGoalStatus.currentStreak}{' '}
          {dailyGoalStatus.currentStreak === 1 ? 'day' : 'days'}
        </Text>
      </Card>

      <View style={styles.actions}>
        <Button
          label="Back to Home"
          accessibilityLabel="Back to Home"
          onPress={handleBackHome}
        />
        {eligibleDailyQuestions.length > 0 ? (
          <Button
            variant="secondary"
            label="Practice More"
            accessibilityLabel="Practice More"
            onPress={handlePracticeMore}
          />
        ) : null}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: Spacing.xs,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 15,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  statsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  statValue: {
    fontSize: 24,
    fontWeight: '800',
  },
  statLabel: {
    fontSize: 13,
  },
  goalMetric: {
    fontSize: 18,
    fontWeight: '700',
  },
  streakLine: {
    fontSize: 14,
  },
  actions: {
    gap: Spacing.md,
  },
});
