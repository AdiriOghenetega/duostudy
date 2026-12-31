import DateTimePicker, {
  DateTimePickerAndroid,
} from '@react-native-community/datetimepicker';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  Keyboard,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  clampDailyGoal,
  dateToTimeOfDay,
  isNudgeAfterDailyTime,
  MAX_DAILY_GOAL,
  MIN_DAILY_GOAL,
  timeOfDayToDate,
  type TimeOfDay,
  type TopicId,
} from '@/domain';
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

const GOAL_PRESETS: readonly number[] = [3, 5, 10, 20, 30];

type ReminderPickerTarget = 'daily' | 'nudge';

export interface SettingsScreenProps {
  readonly onBack?: () => void;
}

export function SettingsScreen({ onBack }: SettingsScreenProps = {}) {
  const theme = useAppTheme();
  const {
    questions,
    activeQuestions,
    settings,
    reminderPermission,
    updateSettings,
    setRemindersEnabled,
    resetAllProgress,
  } = useStudy();

  const [customGoalInput, setCustomGoalInput] = useState<string | null>(null);
  const [goalFeedback, setGoalFeedback] = useState<{
    readonly tone: 'success' | 'error';
    readonly message: string;
  } | null>(null);
  const [activeIosPicker, setActiveIosPicker] =
    useState<ReminderPickerTarget | null>(null);
  const [iosPickerDraft, setIosPickerDraft] = useState<Date>(() =>
    timeOfDayToDate(settings.reminders.dailyTime)
  );
  const [timeError, setTimeError] = useState<string | null>(null);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [resetDoneNotice, setResetDoneNotice] = useState(false);

  const topicsWithCounts = useMemo(() => {
    const counts = new Map<TopicId, number>();
    for (const q of questions) {
      counts.set(q.topic, (counts.get(q.topic) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([topic, count]) => ({ topic, count }))
      .sort((a, b) =>
        formatTopicLabel(a.topic).localeCompare(formatTopicLabel(b.topic))
      );
  }, [questions]);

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

  const formatGoalSavedMessage = (goal: number, wasClamped: boolean): string => {
    const unit = goal === 1 ? 'question' : 'questions';
    const clampNote = wasClamped ? ' (clamped to 1–50)' : '';
    return `Saved: ${goal} ${unit} per day${clampNote}.`;
  };

  const applyDailyGoal = async (
    rawGoal: number,
    wasClamped: boolean = false
  ): Promise<void> => {
    const clamped = clampDailyGoal(rawGoal);
    const clampedChanged = wasClamped || clamped !== Math.floor(rawGoal);
    setCustomGoalInput(null);
    if (clamped !== settings.dailyGoal) {
      await updateSettings({
        ...settings,
        dailyGoal: clamped,
      });
    }
    setGoalFeedback({
      tone: 'success',
      message: formatGoalSavedMessage(clamped, clampedChanged),
    });
  };

  const handleApplyCustomGoal = (): void => {
    Keyboard.dismiss();

    if (customGoalInput === null) {
      setGoalFeedback({
        tone: 'success',
        message: formatGoalSavedMessage(settings.dailyGoal, false),
      });
      return;
    }

    const trimmed = customGoalInput.trim();
    if (trimmed.length === 0 || !/^-?\d+$/.test(trimmed)) {
      setCustomGoalInput(null);
      setGoalFeedback({
        tone: 'error',
        message: 'Enter a whole number between 1 and 50.',
      });
      return;
    }

    const parsed = Number.parseInt(trimmed, 10);
    const wasOutOfBounds = parsed < MIN_DAILY_GOAL || parsed > MAX_DAILY_GOAL;
    void applyDailyGoal(parsed, wasOutOfBounds);
  };

  const handleSelectAllTopics = (): void => {
    if (settings.selectedTopics.length === 0) {
      return;
    }
    void updateSettings({
      ...settings,
      selectedTopics: [],
    });
  };

  const handleToggleTopic = (topic: TopicId): void => {
    const exists = settings.selectedTopics.includes(topic);
    const nextSelected = exists
      ? settings.selectedTopics.filter((t) => t !== topic)
      : [...settings.selectedTopics, topic];

    void updateSettings({
      ...settings,
      selectedTopics: nextSelected,
    });
  };

  const handleToggleReminders = (nextEnabled: boolean): void => {
    setTimeError(null);
    void setRemindersEnabled(nextEnabled);
  };

  const handleAdjustReminderTimes = (
    nextDailyTime: TimeOfDay,
    nextNudgeTime: TimeOfDay
  ): boolean => {
    if (!isNudgeAfterDailyTime(nextDailyTime, nextNudgeTime)) {
      setTimeError('Later nudge must be after the daily reminder time.');
      return false;
    }
    setTimeError(null);
    void updateSettings({
      ...settings,
      reminders: {
        ...settings.reminders,
        dailyTime: nextDailyTime,
        nudgeTime: nextNudgeTime,
      },
    });
    return true;
  };

  const handleOpenTimePicker = (target: ReminderPickerTarget): void => {
    setTimeError(null);
    const currentTime =
      target === 'daily'
        ? settings.reminders.dailyTime
        : settings.reminders.nudgeTime;
    const initialDate = timeOfDayToDate(currentTime);

    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: initialDate,
        mode: 'time',
        is24Hour: true,
        onValueChange: (_event, selectedDate) => {
          const pickedTime = dateToTimeOfDay(selectedDate);
          if (target === 'daily') {
            handleAdjustReminderTimes(pickedTime, settings.reminders.nudgeTime);
          } else {
            handleAdjustReminderTimes(settings.reminders.dailyTime, pickedTime);
          }
        },
      });
      return;
    }

    if (activeIosPicker === target) {
      setActiveIosPicker(null);
      return;
    }

    setIosPickerDraft(initialDate);
    setActiveIosPicker(target);
  };

  const handleConfirmIosPicker = (): void => {
    if (activeIosPicker === null) {
      return;
    }
    const pickedTime = dateToTimeOfDay(iosPickerDraft);
    const ok =
      activeIosPicker === 'daily'
        ? handleAdjustReminderTimes(pickedTime, settings.reminders.nudgeTime)
        : handleAdjustReminderTimes(settings.reminders.dailyTime, pickedTime);

    if (ok) {
      setActiveIosPicker(null);
    }
  };

  const handleCancelIosPicker = (): void => {
    setActiveIosPicker(null);
    setTimeError(null);
  };

  const handleConfirmReset = async (): Promise<void> => {
    await resetAllProgress();
    setConfirmingReset(false);
    setResetDoneNotice(true);
  };

  const allTopicsSelected = settings.selectedTopics.length === 0;

  return (
    <ScreenContainer keyboardAvoiding>
      <View style={styles.headerRow}>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
          Settings
        </Text>
        <Button
          variant="secondary"
          label="Done"
          accessibilityLabel="Close settings"
          onPress={handleBack}
        />
      </View>

      {/* 1. Daily Goal (1-50) */}
      <Card>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          Daily Question Goal (1–50)
        </Text>
        <View style={styles.stepperRow}>
          <Button
            variant="secondary"
            label="−"
            accessibilityLabel="Decrease daily goal"
            disabled={settings.dailyGoal <= MIN_DAILY_GOAL}
            onPress={() => {
              void applyDailyGoal(settings.dailyGoal - 1);
            }}
          />
          <Text
            accessibilityLabel={`Current daily goal ${settings.dailyGoal} questions`}
            style={[styles.goalValue, { color: theme.text }]}>
            {settings.dailyGoal}
          </Text>
          <Button
            variant="secondary"
            label="+"
            accessibilityLabel="Increase daily goal"
            disabled={settings.dailyGoal >= MAX_DAILY_GOAL}
            onPress={() => {
              void applyDailyGoal(settings.dailyGoal + 1);
            }}
          />
        </View>

        <View style={styles.chipsWrap}>
          {GOAL_PRESETS.map((preset) => {
            const active = settings.dailyGoal === preset;
            return (
              <Pressable
                key={`preset-${preset}`}
                accessibilityRole="button"
                accessibilityLabel={`Set daily goal to ${preset}`}
                accessibilityState={{ selected: active }}
                onPress={() => {
                  void applyDailyGoal(preset);
                }}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? theme.primaryMuted : theme.surfaceSubtle,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}>
                <Text
                  style={[
                    styles.chipLabel,
                    { color: active ? theme.primary : theme.text },
                  ]}>
                  {preset} / day
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.customGoalRow}>
          <TextInput
            accessibilityLabel="Custom daily goal"
            keyboardType="number-pad"
            value={customGoalInput ?? String(settings.dailyGoal)}
            onChangeText={(text) => {
              setGoalFeedback(null);
              setCustomGoalInput(text);
            }}
            onSubmitEditing={handleApplyCustomGoal}
            placeholder="1-50"
            placeholderTextColor={theme.textSecondary}
            style={[
              styles.goalInput,
              {
                color: theme.text,
                backgroundColor: theme.surfaceSubtle,
                borderColor:
                  customGoalInput !== null &&
                  customGoalInput.trim() !== String(settings.dailyGoal)
                    ? theme.primary
                    : theme.border,
              },
            ]}
          />
          <Button
            variant={
              customGoalInput !== null &&
              customGoalInput.trim() !== String(settings.dailyGoal)
                ? 'primary'
                : 'secondary'
            }
            label="Apply"
            accessibilityLabel="Apply custom daily goal"
            onPress={handleApplyCustomGoal}
          />
        </View>

        {goalFeedback !== null ? (
          <View
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[
              styles.goalFeedbackBox,
              {
                backgroundColor:
                  goalFeedback.tone === 'success'
                    ? theme.successMuted
                    : theme.dangerMuted,
                borderColor:
                  goalFeedback.tone === 'success' ? theme.success : theme.danger,
              },
            ]}>
            <Text
              style={[
                styles.goalFeedbackText,
                {
                  color:
                    goalFeedback.tone === 'success'
                      ? theme.success
                      : theme.danger,
                },
              ]}>
              {goalFeedback.message}
            </Text>
          </View>
        ) : null}
      </Card>

      {/* 2. Topic Filter */}
      <Card>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Topic Filter</Text>
        <Text style={[styles.helperText, { color: theme.textSecondary }]}>
          Active pool: {activeQuestions.length}{' '}
          {activeQuestions.length === 1 ? 'question' : 'questions'}
        </Text>

        <View style={styles.chipsWrap}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel="All topics"
            accessibilityState={{ checked: allTopicsSelected }}
            onPress={handleSelectAllTopics}
            style={[
              styles.chip,
              {
                backgroundColor: allTopicsSelected
                  ? theme.primaryMuted
                  : theme.surfaceSubtle,
                borderColor: allTopicsSelected ? theme.primary : theme.border,
              },
            ]}>
            <Text
              style={[
                styles.chipLabel,
                { color: allTopicsSelected ? theme.primary : theme.text },
              ]}>
              All topics ({questions.length})
            </Text>
          </Pressable>

          {topicsWithCounts.map(({ topic, count }) => {
            const isSelected = settings.selectedTopics.includes(topic);
            const label = formatTopicLabel(topic);
            return (
              <Pressable
                key={topic}
                accessibilityRole="checkbox"
                accessibilityLabel={`Filter topic ${label}`}
                accessibilityState={{ checked: isSelected }}
                onPress={() => handleToggleTopic(topic)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: isSelected
                      ? theme.primaryMuted
                      : theme.surfaceSubtle,
                    borderColor: isSelected ? theme.primary : theme.border,
                  },
                ]}>
                <Text
                  style={[
                    styles.chipLabel,
                    { color: isSelected ? theme.primary : theme.text },
                  ]}>
                  {label} ({count})
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      {/* 3. Local Reminders */}
      <Card>
        <View style={styles.switchRow}>
          <View style={styles.switchCopy}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Local Reminders
            </Text>
            <Text style={[styles.helperText, { color: theme.textSecondary }]}>
              Daily reminder plus an evening nudge cancelled once today&apos;s goal is met.
            </Text>
          </View>
          <Switch
            accessibilityRole="switch"
            accessibilityLabel="Enable daily reminders"
            accessibilityState={{ checked: settings.reminders.enabled }}
            value={settings.reminders.enabled}
            onValueChange={handleToggleReminders}
          />
        </View>

        {reminderPermission === 'denied' ? (
          <View
            accessibilityRole="alert"
            style={[
              styles.alertBox,
              {
                backgroundColor: theme.warningMuted,
                borderColor: theme.warning,
              },
            ]}>
            <Text style={[styles.alertTitle, { color: theme.warning }]}>
              Notification permission denied
            </Text>
            <Text style={[styles.alertBody, { color: theme.text }]}>
              Notifications are turned off in your phone&apos;s system settings. Enable
              notifications for Expo Go to receive study reminders.
            </Text>
            <Button
              variant="secondary"
              label="Open System Settings"
              accessibilityLabel="Open System Settings"
              onPress={() => {
                void Linking.openSettings().catch(() => {});
              }}
            />
          </View>
        ) : null}

        <View style={styles.timeRow}>
          <View style={styles.timeLabelGroup}>
            <Text style={[styles.timeTitle, { color: theme.text }]}>
              Daily reminder
            </Text>
            <Text
              accessibilityLabel={`Daily reminder time ${settings.reminders.dailyTime}`}
              style={[styles.timeValue, { color: theme.primary }]}>
              {settings.reminders.dailyTime}
            </Text>
          </View>
          <Button
            variant="secondary"
            label="Change"
            accessibilityLabel="Change daily reminder time"
            onPress={() => handleOpenTimePicker('daily')}
          />
        </View>

        <View style={styles.timeRow}>
          <View style={styles.timeLabelGroup}>
            <Text style={[styles.timeTitle, { color: theme.text }]}>Later nudge</Text>
            <Text
              accessibilityLabel={`Later nudge time ${settings.reminders.nudgeTime}`}
              style={[styles.timeValue, { color: theme.primary }]}>
              {settings.reminders.nudgeTime}
            </Text>
          </View>
          <Button
            variant="secondary"
            label="Change"
            accessibilityLabel="Change later nudge time"
            onPress={() => handleOpenTimePicker('nudge')}
          />
        </View>

        {Platform.OS !== 'android' && activeIosPicker !== null ? (
          <View
            style={[
              styles.iosPickerPanel,
              {
                backgroundColor: theme.surfaceSubtle,
                borderColor: theme.border,
              },
            ]}>
            <Text style={[styles.iosPickerTitle, { color: theme.text }]}>
              {activeIosPicker === 'daily'
                ? 'Select daily reminder time'
                : 'Select later nudge time'}
            </Text>
            <DateTimePicker
              testID={`ios-time-picker-${activeIosPicker}`}
              value={iosPickerDraft}
              mode="time"
              display="spinner"
              themeVariant={theme.isDark ? 'dark' : 'light'}
              onValueChange={(_event, selectedDate) => {
                setIosPickerDraft(selectedDate);
              }}
            />
            <View style={styles.confirmButtons}>
              <Button
                variant="secondary"
                label="Cancel"
                accessibilityLabel="Cancel time picker"
                onPress={handleCancelIosPicker}
                style={styles.flexButton}
              />
              <Button
                label="Save Time"
                accessibilityLabel="Confirm time picker"
                onPress={handleConfirmIosPicker}
                style={styles.flexButton}
              />
            </View>
          </View>
        ) : null}

        {timeError !== null ? (
          <Text
            accessibilityRole="alert"
            style={[styles.errorInline, { color: theme.danger }]}>
            {timeError}
          </Text>
        ) : null}
      </Card>

      {/* 4. Reset Progress */}
      <Card>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          Study Progress
        </Text>
        <Text style={[styles.helperText, { color: theme.textSecondary }]}>
          Clears Leitner review boxes, today&apos;s count, and your streak while keeping
          your goal, topic filter, and reminder times.
        </Text>

        {resetDoneNotice ? (
          <Text
            accessibilityRole="alert"
            style={[styles.resetSuccess, { color: theme.success }]}>
            Study progress has been reset.
          </Text>
        ) : null}

        {!confirmingReset ? (
          <Button
            variant="danger"
            label="Reset Progress"
            accessibilityLabel="Reset progress"
            onPress={() => {
              setResetDoneNotice(false);
              setConfirmingReset(true);
            }}
          />
        ) : (
          <View
            accessibilityRole="alert"
            style={[
              styles.confirmBox,
              {
                backgroundColor: theme.dangerMuted,
                borderColor: theme.danger,
              },
            ]}>
            <Text style={[styles.confirmTitle, { color: theme.danger }]}>
              Confirm Reset?
            </Text>
            <Text style={[styles.alertBody, { color: theme.text }]}>
              This action cannot be undone. All question progress and streaks will be
              cleared on this device.
            </Text>
            <View style={styles.confirmButtons}>
              <Button
                variant="secondary"
                label="Cancel"
                accessibilityLabel="Cancel reset progress"
                onPress={() => setConfirmingReset(false)}
                style={styles.flexButton}
              />
              <Button
                variant="danger"
                label="Confirm Reset"
                accessibilityLabel="Confirm reset progress"
                onPress={() => {
                  void handleConfirmReset();
                }}
                style={styles.flexButton}
              />
            </View>
          </View>
        )}
      </Card>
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
  helperText: {
    fontSize: 14,
    lineHeight: 20,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  goalValue: {
    fontSize: 28,
    fontWeight: '800',
    minWidth: 60,
    textAlign: 'center',
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  chip: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radii.pill,
    borderWidth: 1,
    justifyContent: 'center',
  },
  chipLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  customGoalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  goalFeedbackBox: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radii.md,
    borderWidth: 1,
  },
  goalFeedbackText: {
    fontSize: 14,
    fontWeight: '600',
  },
  goalInput: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET + 4,
    borderRadius: Radii.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    fontSize: 16,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  switchCopy: {
    flex: 1,
    gap: 4,
  },
  alertBox: {
    padding: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  alertTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  alertBody: {
    fontSize: 14,
    lineHeight: 20,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  timeLabelGroup: {
    gap: 2,
  },
  timeTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  timeValue: {
    fontSize: 20,
    fontWeight: '800',
  },
  iosPickerPanel: {
    padding: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  iosPickerTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  errorInline: {
    fontSize: 14,
    fontWeight: '600',
  },
  resetSuccess: {
    fontSize: 14,
    fontWeight: '600',
  },
  confirmBox: {
    padding: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  confirmTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  confirmButtons: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  flexButton: {
    flex: 1,
  },
});
