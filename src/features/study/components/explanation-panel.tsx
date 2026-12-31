import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Question } from '@/domain';
import { MIN_TOUCH_TARGET, Radii, Spacing, useAppTheme } from '@/ui';

import { formatDifficultyLabel, formatTopicLabel } from '../format-topic';

export interface ExplanationPanelProps {
  readonly question: Question;
  readonly passed: boolean;
  readonly isRetry: boolean;
  readonly missedChecklistItems?: readonly string[];
}

export function ExplanationPanel({
  question,
  passed,
  isRetry,
  missedChecklistItems = [],
}: ExplanationPanelProps) {
  const theme = useAppTheme();
  const [expanded, setExpanded] = useState(false);

  const bannerTitle = (() => {
    if (passed) {
      return isRetry ? 'Passed on retry' : 'Correct';
    }
    return question.type === 'mcq'
      ? 'Not quite — returns later in this session'
      : 'Below 70% — returns later in this session';
  })();

  const bannerBg = passed ? theme.successMuted : theme.dangerMuted;
  const bannerAccent = passed ? theme.success : theme.danger;

  return (
    <View style={styles.wrapper}>
      <View
        accessibilityRole="alert"
        style={[
          styles.banner,
          {
            backgroundColor: bannerBg,
            borderColor: bannerAccent,
          },
        ]}>
        <Text style={[styles.bannerTitle, { color: bannerAccent }]}>{bannerTitle}</Text>
        <Text style={[styles.explanation, { color: theme.text }]}>
          {question.explanation}
        </Text>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Read more"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((prev) => !prev)}
        style={({ pressed }) => [
          styles.readMoreToggle,
          {
            backgroundColor: theme.surfaceSubtle,
            borderColor: theme.border,
            opacity: pressed ? 0.85 : 1,
          },
        ]}>
        <Text style={[styles.readMoreLabel, { color: theme.primary }]}>
          {expanded ? 'Hide details' : 'Read more'}
        </Text>
        <Text style={[styles.chevron, { color: theme.textSecondary }]}>
          {expanded ? '▲' : '▼'}
        </Text>
      </Pressable>

      {expanded ? (
        <View
          accessibilityLabel="Read more panel"
          style={[
            styles.readMoreBody,
            {
              backgroundColor: theme.surfaceSubtle,
              borderColor: theme.border,
            },
          ]}>
          <Text style={[styles.metaLine, { color: theme.textSecondary }]}>
            Topic: {formatTopicLabel(question.topic)} • Difficulty:{' '}
            {formatDifficultyLabel(question.difficulty)}
            {question.module !== undefined ? ` • Module ${question.module}` : ''}
          </Text>

          {question.type === 'mcq' ? (
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                Key Takeaway
              </Text>
              <Text style={[styles.sectionBody, { color: theme.text }]}>
                Answer: {question.options[question.answerIndex]}
              </Text>
              <Text style={[styles.sectionBody, { color: theme.textSecondary }]}>
                Recall cue: {question.hint}
              </Text>
            </View>
          ) : (
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                {missedChecklistItems.length > 0
                  ? 'Points to Revisit'
                  : 'All Checklist Points Covered'}
              </Text>
              {missedChecklistItems.length > 0 ? (
                missedChecklistItems.map((item) => (
                  <Text key={item} style={[styles.bullet, { color: theme.text }]}>
                    • {item}
                  </Text>
                ))
              ) : (
                <Text style={[styles.sectionBody, { color: theme.text }]}>
                  You covered every rubric point. Practice articulating concrete numbers
                  and failure trade-offs out loud.
                </Text>
              )}
              <Text style={[styles.sectionBody, { color: theme.textSecondary }]}>
                Recall cue: {question.hint}
              </Text>
            </View>
          )}

          {question.sourceUrl !== undefined ? (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="Open external source reference"
              onPress={() => {
                if (question.sourceUrl !== undefined) {
                  void Linking.openURL(question.sourceUrl).catch(() => {});
                }
              }}
              style={styles.linkButton}>
              <Text style={[styles.linkText, { color: theme.primary }]}>
                Source reference
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: Spacing.sm,
  },
  banner: {
    padding: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Spacing.xs,
  },
  bannerTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  explanation: {
    fontSize: 15,
    lineHeight: 22,
  },
  readMoreToggle: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  readMoreLabel: {
    fontSize: 15,
    fontWeight: '600',
  },
  chevron: {
    fontSize: 12,
  },
  readMoreBody: {
    padding: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  metaLine: {
    fontSize: 13,
    fontWeight: '500',
  },
  section: {
    gap: Spacing.xs,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  sectionBody: {
    fontSize: 14,
    lineHeight: 20,
  },
  bullet: {
    fontSize: 14,
    lineHeight: 20,
  },
  linkButton: {
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: 'center',
  },
  linkText: {
    fontSize: 14,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
});
