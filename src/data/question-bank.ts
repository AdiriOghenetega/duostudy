import rawQuestionBank from '../../assets/data/questions.json';

import {
  validateQuestionBank,
  type ValidationIssue,
  type ValidationResult,
} from '@/domain';

export function loadBundledQuestionBank(): ValidationResult {
  return validateQuestionBank(rawQuestionBank);
}

export function formatValidationErrors(errors: readonly ValidationIssue[]): string {
  return errors
    .slice(0, 5)
    .map((issue) => `${issue.path}: ${issue.message}`)
    .join('\n');
}
