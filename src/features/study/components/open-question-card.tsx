import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { isOpenAnswerPassing, type OpenQuestion } from '@/domain';
import {
  Button,
  Card,
  CheckboxRow,
  MIN_TOUCH_TARGET,
  Radii,
  Spacing,
  useAppTheme,
} from '@/ui';

import { formatDifficultyLabel, formatTopicLabel } from '../format-topic';
import { ExplanationPanel } from './explanation-panel';

type OpenStage = 'writing' | 'grading' | 'reviewed';

export interface OpenQuestionCardProps {
  readonly question: OpenQuestion;
  readonly initialDraft?: string;
  readonly isRetry: boolean;
  readonly isLastInQueue: boolean;
  readonly onSaveDraft?: (draft: string) => Promise<void> | void;
  readonly onDraftDirtyChange?: (dirty: boolean) => void;
  readonly onSubmitSelfGrade: (result: {
    readonly passed: boolean;
    readonly openAnswer: string;
  }) => Promise<void>;
  readonly onNext: () => void;
}

export function OpenQuestionCard({
  question,
  initialDraft = '',
  isRetry,
  isLastInQueue,
  onSaveDraft,
  onDraftDirtyChange,
  onSubmitSelfGrade,
  onNext,
}: OpenQuestionCardProps) {
  const theme = useAppTheme();
  const [stage, setStage] = useState<OpenStage>('writing');
  const [showHint, setShowHint] = useState(false);
  const [answerText, setAnswerText] = useState(initialDraft);
  const [checkedIndices, setCheckedIndices] = useState<ReadonlySet<number>>(
    () => new Set<number>()
  );
  const [submitting, setSubmitting] = useState(false);

  const totalItems = question.checklist.length;
  const checkedCount = checkedIndices.size;
  const coveragePercent =
    totalItems > 0 ? Math.round((checkedCount / totalItems) * 100) : 0;
  const passed = isOpenAnswerPassing(checkedCount, totalItems);

  const missedChecklistItems = question.checklist.filter(
    (_, idx) => !checkedIndices.has(idx)
  );

  const handleChangeText = (next: string): void => {
    setAnswerText(next);
    onDraftDirtyChange?.(next.trim().length > 0);
  };

  const handleSaveAnswer = (): void => {
    const trimmed = answerText.trim();
    if (trimmed.length === 0) {
      return;
    }
    // Keep dirty=true while checklist self-grading is still unsubmitted so Exit/back confirms before leaving,
    // and persist the draft immediately so progress is never lost.
    onDraftDirtyChange?.(true);
    void onSaveDraft?.(trimmed);
    setStage('grading');
  };

  const toggleChecklistItem = (index: number): void => {
    if (stage !== 'grading') {
      return;
    }
    setCheckedIndices((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  };

  const handleFinishGrading = async (): Promise<void> => {
    if (stage !== 'grading' || submitting) {
      return;
    }
    setSubmitting(true);
    await onSubmitSelfGrade({
      passed,
      openAnswer: answerText.trim(),
    });
    onDraftDirtyChange?.(false);
    setStage('reviewed');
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

      {stage === 'writing' ? (
        <View style={styles.writingSection}>
          <Text style={[styles.helperText, { color: theme.textSecondary }]}>
            Type your design or use your keyboard&apos;s dictation microphone.
          </Text>
          <TextInput
            accessibilityLabel="Your system design answer"
            placeholder="Outline scale, data model, key components, and trade-offs..."
            placeholderTextColor={theme.textSecondary}
            multiline
            textAlignVertical="top"
            value={answerText}
            onChangeText={handleChangeText}
            style={[
              styles.textInput,
              {
                color: theme.text,
                backgroundColor: theme.surfaceSubtle,
                borderColor: theme.border,
              },
            ]}
          />
          <Button
            label="Save Answer"
            accessibilityLabel="Save Answer"
            disabled={answerText.trim().length === 0}
            onPress={handleSaveAnswer}
          />
        </View>
      ) : (
        <View style={styles.savedSection}>
          <View
            style={[
              styles.savedAnswerBox,
              {
                backgroundColor: theme.surfaceSubtle,
                borderColor: theme.border,
              },
            ]}>
            <Text style={[styles.savedAnswerLabel, { color: theme.textSecondary }]}>
              Your Saved Answer
            </Text>
            <Text style={[styles.savedAnswerText, { color: theme.text }]}>
              {answerText.trim()}
            </Text>
          </View>

          <View style={styles.checklistSection}>
            <Text style={[styles.checklistTitle, { color: theme.text }]}>
              Self-Grade Checklist (70% to pass)
            </Text>
            <Text style={[styles.coverageText, { color: theme.textSecondary }]}>
              Covered {checkedCount} of {totalItems} ({coveragePercent}%)
            </Text>
            {question.checklist.map((item, index) => (
              <CheckboxRow
                key={`${question.id}-check-${index}`}
                label={item}
                checked={checkedIndices.has(index)}
                disabled={stage === 'reviewed'}
                onToggle={() => toggleChecklistItem(index)}
              />
            ))}
          </View>

          {stage === 'grading' ? (
            <Button
              label="Submit Self-Grade"
              accessibilityLabel="Submit Self-Grade"
              disabled={submitting}
              onPress={() => {
                void handleFinishGrading();
              }}
            />
          ) : (
            <View style={styles.feedbackSection}>
              <ExplanationPanel
                question={question}
                passed={passed}
                isRetry={isRetry}
                missedChecklistItems={missedChecklistItems}
              />
              <Button
                label={isLastInQueue && passed ? 'Finish Session' : 'Next Question'}
                accessibilityLabel={
                  isLastInQueue && passed ? 'Finish Session' : 'Next Question'
                }
                onPress={onNext}
              />
            </View>
          )}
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
  writingSection: {
    gap: Spacing.md,
  },
  helperText: {
    fontSize: 14,
    lineHeight: 20,
  },
  textInput: {
    minHeight: 140,
    borderRadius: Radii.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    fontSize: 15,
    lineHeight: 22,
  },
  savedSection: {
    gap: Spacing.md,
  },
  savedAnswerBox: {
    padding: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Spacing.xs,
  },
  savedAnswerLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  savedAnswerText: {
    fontSize: 15,
    lineHeight: 22,
  },
  checklistSection: {
    gap: Spacing.sm,
  },
  checklistTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  coverageText: {
    fontSize: 14,
  },
  feedbackSection: {
    gap: Spacing.md,
  },
});
