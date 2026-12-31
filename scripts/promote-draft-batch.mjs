import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const targetArg = process.argv[2];
const allowUnverified = process.argv.includes('--allow-unverified');

if (!targetArg) {
  console.error(
    'Usage: npm run promote:batch -- content/drafts/<batch-file>.json [--allow-unverified]'
  );
  process.exit(1);
}

const rootDir = process.cwd();
const batchPath = path.resolve(rootDir, targetArg);
const bankPath = path.join(rootDir, 'assets', 'data', 'questions.json');

const batch = JSON.parse(fs.readFileSync(batchPath, 'utf8'));
if (batch.status !== 'approved') {
  console.error(
    `Refusing to promote "${batch.batchId}": batch.status is "${batch.status}" (must be set to "approved" after user review).`
  );
  process.exit(1);
}

const unverified = (batch.questions ?? []).filter(
  (q) => q.sourceStatus === 'unverified'
);
if (unverified.length > 0 && !allowUnverified) {
  console.error(
    `Refusing to promote "${batch.batchId}": ${unverified.length} item(s) have sourceStatus="unverified": ${unverified
      .map((q) => q.id)
      .join(', ')}`
  );
  process.exit(1);
}

const bank = JSON.parse(fs.readFileSync(bankPath, 'utf8'));
const existingIds = new Set(bank.questions.map((q) => q.id));

const cleaned = batch.questions.map((q) => {
  if (existingIds.has(q.id)) {
    throw new Error(`Cannot promote duplicate question id "${q.id}".`);
  }
  const copy = { ...q };
  delete copy.sourceStatus;
  delete copy.sourceNote;
  return copy;
});

const nextBank = {
  version: bank.version,
  questions: [...bank.questions, ...cleaned],
};

fs.writeFileSync(bankPath, JSON.stringify(nextBank, null, 1) + '\n', 'utf8');
console.log(
  `Promoted ${cleaned.length} questions from "${batch.batchId}" into assets/data/questions.json (total=${nextBank.questions.length}).`
);
