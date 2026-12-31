import { router } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import {
  Button,
  Card,
  ProgressBar,
  Radii,
  ScreenContainer,
  Spacing,
  useAppTheme,
} from '@/ui';

import { useStudy } from './study-context';

export interface HomeScreenProps {
  readonly onStartSession?: () => void;
  readonly onReviewFailed?: () => void;
  readonly onOpenSettings?: () => void;
  readonly onOpenImport?: () => void;
}

export function HomeScreen({
  onStartSession,
  onReviewFailed,
  onOpenSettings,
  onOpenImport,
}: HomeScreenProps = {}) {
  const theme = useAppTheme();
  const {
    status,
    errorMessage,
    activeQuestions,
    eligibleDailyQuestions,
    failedQuestions,
    importDrafts,
    dailyGoalStatus,
    reload,
  } = useStudy();

  if (status === 'loading') {
    return (
      <ScreenContainer scrollable={false} contentContainerStyle={styles.centered}>
        <ActivityIndicator
          size="large"
          color={theme.primary}
          accessibilityLabel="Loading study progress"
        />
        <Text style={[styles.statusText, { color: theme.textSecondary }]}>
          Loading your study plan...
        </Text>
      </ScreenContainer>
    );
  }

  if (status === 'error') {
    return (
      <ScreenContainer contentContainerStyle={styles.centered}>
        <Card>
          <Text
            accessibilityRole="header"
            style={[styles.errorTitle, { color: theme.danger }]}>
            Could not load study data
          </Text>
          <Text style={[styles.bodyText, { color: theme.text }]}>
            {errorMessage ?? 'An unexpected error occurred while reading local storage.'}
          </Text>
          <Button
            label="Retry"
            accessibilityLabel="Retry loading study data"
            onPress={() => {
              void reload();
            }}
          />
        </Card>
      </ScreenContainer>
    );
  }

  const handleStart = (): void => {
    if (onStartSession !== undefined) {
      onStartSession();
      return;
    }
    router.push({ pathname: '/session', params: { mode: 'daily' } });
  };

  const handleReviewFailed = (): void => {
    if (onReviewFailed !== undefined) {
      onReviewFailed();
      return;
    }
    router.push({ pathname: '/session', params: { mode: 'failed' } });
  };

  const handleOpenSettings = (): void => {
    if (onOpenSettings !== undefined) {
      onOpenSettings();
      return;
    }
    router.push('/settings');
  };

  const handleOpenImport = (): void => {
    if (onOpenImport !== undefined) {
      onOpenImport();
      return;
    }
    router.push('/import');
  };

  const isBankEmpty = activeQuestions.length === 0;
  const isAllCaughtUp = !isBankEmpty && eligibleDailyQuestions.length === 0;

  return (
    <ScreenContainer>
      <View style={styles.rowBetween}>
        <View style={styles.header}>
          <Text
            accessibilityRole="header"
            style={[styles.appTitle, { color: theme.text }]}>
            DuoStudy
          </Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            Daily System Design Practice
          </Text>
        </View>
        <Button
          variant="secondary"
          label="Settings"
          accessibilityLabel="Open settings"
          onPress={handleOpenSettings}
        />
      </View>

      <Card>
        <View style={styles.rowBetween}>
          <Text style={[styles.cardTitle, { color: theme.text }]}>Today&apos;s Progress</Text>
          <View
            style={[
              styles.pill,
              {
                backgroundColor: dailyGoalStatus.goalMetToday
                  ? theme.successMuted
                  : theme.primaryMuted,
              },
            ]}>
            <Text
              style={[
                styles.pillText,
                {
                  color: dailyGoalStatus.goalMetToday ? theme.success : theme.primary,
                },
              ]}>
              {dailyGoalStatus.goalMetToday ? 'Goal met' : 'In progress'}
            </Text>
          </View>
        </View>

        <Text
          accessibilityLabel={`Completed ${dailyGoalStatus.passedCount} of ${dailyGoalStatus.effectiveGoal} questions today`}
          style={[styles.metricLarge, { color: theme.text }]}>
          {dailyGoalStatus.passedCount} / {dailyGoalStatus.effectiveGoal}
        </Text>

        <ProgressBar
          value={dailyGoalStatus.passedCount}
          max={dailyGoalStatus.effectiveGoal}
          accessibilityLabel="Today's goal progress"
        />
      </Card>

      <Card>
        <View style={styles.rowBetween}>
          <View>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Current Streak</Text>
            <Text
              accessibilityLabel={`Current streak ${dailyGoalStatus.currentStreak} days`}
              style={[styles.metricMedium, { color: theme.text }]}>
              {dailyGoalStatus.currentStreak}{' '}
              {dailyGoalStatus.currentStreak === 1 ? 'day' : 'days'}
            </Text>
          </View>
          <View style={styles.bestStreakBox}>
            <Text style={[styles.bestLabel, { color: theme.textSecondary }]}>Best</Text>
            <Text style={[styles.bestValue, { color: theme.text }]}>
              {dailyGoalStatus.bestStreak}{' '}
              {dailyGoalStatus.bestStreak === 1 ? 'day' : 'days'}
            </Text>
          </View>
        </View>
      </Card>

      {isBankEmpty ? (
        <Card>
          <Text style={[styles.cardTitle, { color: theme.text }]}>
            No questions available
          </Text>
          <Text style={[styles.bodyText, { color: theme.textSecondary }]}>
            The active question bank is currently empty.
          </Text>
        </Card>
      ) : null}

      {isAllCaughtUp ? (
        <Card>
          <Text style={[styles.cardTitle, { color: theme.text }]}>
            All caught up for today
          </Text>
          <Text style={[styles.bodyText, { color: theme.textSecondary }]}>
            Every active question is scheduled for a future Leitner review date.
          </Text>
        </Card>
      ) : null}

      <View style={styles.actions}>
        <Button
          label="Start"
          accessibilityLabel="Start daily study session"
          disabled={eligibleDailyQuestions.length === 0}
          onPress={handleStart}
        />
        <Button
          variant="secondary"
          label={`Review failed (${failedQuestions.length})`}
          accessibilityLabel={`Review failed questions, ${failedQuestions.length} due`}
          disabled={failedQuestions.length === 0}
          onPress={handleReviewFailed}
        />
        <Button
          variant="secondary"
          label={
            importDrafts.length > 0
              ? `Import notes (${importDrafts.length} pending)`
              : 'Import notes'
          }
          accessibilityLabel="Import study notes"
          onPress={handleOpenImport}
        />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    justifyContent: 'center',
  },
  statusText: {
    fontSize: 15,
    textAlign: 'center',
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  header: {
    gap: Spacing.xs,
  },
  appTitle: {
    fontSize: 30,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 15,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  pill: {
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  pillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  metricLarge: {
    fontSize: 28,
    fontWeight: '800',
  },
  metricMedium: {
    fontSize: 24,
    fontWeight: '800',
    marginTop: 2,
  },
  bestStreakBox: {
    alignItems: 'flex-end',
  },
  bestLabel: {
    fontSize: 13,
  },
  bestValue: {
    fontSize: 16,
    fontWeight: '700',
  },
  bodyText: {
    fontSize: 15,
    lineHeight: 22,
  },
  actions: {
    gap: Spacing.md,
  },
});
