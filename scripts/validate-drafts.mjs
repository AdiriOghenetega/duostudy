import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const CANONICAL_TOPICS = new Set([
  'fundamentals',
  'networking-and-dns',
  'load-balancing',
  'caching',
  'cdn',
  'databases',
  'replication',
  'partitioning',
  'consistency-and-consensus',
  'messaging',
  'api-design',
  'reliability',
  'observability',
  'security',
  'search',
  'storage',
  'mobile-system-design',
  'case-studies',
]);

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'can', 'do', 'does',
  'for', 'from', 'how', 'in', 'into', 'is', 'it', 'its', 'of', 'on',
  'or', 'pattern', 'should', 'that', 'the', 'to', 'what', 'when',
  'which', 'why', 'with', 'would', 'you',
]);

function normalizePrompt(prompt) {
  return String(prompt)
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 0 && !STOP_WORDS.has(token))
    .join(' ');
}

function similarity(a, b) {
  const normA = normalizePrompt(a);
  const normB = normalizePrompt(b);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;
  const setA = new Set(normA.split(' '));
  const setB = new Set(normB.split(' '));
  let inter = 0;
  for (const token of setA) {
    if (setB.has(token)) inter += 1;
  }
  return inter / (setA.size + setB.size - inter);
}

const rootDir = process.cwd();
const bankPath = path.join(rootDir, 'assets', 'data', 'questions.json');
const draftsDir = path.join(rootDir, 'content', 'drafts');
const allowPartial = process.argv.includes('--allow-partial');

const bank = JSON.parse(fs.readFileSync(bankPath, 'utf8'));
const seenIds = new Set(bank.questions.map((q) => q.id));
const promptCorpus = bank.questions.map((q) => ({ id: q.id, prompt: q.prompt }));

if (!fs.existsSync(draftsDir)) {
  console.log('No content/drafts directory found.');
  process.exit(0);
}

const draftFiles = fs
  .readdirSync(draftsDir)
  .filter((name) => name.endsWith('.json'))
  .sort();

let totalErrors = 0;

for (const fileName of draftFiles) {
  const fullPath = path.join(draftsDir, fileName);
  const batch = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  const fileErrors = [];

  if (!CANONICAL_TOPICS.has(batch.topic)) {
    fileErrors.push(`Invalid canonical topic "${batch.topic}".`);
  }
  if (batch.status !== 'draft' && batch.status !== 'approved') {
    fileErrors.push(`Invalid batch status "${batch.status}".`);
  }
  if (!Array.isArray(batch.questions)) {
    fileErrors.push('questions must be an array.');
  } else {
    if (!allowPartial && batch.questions.length !== 20) {
      fileErrors.push(`Expected 20 questions, found ${batch.questions.length}.`);
    }

    let unverifiedCount = 0;
    batch.questions.forEach((q, idx) => {
      const prefix = `questions[${idx}] (${q.id ?? 'no-id'})`;
      if (!q.id || typeof q.id !== 'string') {
        fileErrors.push(`${prefix}: missing id.`);
      } else if (seenIds.has(q.id)) {
        fileErrors.push(`${prefix}: duplicate id "${q.id}".`);
      } else {
        seenIds.add(q.id);
      }

      if (q.topic !== batch.topic) {
        fileErrors.push(`${prefix}: topic "${q.topic}" !== batch topic "${batch.topic}".`);
      }
      if (![1, 2, 3].includes(q.difficulty)) {
        fileErrors.push(`${prefix}: difficulty must be 1, 2, or 3.`);
      }
      for (const field of ['prompt', 'hint', 'explanation']) {
        if (typeof q[field] !== 'string' || q[field].trim().length === 0) {
          fileErrors.push(`${prefix}: ${field} must be non-empty.`);
        }
      }
      if (typeof q.sourceUrl !== 'string' || !q.sourceUrl.startsWith('https://')) {
        fileErrors.push(`${prefix}: sourceUrl must start with https://.`);
      }
      if (q.sourceStatus !== 'verified' && q.sourceStatus !== 'unverified') {
        fileErrors.push(`${prefix}: sourceStatus must be "verified" or "unverified".`);
      }
      if (q.sourceStatus === 'unverified') {
        unverifiedCount += 1;
      }

      if (q.type === 'mcq') {
        if (!Array.isArray(q.options) || q.options.length < 2) {
          fileErrors.push(`${prefix}: mcq needs >= 2 options.`);
        } else if (
          !Number.isInteger(q.answerIndex) ||
          q.answerIndex < 0 ||
          q.answerIndex >= q.options.length
        ) {
          fileErrors.push(`${prefix}: answerIndex out of range.`);
        }
      } else if (q.type === 'open') {
        if (!Array.isArray(q.checklist) || q.checklist.length < 1) {
          fileErrors.push(`${prefix}: open question needs >= 1 checklist item.`);
        }
      } else {
        fileErrors.push(`${prefix}: unknown type "${q.type}".`);
      }

      for (const prior of promptCorpus) {
        const sim = similarity(q.prompt ?? '', prior.prompt);
        if (sim >= 0.72) {
          fileErrors.push(
            `${prefix}: prompt overlaps "${prior.id}" (similarity ${sim.toFixed(2)}).`
          );
          break;
        }
      }
      promptCorpus.push({ id: q.id, prompt: q.prompt ?? '' });
    });

    if (fileErrors.length === 0) {
      console.log(
        `OK ${fileName}: ${batch.questions.length} questions, status=${batch.status}, verified=${batch.questions.length - unverifiedCount}/${batch.questions.length}`
      );
    }
  }

  if (fileErrors.length > 0) {
    totalErrors += fileErrors.length;
    console.error(`FAIL ${fileName}:`);
    for (const err of fileErrors) {
      console.error(`  - ${err}`);
    }
  }
}

if (totalErrors > 0) {
  process.exit(1);
}
