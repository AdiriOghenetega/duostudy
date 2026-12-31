import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import type { ImportedDraftQuestion, Question } from '@/domain';
import { formatDifficultyLabel, formatTopicLabel } from '@/features/study';
import { Button, Card, Radii, Spacing, useAppTheme } from '@/ui';

export interface DraftReviewCardProps {
  readonly draft: ImportedDraftQuestion;
  readonly onUpdate: (
    draftId: string,
    updated: Question
  ) => Promise<boolean>;
  readonly onApprove: (draftId: string) => Promise<void>;
  readonly onDiscard: (draftId: string) => Promise<void>;
}

export function DraftReviewCard({
  draft,
  onUpdate,
  onApprove,
  onDiscard,
}: DraftReviewCardProps) {
  const theme = useAppTheme();
  const { question } = draft;

  const [isEditing, setIsEditing] = useState(false);
  const [promptDraft, setPromptDraft] = useState(question.prompt);
  const [explanationDraft, setExplanationDraft] = useState(question.explanation);
  const [editError, setEditError] = useState<string | null>(null);

  const handleSaveEdit = async (): Promise<void> => {
    const trimmedPrompt = promptDraft.trim();
    const trimmedExplanation = explanationDraft.trim();
    if (trimmedPrompt.length === 0 || trimmedExplanation.length === 0) {
      setEditError('Prompt and explanation cannot be empty.');
      return;
    }

    const updated: Question = {
      ...question,
      prompt: trimmedPrompt,
      explanation: trimmedExplanation,
    };
    const ok = await onUpdate(draft.draftId, updated);
    if (!ok) {
      setEditError('Could not save draft edits.');
      return;
    }
    setEditError(null);
    setIsEditing(false);
  };

  return (
    <Card>
      <View style={styles.metaRow}>
        <Text style={[styles.badgeText, { color: theme.primary }]}>
          {question.type === 'mcq' ? 'MCQ' : 'OPEN'} •{' '}
          {formatTopicLabel(question.topic)} •{' '}
          {formatDifficultyLabel(question.difficulty)}
        </Text>
        <Button
          variant="ghost"
          label={isEditing ? 'Cancel' : 'Edit'}
          accessibilityLabel={
            isEditing
              ? `Cancel editing draft ${question.prompt}`
              : `Edit draft ${question.prompt}`
          }
          onPress={() => {
            setPromptDraft(question.prompt);
            setExplanationDraft(question.explanation);
            setEditError(null);
            setIsEditing((prev) => !prev);
          }}
        />
      </View>

      {isEditing ? (
        <View style={styles.editBlock}>
          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
            Prompt
          </Text>
          <TextInput
            accessibilityLabel="Edit draft prompt"
            multiline
            value={promptDraft}
            onChangeText={setPromptDraft}
            style={[
              styles.input,
              {
                color: theme.text,
                backgroundColor: theme.surfaceSubtle,
                borderColor: theme.border,
              },
            ]}
          />
          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
            Explanation
          </Text>
          <TextInput
            accessibilityLabel="Edit draft explanation"
            multiline
            value={explanationDraft}
            onChangeText={setExplanationDraft}
            style={[
              styles.input,
              {
                color: theme.text,
                backgroundColor: theme.surfaceSubtle,
                borderColor: theme.border,
              },
            ]}
          />
          {editError !== null ? (
            <Text style={[styles.errorText, { color: theme.danger }]}>
              {editError}
            </Text>
          ) : null}
          <Button
            variant="secondary"
            label="Save Edits"
            accessibilityLabel="Save draft edits"
            onPress={() => {
              void handleSaveEdit();
            }}
          />
        </View>
      ) : (
        <Text style={[styles.prompt, { color: theme.text }]}>
          {question.prompt}
        </Text>
      )}

      {question.type === 'mcq' ? (
        <View style={styles.listBlock}>
          {question.options.map((opt, idx) => {
            const isAnswer = idx === question.answerIndex;
            return (
              <View
                key={`${draft.draftId}-opt-${idx}`}
                style={[
                  styles.optionPreview,
                  {
                    backgroundColor: isAnswer
                      ? theme.successMuted
                      : theme.surfaceSubtle,
                    borderColor: isAnswer ? theme.success : theme.border,
                  },
                ]}>
                <Text style={[styles.optionText, { color: theme.text }]}>
                  {isAnswer ? '✓ ' : '• '}
                  {opt}
                </Text>
              </View>
            );
          })}
        </View>
      ) : (
        <View style={styles.listBlock}>
          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
            Self-Grade Checklist
          </Text>
          {question.checklist.map((item, idx) => (
            <Text
              key={`${draft.draftId}-chk-${idx}`}
              style={[styles.bodyText, { color: theme.text }]}>
              • {item}
            </Text>
          ))}
        </View>
      )}

      <Text style={[styles.hintText, { color: theme.textSecondary }]}>
        Hint: {question.hint}
      </Text>
      {!isEditing ? (
        <Text style={[styles.bodyText, { color: theme.text }]}>
          Explanation: {question.explanation}
        </Text>
      ) : null}

      <View style={styles.actionRow}>
        <Button
          variant="secondary"
          label="Discard"
          accessibilityLabel={`Discard draft ${question.prompt}`}
          onPress={() => {
            void onDiscard(draft.draftId);
          }}
          style={styles.flexBtn}
        />
        <Button
          label="Approve"
          accessibilityLabel={`Approve draft ${question.prompt}`}
          onPress={() => {
            void onApprove(draft.draftId);
          }}
          style={styles.flexBtn}
        />
      </View>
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
  badgeText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  prompt: {
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 25,
  },
  editBlock: {
    gap: Spacing.sm,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  input: {
    minHeight: 72,
    borderRadius: Radii.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    fontSize: 15,
    lineHeight: 21,
  },
  listBlock: {
    gap: Spacing.xs,
  },
  optionPreview: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radii.sm,
    borderWidth: 1,
  },
  optionText: {
    fontSize: 14,
    lineHeight: 20,
  },
  hintText: {
    fontSize: 13,
    lineHeight: 19,
  },
  bodyText: {
    fontSize: 14,
    lineHeight: 20,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
  },
  actionRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  flexBtn: {
    flex: 1,
  },
});
