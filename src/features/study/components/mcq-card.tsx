import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { McqQuestion } from '@/domain';
import { Button, Card, MIN_TOUCH_TARGET, Radii, Spacing, useAppTheme } from '@/ui';

import { formatDifficultyLabel, formatTopicLabel } from '../format-topic';
import { ExplanationPanel } from './explanation-panel';

export interface McqCardProps {
  readonly question: McqQuestion;
  readonly isRetry: boolean;
  readonly isLastInQueue: boolean;
  readonly onSubmitAnswer: (result: { readonly passed: boolean }) => Promise<void>;
  readonly onNext: () => void;
}

export function McqCard({
  question,
  isRetry,
  isLastInQueue,
  onSubmitAnswer,
  onNext,
}: McqCardProps) {
  const theme = useAppTheme();
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const passed = submitted && selectedIndex === question.answerIndex;

  const handleSubmit = async (): Promise<void> => {
    if (selectedIndex === null || submitted || submitting) {
      return;
    }
    setSubmitting(true);
    const isCorrect = selectedIndex === question.answerIndex;
    await onSubmitAnswer({ passed: isCorrect });
    setSubmitted(true);
    setSubmitting(false);
  };

  return (
    <Card>
      <View style={styles.metaRow}>
        <Text style={[styles.topicTag, { color: theme.primary }]}>
          {formatTopicLabel(question.topic)} • {formatDifficultyLabel(question.difficulty)}
        </Text>
        {isRetry ? (
          <View style={[styles.retryBadge, { backgroundColor: theme.warningMuted }]}>
            <Text style={[styles.retryBadgeText, { color: theme.warning }]}>Retry</Text>
          </View>
        ) : null}
      </View>

      <Text accessibilityRole="header" style={[styles.prompt, { color: theme.text }]}>
        {question.prompt}
      </Text>

      <View style={styles.hintSection}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={showHint ? 'Hide hint' : 'Show hint'}
          accessibilityState={{ expanded: showHint }}
          onPress={() => setShowHint((prev) => !prev)}
          style={styles.hintButton}>
          <Text style={[styles.hintButtonLabel, { color: theme.primary }]}>
            {showHint ? 'Hide hint' : 'Show hint'}
          </Text>
        </Pressable>
        {showHint ? (
          <View
            style={[
              styles.hintBox,
              {
                backgroundColor: theme.surfaceSubtle,
                borderColor: theme.border,
              },
            ]}>
            <Text style={[styles.hintText, { color: theme.textSecondary }]}>
              Hint: {question.hint}
            </Text>
          </View>
        ) : null}
      </View>

      <View accessibilityRole="radiogroup" style={styles.optionsList}>
        {question.options.map((option, index) => {
          const isSelected = selectedIndex === index;
          const isCorrectOption = index === question.answerIndex;

          const optionBg = (() => {
            if (submitted && isCorrectOption) return theme.successMuted;
            if (submitted && isSelected && !isCorrectOption) return theme.dangerMuted;
            if (isSelected) return theme.primaryMuted;
            return theme.surface;
          })();

          const optionBorder = (() => {
            if (submitted && isCorrectOption) return theme.success;
            if (submitted && isSelected && !isCorrectOption) return theme.danger;
            if (isSelected) return theme.primary;
            return theme.border;
          })();

          return (
            <Pressable
              key={`${question.id}-opt-${index}`}
              accessibilityRole="radio"
              accessibilityLabel={option}
              accessibilityState={{
                selected: isSelected,
                disabled: submitted,
              }}
              disabled={submitted}
              onPress={() => setSelectedIndex(index)}
              style={({ pressed }) => [
                styles.optionRow,
                {
                  backgroundColor: optionBg,
                  borderColor: optionBorder,
                  opacity: pressed && !submitted ? 0.85 : 1,
                },
              ]}>
              <Text style={[styles.optionText, { color: theme.text }]}>{option}</Text>
            </Pressable>
          );
        })}
      </View>

      {!submitted ? (
        <Button
          label="Submit Answer"
          accessibilityLabel="Submit Answer"
          disabled={selectedIndex === null || submitting}
          onPress={() => {
            void handleSubmit();
          }}
        />
      ) : (
        <View style={styles.feedbackSection}>
          <ExplanationPanel question={question} passed={passed} isRetry={isRetry} />
          <Button
            label={isLastInQueue && passed ? 'Finish Session' : 'Next Question'}
            accessibilityLabel={
              isLastInQueue && passed ? 'Finish Session' : 'Next Question'
            }
            onPress={onNext}
          />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  topicTag: {
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  retryBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: Radii.pill,
  },
  retryBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  prompt: {
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 28,
  },
  hintSection: {
    gap: Spacing.xs,
  },
  hintButton: {
    alignSelf: 'flex-start',
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
  },
  hintButtonLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  hintBox: {
    padding: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  hintText: {
    fontSize: 14,
    lineHeight: 20,
  },
  optionsList: {
    gap: Spacing.sm,
  },
  optionRow: {
    minHeight: MIN_TOUCH_TARGET + 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1.5,
    justifyContent: 'center',
  },
  optionText: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '500',
  },
  feedbackSection: {
    gap: Spacing.md,
  },
});
