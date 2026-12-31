import { router } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { MAX_PASTE_CHARS, MIN_PASTE_CHARS } from '@/data';
import { CANONICAL_TOPICS, type CanonicalTopicId } from '@/domain';
import { formatTopicLabel, useStudy } from '@/features/study';
import {
  Button,
  Card,
  MIN_TOUCH_TARGET,
  Radii,
  ScreenContainer,
  Spacing,
  useAppTheme,
} from '@/ui';

import { DraftReviewCard } from './components/draft-review-card';

const COUNT_OPTIONS: readonly number[] = [1, 3, 5];

export interface ImportScreenProps {
  readonly onBack?: () => void;
}

export function ImportScreen({ onBack }: ImportScreenProps = {}) {
  const theme = useAppTheme();
  const {
    importDrafts,
    customQuestions,
    generateAndStageDrafts,
    updateImportDraft,
    approveImportDraft,
    discardImportDraft,
    deleteCustomQuestion,
  } = useStudy();

  const [pastedText, setPastedText] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [selectedCount, setSelectedCount] = useState<number>(3);
  const [preferredTopic, setPreferredTopic] = useState<
    CanonicalTopicId | undefined
  >(undefined);
  const [generating, setGenerating] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const handleBack = (): void => {
    if (onBack !== undefined) {
      onBack();
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  const trimmedLength = pastedText.trim().length;
  const canSubmit =
    !generating &&
    trimmedLength >= MIN_PASTE_CHARS &&
    trimmedLength <= MAX_PASTE_CHARS;

  const handleGenerate = async (): Promise<void> => {
    if (generating) {
      return;
    }
    setGenerating(true);
    setErrorBanner(null);
    setStatusNotice(null);

    const result = await generateAndStageDrafts({
      text: pastedText,
      count: selectedCount,
      preferredTopic,
      sourceUrl: sourceUrl.trim().length > 0 ? sourceUrl.trim() : undefined,
    });

    setGenerating(false);

    if (!result.ok) {
      setErrorBanner(result.error);
      return;
    }

    setPastedText('');
    setSourceUrl('');
    const dupSuffix =
      result.skippedDuplicateCount > 0
        ? ` (${result.skippedDuplicateCount} duplicate skipped)`
        : '';
    setStatusNotice(
      `Generated ${result.drafts.length} draft ${
        result.drafts.length === 1 ? 'question' : 'questions'
      } below for your review${dupSuffix}.`
    );
  };

  return (
    <ScreenContainer keyboardAvoiding>
      <View style={styles.headerRow}>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
          Import Notes
        </Text>
        <Button
          variant="secondary"
          label="Done"
          accessibilityLabel="Close import screen"
          onPress={handleBack}
        />
      </View>

      <Card>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          Paste Study Text
        </Text>
        <Text style={[styles.helperText, { color: theme.textSecondary }]}>
          Generates draft questions via the stateless import function (no API key in
          the app). Drafts stay out of your study queue until you approve them.
        </Text>

        <TextInput
          accessibilityLabel="Paste study notes"
          placeholder="Paste system design notes, an RFC excerpt, or architecture trade-offs (80–12,000 chars)..."
          placeholderTextColor={theme.textSecondary}
          multiline
          textAlignVertical="top"
          value={pastedText}
          onChangeText={setPastedText}
          style={[
            styles.notesInput,
            {
              color: theme.text,
              backgroundColor: theme.surfaceSubtle,
              borderColor: theme.border,
            },
          ]}
        />
        <Text style={[styles.counterText, { color: theme.textSecondary }]}>
          {trimmedLength.toLocaleString()} / {MAX_PASTE_CHARS.toLocaleString()}{' '}
          chars ({MIN_PASTE_CHARS}+ required)
        </Text>

        <TextInput
          accessibilityLabel="Optional source URL"
          placeholder="Optional source URL (https://...)"
          placeholderTextColor={theme.textSecondary}
          autoCapitalize="none"
          keyboardType="url"
          value={sourceUrl}
          onChangeText={setSourceUrl}
          style={[
            styles.urlInput,
            {
              color: theme.text,
              backgroundColor: theme.surfaceSubtle,
              borderColor: theme.border,
            },
          ]}
        />

        <View style={styles.countRow}>
          <Text style={[styles.fieldTitle, { color: theme.text }]}>
            Questions to generate
          </Text>
          <View style={styles.chipsWrap}>
            {COUNT_OPTIONS.map((num) => {
              const selected = selectedCount === num;
              return (
                <Pressable
                  key={`cnt-${num}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Generate ${num} questions`}
                  accessibilityState={{ selected }}
                  onPress={() => setSelectedCount(num)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: selected
                        ? theme.primaryMuted
                        : theme.surfaceSubtle,
                      borderColor: selected ? theme.primary : theme.border,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.chipText,
                      { color: selected ? theme.primary : theme.text },
                    ]}>
                    {num}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.topicBlock}>
          <Text style={[styles.fieldTitle, { color: theme.text }]}>
            Topic (optional)
          </Text>
          <View style={styles.chipsWrap}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Auto-detect topic"
              accessibilityState={{ selected: preferredTopic === undefined }}
              onPress={() => setPreferredTopic(undefined)}
              style={[
                styles.chip,
                {
                  backgroundColor:
                    preferredTopic === undefined
                      ? theme.primaryMuted
                      : theme.surfaceSubtle,
                  borderColor:
                    preferredTopic === undefined ? theme.primary : theme.border,
                },
              ]}>
              <Text
                style={[
                  styles.chipText,
                  {
                    color:
                      preferredTopic === undefined ? theme.primary : theme.text,
                  },
                ]}>
                Auto
              </Text>
            </Pressable>
            {CANONICAL_TOPICS.map((topic) => {
              const selected = preferredTopic === topic;
              const label = formatTopicLabel(topic);
              return (
                <Pressable
                  key={topic}
                  accessibilityRole="button"
                  accessibilityLabel={`Topic ${label}`}
                  accessibilityState={{ selected }}
                  onPress={() => setPreferredTopic(topic)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: selected
                        ? theme.primaryMuted
                        : theme.surfaceSubtle,
                      borderColor: selected ? theme.primary : theme.border,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.chipText,
                      { color: selected ? theme.primary : theme.text },
                    ]}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {errorBanner !== null ? (
          <View
            accessibilityRole="alert"
            style={[
              styles.bannerBox,
              {
                backgroundColor: theme.dangerMuted,
                borderColor: theme.danger,
              },
            ]}>
            <Text style={[styles.bannerText, { color: theme.danger }]}>
              {errorBanner}
            </Text>
          </View>
        ) : null}

        {statusNotice !== null ? (
          <View
            accessibilityRole="alert"
            style={[
              styles.bannerBox,
              {
                backgroundColor: theme.successMuted,
                borderColor: theme.success,
              },
            ]}>
            <Text style={[styles.bannerText, { color: theme.success }]}>
              {statusNotice}
            </Text>
          </View>
        ) : null}

        {generating ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator color={theme.primary} />
            <Text style={[styles.helperText, { color: theme.textSecondary }]}>
              Generating draft questions...
            </Text>
          </View>
        ) : null}

        <Button
          label={generating ? 'Generating...' : 'Generate Drafts'}
          accessibilityLabel="Generate draft questions"
          disabled={!canSubmit}
          onPress={() => {
            void handleGenerate();
          }}
        />
      </Card>

      {/* Pending Drafts Section */}
      <View style={styles.listSection}>
        <Text
          accessibilityRole="header"
          style={[styles.sectionHeader, { color: theme.text }]}>
          Pending Approval ({importDrafts.length})
        </Text>
        {importDrafts.length === 0 ? (
          <Card>
            <Text style={[styles.helperText, { color: theme.textSecondary }]}>
              No pending drafts. Generated questions appear here for your approval
              before joining study sessions.
            </Text>
          </Card>
        ) : (
          importDrafts.map((draft) => (
            <DraftReviewCard
              key={draft.draftId}
              draft={draft}
              onUpdate={updateImportDraft}
              onApprove={async (id) => {
                await approveImportDraft(id);
              }}
              onDiscard={discardImportDraft}
            />
          ))
        )}
      </View>

      {/* Approved Custom Questions Section */}
      {customQuestions.length > 0 ? (
        <View style={styles.listSection}>
          <Text
            accessibilityRole="header"
            style={[styles.sectionHeader, { color: theme.text }]}>
            Approved Imported Questions ({customQuestions.length})
          </Text>
          {customQuestions.map((q) => (
            <Card key={q.id}>
              <View style={styles.approvedRow}>
                <View style={styles.approvedInfo}>
                  <Text style={[styles.approvedMeta, { color: theme.primary }]}>
                    {formatTopicLabel(q.topic)} • {q.type.toUpperCase()}
                  </Text>
                  <Text style={[styles.approvedPrompt, { color: theme.text }]}>
                    {q.prompt}
                  </Text>
                </View>
                <Button
                  variant="ghost"
                  label="Delete"
                  accessibilityLabel={`Delete imported question ${q.prompt}`}
                  onPress={() => {
                    void deleteCustomQuestion(q.id);
                  }}
                />
              </View>
            </Card>
          ))}
        </View>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  sectionHeader: {
    fontSize: 18,
    fontWeight: '800',
  },
  helperText: {
    fontSize: 14,
    lineHeight: 20,
  },
  notesInput: {
    minHeight: 150,
    borderRadius: Radii.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    fontSize: 15,
    lineHeight: 22,
  },
  counterText: {
    fontSize: 12,
    textAlign: 'right',
  },
  urlInput: {
    minHeight: MIN_TOUCH_TARGET + 4,
    borderRadius: Radii.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    fontSize: 15,
  },
  countRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  topicBlock: {
    gap: Spacing.xs,
  },
  fieldTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs + 2,
  },
  chip: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 2,
    borderRadius: Radii.pill,
    borderWidth: 1,
    justifyContent: 'center',
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  bannerBox: {
    padding: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  bannerText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  listSection: {
    gap: Spacing.md,
  },
  approvedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  approvedInfo: {
    flex: 1,
    gap: 4,
  },
  approvedMeta: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  approvedPrompt: {
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 21,
  },
});
