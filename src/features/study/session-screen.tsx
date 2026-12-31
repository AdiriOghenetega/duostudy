import { router } from 'expo-router';
import { useCallback, useEffect } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import type { SessionMode, SessionSummary } from '@/domain';
import {
  Button,
  Card,
  ProgressBar,
  ScreenContainer,
  Spacing,
  useAppTheme,
} from '@/ui';

import { McqCard } from './components/mcq-card';
import { OpenQuestionCard } from './components/open-question-card';
import { useStudy } from './study-context';
import { useQuizSession } from './use-quiz-session';

export interface SessionScreenProps {
  readonly mode?: SessionMode;
  readonly onSessionComplete?: (summary: SessionSummary) => void;
  readonly onExitSession?: () => void;
}

export function SessionScreen({
  mode = 'daily',
  onSessionComplete,
  onExitSession,
}: SessionScreenProps) {
  const theme = useAppTheme();
  const {
    status,
    errorMessage,
    openDraftsById,
    progressById,
    saveOpenDraft,
    reload,
  } = useStudy();
  const {
    isInitialized,
    queue,
    currentQuestion,
    attemptKey,
    hasUnsavedOpenDraft,
    setHasUnsavedOpenDraft,
    submitAttempt,
    advanceToNext,
  } = useQuizSession(mode);

  const performExit = useCallback((): void => {
    if (onExitSession !== undefined) {
      onExitSession();
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [onExitSession]);

  const promptDiscardDraftAlert = useCallback((): void => {
    Alert.alert(
      'Discard unfinished response?',
      'You have an ungraded open-question response in progress.',
      [
        { text: 'Keep Working', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: performExit },
      ]
    );
  }, [performExit]);

  const handleExitPress = (): void => {
    if (!hasUnsavedOpenDraft) {
      performExit();
      return;
    }
    promptDiscardDraftAlert();
  };

  useEffect(() => {
    if (!hasUnsavedOpenDraft) {
      return;
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      promptDiscardDraftAlert();
      return true;
    });
    return () => {
      subscription.remove();
    };
  }, [hasUnsavedOpenDraft, promptDiscardDraftAlert]);

  const handleAdvance = (): void => {
    const summary = advanceToNext();
    if (summary !== null) {
      if (onSessionComplete !== undefined) {
        onSessionComplete(summary);
      } else {
        router.replace('/summary');
      }
    }
  };

  if (status === 'loading' || (status === 'ready' && !isInitialized)) {
    return (
      <ScreenContainer scrollable={false} contentContainerStyle={styles.centered}>
        <ActivityIndicator
          size="large"
          color={theme.primary}
          accessibilityLabel="Preparing study session"
        />
        <Text style={[styles.statusText, { color: theme.textSecondary }]}>
          Preparing your session...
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
            style={[styles.emptyTitle, { color: theme.danger }]}>
            Unable to start session
          </Text>
          <Text style={[styles.bodyText, { color: theme.text }]}>
            {errorMessage ?? 'An unexpected error occurred.'}
          </Text>
          <Button
            label="Retry"
            accessibilityLabel="Retry loading session"
            onPress={() => {
              void reload();
            }}
          />
        </Card>
      </ScreenContainer>
    );
  }

  if (queue.totalInitialCount === 0 || currentQuestion === null) {
    return (
      <ScreenContainer contentContainerStyle={styles.centered}>
        <Card>
          <Text
            accessibilityRole="header"
            style={[styles.emptyTitle, { color: theme.text }]}>
            {mode === 'failed'
              ? 'No failed questions to review'
              : 'No questions due right now'}
          </Text>
          <Text style={[styles.bodyText, { color: theme.textSecondary }]}>
            {mode === 'failed'
              ? 'You have cleared all failed questions for today.'
              : 'You are all caught up on due reviews and new questions.'}
          </Text>
          <Button
            label="Back to Home"
            accessibilityLabel="Back to Home"
            onPress={performExit}
          />
        </Card>
      </ScreenContainer>
    );
  }

  const completedCount = queue.completedIds.length;
  const totalCount = queue.totalInitialCount;
  const isLastInQueue = queue.pendingIds.length === 1;

  return (
    <ScreenContainer keyboardAvoiding>
      <View style={styles.topBar}>
        <View style={styles.progressMeta}>
          <Text
            accessibilityLabel={`Session progress: ${completedCount} of ${totalCount} cleared`}
            style={[styles.progressLabel, { color: theme.text }]}>
            {completedCount} / {totalCount} cleared
          </Text>
          <ProgressBar
            value={completedCount}
            max={totalCount}
            accessibilityLabel="Session completion progress"
          />
        </View>
        <Button
          variant="ghost"
          label="Exit"
          accessibilityLabel="Exit session"
          onPress={handleExitPress}
        />
      </View>

      {currentQuestion.type === 'mcq' ? (
        <McqCard
          key={attemptKey}
          question={currentQuestion}
          isRetry={queue.isCurrentRetry}
          isLastInQueue={isLastInQueue}
          onSubmitAnswer={({ passed }) => submitAttempt({ passed })}
          onNext={handleAdvance}
        />
      ) : (
        <OpenQuestionCard
          key={attemptKey}
          question={currentQuestion}
          initialDraft={
            openDraftsById[currentQuestion.id] ??
            (queue.isCurrentRetry
              ? progressById[currentQuestion.id]?.lastOpenAnswer
              : undefined)
          }
          isRetry={queue.isCurrentRetry}
          isLastInQueue={isLastInQueue}
          onSaveDraft={(draft) => saveOpenDraft(currentQuestion.id, draft)}
          onDraftDirtyChange={setHasUnsavedOpenDraft}
          onSubmitSelfGrade={({ passed, openAnswer }) =>
            submitAttempt({ passed, openAnswer })
          }
          onNext={handleAdvance}
        />
      )}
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
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  bodyText: {
    fontSize: 15,
    lineHeight: 22,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  progressMeta: {
    flex: 1,
    gap: Spacing.xs,
  },
  progressLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
});
