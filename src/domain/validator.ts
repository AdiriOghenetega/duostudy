import { findDuplicatePrompts, type PromptEntry } from './duplicate-detector';
import { isCanonicalTopic, type CanonicalTopicId } from './topics';
import type {
  BaseQuestion,
  Difficulty,
  DraftBatchQuestion,
  DraftQuestionBatch,
  McqQuestion,
  OpenQuestion,
  Question,
  QuestionBank,
  SourceVerificationStatus,
} from './types';

export interface ValidationIssue {
  readonly path: string;
  readonly message: string;
}

export type ValidationResult =
  | { readonly ok: true; readonly value: QuestionBank }
  | { readonly ok: false; readonly errors: readonly ValidationIssue[] };

export type SingleQuestionValidationResult =
  | { readonly ok: true; readonly value: Question }
  | { readonly ok: false; readonly errors: readonly ValidationIssue[] };

export type DraftBatchValidationResult =
  | { readonly ok: true; readonly value: DraftQuestionBatch }
  | { readonly ok: false; readonly errors: readonly ValidationIssue[] };

export const EXPECTED_DRAFT_BATCH_SIZE = 20;

const MIN_MODULE = 1;
const MAX_MODULE = 60;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isDifficulty(value: unknown): value is Difficulty {
  return value === 1 || value === 2 || value === 3;
}

function isSourceVerificationStatus(
  value: unknown
): value is SourceVerificationStatus {
  return value === 'verified' || value === 'unverified';
}

function validateStringList(
  value: unknown,
  minLength: number,
  path: string,
  errors: ValidationIssue[]
): readonly string[] | null {
  if (!Array.isArray(value) || value.length < minLength) {
    errors.push({
      path,
      message: `Expected an array of at least ${minLength} non-empty string(s).`,
    });
    return null;
  }

  const normalized: string[] = [];
  for (let i = 0; i < value.length; i += 1) {
    const item = value[i];
    if (!isNonEmptyString(item)) {
      errors.push({
        path: `${path}[${i}]`,
        message: 'Expected a non-empty string.',
      });
    } else {
      normalized.push(item);
    }
  }

  return normalized.length === value.length ? normalized : null;
}

function validateQuestionItem(
  item: unknown,
  basePath: string,
  seenIds: Set<string>,
  errors: ValidationIssue[]
): Question | null {
  if (!isPlainRecord(item)) {
    errors.push({ path: basePath, message: 'Question entry must be an object.' });
    return null;
  }

  const {
    id,
    type,
    topic,
    subtopic,
    module: moduleNumber,
    difficulty,
    prompt,
    hint,
    explanation,
    sourceUrl,
  } = item;

  let idUnique = false;
  if (!isNonEmptyString(id)) {
    errors.push({ path: `${basePath}.id`, message: 'id must be a non-empty string.' });
  } else if (seenIds.has(id)) {
    errors.push({
      path: `${basePath}.id`,
      message: `Duplicate question id "${id}".`,
    });
  } else {
    seenIds.add(id);
    idUnique = true;
  }

  if (!isNonEmptyString(topic)) {
    errors.push({ path: `${basePath}.topic`, message: 'topic must be a non-empty string.' });
  }

  if (subtopic !== undefined && !isNonEmptyString(subtopic)) {
    errors.push({
      path: `${basePath}.subtopic`,
      message: 'subtopic must be a non-empty string when provided.',
    });
  }

  if (
    moduleNumber !== undefined &&
    (typeof moduleNumber !== 'number' ||
      !Number.isInteger(moduleNumber) ||
      moduleNumber < MIN_MODULE ||
      moduleNumber > MAX_MODULE)
  ) {
    errors.push({
      path: `${basePath}.module`,
      message: `module must be an integer between ${MIN_MODULE} and ${MAX_MODULE} when provided.`,
    });
  }

  if (!isDifficulty(difficulty)) {
    errors.push({
      path: `${basePath}.difficulty`,
      message: 'difficulty must be 1, 2, or 3.',
    });
  }

  if (!isNonEmptyString(prompt)) {
    errors.push({ path: `${basePath}.prompt`, message: 'prompt must be a non-empty string.' });
  }

  if (!isNonEmptyString(hint)) {
    errors.push({ path: `${basePath}.hint`, message: 'hint must be a non-empty string.' });
  }

  if (!isNonEmptyString(explanation)) {
    errors.push({
      path: `${basePath}.explanation`,
      message: 'explanation must be a non-empty string.',
    });
  }

  if (
    sourceUrl !== undefined &&
    (!isNonEmptyString(sourceUrl) ||
      (!sourceUrl.startsWith('http://') && !sourceUrl.startsWith('https://')))
  ) {
    errors.push({
      path: `${basePath}.sourceUrl`,
      message: 'sourceUrl must be an http(s) URL when provided.',
    });
  }

  if (type !== 'mcq' && type !== 'open') {
    errors.push({
      path: `${basePath}.type`,
      message: 'type must be either "mcq" or "open".',
    });
    return null;
  }

  const baseFieldsValid =
    idUnique &&
    isNonEmptyString(id) &&
    isNonEmptyString(topic) &&
    (subtopic === undefined || isNonEmptyString(subtopic)) &&
    isDifficulty(difficulty) &&
    isNonEmptyString(prompt) &&
    isNonEmptyString(hint) &&
    isNonEmptyString(explanation) &&
    (moduleNumber === undefined ||
      (typeof moduleNumber === 'number' &&
        Number.isInteger(moduleNumber) &&
        moduleNumber >= MIN_MODULE &&
        moduleNumber <= MAX_MODULE)) &&
    (sourceUrl === undefined ||
      (isNonEmptyString(sourceUrl) &&
        (sourceUrl.startsWith('http://') || sourceUrl.startsWith('https://'))));

  const baseQuestion: BaseQuestion | null = baseFieldsValid
    ? {
        id,
        topic,
        ...(typeof subtopic === 'string' ? { subtopic: subtopic.trim() } : {}),
        ...(typeof moduleNumber === 'number' ? { module: moduleNumber } : {}),
        difficulty,
        prompt,
        hint,
        explanation,
        ...(typeof sourceUrl === 'string' ? { sourceUrl } : {}),
      }
    : null;

  if (type === 'mcq') {
    const options = validateStringList(item.options, 2, `${basePath}.options`, errors);
    const { answerIndex } = item;

    if (
      typeof answerIndex !== 'number' ||
      !Number.isInteger(answerIndex) ||
      answerIndex < 0 ||
      (options !== null && answerIndex >= options.length)
    ) {
      errors.push({
        path: `${basePath}.answerIndex`,
        message: 'answerIndex must be an integer within options bounds.',
      });
      return null;
    }

    if (baseQuestion !== null && options !== null) {
      const mcq: McqQuestion = {
        ...baseQuestion,
        type: 'mcq',
        options,
        answerIndex,
      };
      return mcq;
    }
    return null;
  }

  const checklist = validateStringList(item.checklist, 1, `${basePath}.checklist`, errors);
  if (baseQuestion !== null && checklist !== null) {
    const openQuestion: OpenQuestion = {
      ...baseQuestion,
      type: 'open',
      checklist,
    };
    return openQuestion;
  }
  return null;
}

export function validateSingleQuestion(
  input: unknown,
  existingIds: ReadonlySet<string> = new Set()
): SingleQuestionValidationResult {
  const errors: ValidationIssue[] = [];
  const seenIds = new Set<string>(existingIds);
  const question = validateQuestionItem(input, '$', seenIds, errors);

  if (errors.length > 0 || question === null) {
    return { ok: false, errors };
  }
  return { ok: true, value: question };
}

export function validateQuestionBank(input: unknown): ValidationResult {
  if (!isPlainRecord(input)) {
    return {
      ok: false,
      errors: [{ path: '$', message: 'Question bank root must be a JSON object.' }],
    };
  }

  const errors: ValidationIssue[] = [];

  const { version, questions } = input;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    errors.push({
      path: '$.version',
      message: 'version must be a positive integer.',
    });
  }

  if (!Array.isArray(questions)) {
    errors.push({
      path: '$.questions',
      message: 'questions must be an array.',
    });
    return { ok: false, errors };
  }

  const seenIds = new Set<string>();
  const validatedQuestions: Question[] = [];

  for (let index = 0; index < questions.length; index += 1) {
    const validated = validateQuestionItem(
      questions[index],
      `$.questions[${index}]`,
      seenIds,
      errors
    );
    if (validated !== null) {
      validatedQuestions.push(validated);
    }
  }

  if (errors.length > 0 || typeof version !== 'number') {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      version,
      questions: validatedQuestions,
    },
  };
}

export interface ValidateDraftBatchOptions {
  readonly existingQuestions?: readonly PromptEntry[];
  readonly expectedCount?: number;
}

export function validateDraftBatch(
  input: unknown,
  options: ValidateDraftBatchOptions = {}
): DraftBatchValidationResult {
  if (!isPlainRecord(input)) {
    return {
      ok: false,
      errors: [{ path: '$', message: 'Draft batch root must be a JSON object.' }],
    };
  }

  const {
    existingQuestions = [],
    expectedCount = EXPECTED_DRAFT_BATCH_SIZE,
  } = options;
  const errors: ValidationIssue[] = [];

  const { batchId, topic, status, questions } = input;
  if (!isNonEmptyString(batchId)) {
    errors.push({
      path: '$.batchId',
      message: 'batchId must be a non-empty string.',
    });
  }

  const canonicalTopic: CanonicalTopicId | null =
    typeof topic === 'string' && isCanonicalTopic(topic) ? topic : null;
  if (canonicalTopic === null) {
    errors.push({
      path: '$.topic',
      message: 'topic must be one of the 18 canonical curriculum topic slugs.',
    });
  }

  if (status !== 'draft' && status !== 'approved') {
    errors.push({
      path: '$.status',
      message: 'status must be either "draft" or "approved".',
    });
  }

  if (!Array.isArray(questions)) {
    errors.push({
      path: '$.questions',
      message: 'questions must be an array.',
    });
    return { ok: false, errors };
  }

  if (questions.length !== expectedCount) {
    errors.push({
      path: '$.questions',
      message: `Expected exactly ${expectedCount} questions in batch, got ${questions.length}.`,
    });
  }

  const seenIds = new Set<string>(existingQuestions.map((q) => q.id));
  const validatedDraftQuestions: DraftBatchQuestion[] = [];

  for (let index = 0; index < questions.length; index += 1) {
    const rawItem = questions[index];
    const basePath = `$.questions[${index}]`;
    const baseValidated = validateQuestionItem(rawItem, basePath, seenIds, errors);

    if (!isPlainRecord(rawItem)) {
      continue;
    }

    const rawUrl = rawItem.sourceUrl;
    const validHttpsUrl =
      isNonEmptyString(rawUrl) && rawUrl.trim().startsWith('https://')
        ? rawUrl.trim()
        : null;
    if (validHttpsUrl === null) {
      errors.push({
        path: `${basePath}.sourceUrl`,
        message: 'Draft batch questions require an https:// sourceUrl.',
      });
    }

    const rawSourceStatus = rawItem.sourceStatus;
    if (!isSourceVerificationStatus(rawSourceStatus)) {
      errors.push({
        path: `${basePath}.sourceStatus`,
        message: 'sourceStatus must be either "verified" or "unverified".',
      });
    }

    const rawSourceNote = rawItem.sourceNote;
    if (rawSourceNote !== undefined && !isNonEmptyString(rawSourceNote)) {
      errors.push({
        path: `${basePath}.sourceNote`,
        message: 'sourceNote must be a non-empty string when provided.',
      });
    }

    if (
      canonicalTopic !== null &&
      typeof rawItem.topic === 'string' &&
      rawItem.topic !== canonicalTopic
    ) {
      errors.push({
        path: `${basePath}.topic`,
        message: `Question topic "${rawItem.topic}" must match batch topic "${canonicalTopic}".`,
      });
    }

    if (
      baseValidated !== null &&
      canonicalTopic !== null &&
      baseValidated.topic === canonicalTopic &&
      validHttpsUrl !== null &&
      isSourceVerificationStatus(rawSourceStatus) &&
      (rawSourceNote === undefined || isNonEmptyString(rawSourceNote))
    ) {
      const draftQuestion: DraftBatchQuestion = {
        ...baseValidated,
        topic: canonicalTopic,
        sourceUrl: validHttpsUrl,
        sourceStatus: rawSourceStatus,
        ...(typeof rawSourceNote === 'string'
          ? { sourceNote: rawSourceNote.trim() }
          : {}),
      };
      validatedDraftQuestions.push(draftQuestion);
    }
  }

  const duplicateMatches = findDuplicatePrompts(
    validatedDraftQuestions.map((q) => ({ id: q.id, prompt: q.prompt })),
    existingQuestions
  );

  for (const dup of duplicateMatches) {
    errors.push({
      path: `$.questions[id=${dup.candidateId}].prompt`,
      message: `Prompt duplicates or closely overlaps existing question "${dup.matchedId}" (similarity ${dup.similarity.toFixed(2)}).`,
    });
  }

  if (
    errors.length > 0 ||
    !isNonEmptyString(batchId) ||
    canonicalTopic === null ||
    (status !== 'draft' && status !== 'approved')
  ) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      batchId: batchId.trim(),
      topic: canonicalTopic,
      status,
      questions: validatedDraftQuestions,
    },
  };
}

export function canPromoteDraftBatch(batch: DraftQuestionBatch): {
  readonly promotable: boolean;
  readonly reason: string | null;
} {
  if (batch.status !== 'approved') {
    return {
      promotable: false,
      reason: `Batch "${batch.batchId}" has status "${batch.status}" — set status to "approved" after user review before promoting.`,
    };
  }

  const unverifiedIds = batch.questions
    .filter((q) => q.sourceStatus === 'unverified')
    .map((q) => q.id);

  if (unverifiedIds.length > 0) {
    return {
      promotable: false,
      reason: `Batch "${batch.batchId}" contains ${unverifiedIds.length} unverified sourceUrl item(s): ${unverifiedIds.join(', ')}.`,
    };
  }

  return { promotable: true, reason: null };
}

export function stripDraftMetadataForPromotion(
  draftQuestion: DraftBatchQuestion
): Question {
  if (draftQuestion.type === 'mcq') {
    const {
      id,
      topic,
      subtopic,
      module: moduleNumber,
      difficulty,
      prompt,
      options,
      answerIndex,
      hint,
      explanation,
      sourceUrl,
    } = draftQuestion;
    return {
      id,
      type: 'mcq',
      topic,
      ...(subtopic !== undefined ? { subtopic } : {}),
      ...(moduleNumber !== undefined ? { module: moduleNumber } : {}),
      difficulty,
      prompt,
      options,
      answerIndex,
      hint,
      explanation,
      sourceUrl,
    };
  }

  const {
    id,
    topic,
    subtopic,
    module: moduleNumber,
    difficulty,
    prompt,
    checklist,
    hint,
    explanation,
    sourceUrl,
  } = draftQuestion;
  return {
    id,
    type: 'open',
    topic,
    ...(subtopic !== undefined ? { subtopic } : {}),
    ...(moduleNumber !== undefined ? { module: moduleNumber } : {}),
    difficulty,
    prompt,
    checklist,
    hint,
    explanation,
    sourceUrl,
  };
}
