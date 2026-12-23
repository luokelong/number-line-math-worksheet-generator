import type {
  MathOperator,
  MathProblem,
  NumberLineRange,
  OperationMode,
} from '../types/print';

export const PROBLEM_COUNT = 10;

/**
 * Default 10-problem set for 0–10 addition, inspired by the reference worksheet's
 * progressive variety (Row 1 serves as a clear 2 + 3 = 5 worked example).
 */
export const DEFAULT_PROBLEMS: MathProblem[] = [
  { id: 1, left: 2, right: 3, op: '+' },
  { id: 2, left: 3, right: 1, op: '+' },
  { id: 3, left: 1, right: 8, op: '+' },
  { id: 4, left: 5, right: 5, op: '+' },
  { id: 5, left: 4, right: 2, op: '+' },
  { id: 6, left: 3, right: 4, op: '+' },
  { id: 7, left: 9, right: 1, op: '+' },
  { id: 8, left: 2, right: 2, op: '+' },
  { id: 9, left: 1, right: 4, op: '+' },
  { id: 10, left: 3, right: 7, op: '+' },
];

export function computeAnswer(problem: MathProblem): number {
  return problem.op === '+'
    ? problem.left + problem.right
    : problem.left - problem.right;
}

export function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function clampProblem(
  problem: MathProblem,
  maxRange: NumberLineRange
): MathProblem {
  const op: MathOperator = problem.op === '-' ? '-' : '+';
  const left = clampInt(problem.left, 0, maxRange);
  const maxRight = op === '+' ? maxRange - left : left;
  const right = clampInt(problem.right, 0, maxRight);
  return {
    id: problem.id,
    left,
    right,
    op,
  };
}

export function toggleProblemOperator(
  problem: MathProblem,
  maxRange: NumberLineRange
): MathProblem {
  const nextOp: MathOperator = problem.op === '+' ? '-' : '+';

  if (nextOp === '-') {
    // Ensure non-negative subtraction: if left < right, swap operands so the jump stays meaningful.
    let left = clampInt(problem.left, 0, maxRange);
    let right = clampInt(problem.right, 0, maxRange);
    if (left < right) {
      const tmp = left;
      left = right;
      right = tmp;
    }
    if (left === 0) {
      left = Math.min(maxRange, 5);
      right = 2;
    }
    return { id: problem.id, left, right, op: '-' };
  }

  // Switching to addition: keep left within range and clamp right so sum <= maxRange.
  const left = clampInt(problem.left, 0, maxRange);
  const maxRight = maxRange - left;
  const right = clampInt(problem.right, 0, maxRight);
  return { id: problem.id, left, right, op: '+' };
}

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function shuffleInPlace<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = items[i];
    items[i] = items[j];
    items[j] = temp;
  }
  return items;
}

function buildAdditionPool(maxRange: NumberLineRange): Array<{ left: number; right: number }> {
  const pool: Array<{ left: number; right: number }> = [];
  for (let left = 1; left <= maxRange - 1; left += 1) {
    for (let right = 1; right <= maxRange - left; right += 1) {
      pool.push({ left, right });
    }
  }
  return pool;
}

function buildSubtractionPool(maxRange: NumberLineRange): Array<{ left: number; right: number }> {
  const pool: Array<{ left: number; right: number }> = [];
  for (let left = 2; left <= maxRange; left += 1) {
    for (let right = 1; right <= left - 1; right += 1) {
      pool.push({ left, right });
    }
  }
  return pool;
}

/**
 * Generates a balanced, non-duplicate set of math problems tailored to the selected
 * operation mode and number line range. For 0–20 sheets, ensures a healthy share of
 * problems cross 10 so the extended number line is actively practiced.
 */
export function generateProblems(
  mode: OperationMode,
  maxRange: NumberLineRange,
  count = PROBLEM_COUNT
): MathProblem[] {
  const additionPool = buildAdditionPool(maxRange);
  const subtractionPool = buildSubtractionPool(maxRange);

  const ops: MathOperator[] = [];
  if (mode === 'addition') {
    for (let i = 0; i < count; i += 1) ops.push('+');
  } else if (mode === 'subtraction') {
    for (let i = 0; i < count; i += 1) ops.push('-');
  } else {
    // Balanced 5 addition + 5 subtraction shuffled for mixed practice
    const addCount = Math.ceil(count / 2);
    for (let i = 0; i < count; i += 1) {
      ops.push(i < addCount ? '+' : '-');
    }
    shuffleInPlace(ops);
  }

  const usedKeys = new Set<string>();
  const results: MathProblem[] = [];

  for (let i = 0; i < count; i += 1) {
    const op = ops[i];
    const basePool = op === '+' ? additionPool : subtractionPool;

    // For 0–20 range, encourage crossing/using numbers > 10 on most rows (keeping Row 1 approachable).
    const preferUpperRange = maxRange === 20 && i > 0 && i % 3 !== 0;
    const preferredPool = preferUpperRange
      ? basePool.filter((pair) =>
          op === '+'
            ? pair.left + pair.right > 10 && pair.right >= 2
            : pair.left > 10 && pair.right >= 2
        )
      : basePool.filter((pair) =>
          maxRange === 20 && i === 0
            ? op === '+'
              ? pair.left >= 3 && pair.left <= 9 && pair.right >= 2 && pair.left + pair.right <= 16
              : pair.left >= 8 && pair.left <= 15 && pair.right >= 2 && pair.right <= 6
            : true
        );

    const candidateList = (preferredPool.length > 0 ? preferredPool : basePool).filter(
      (pair) => !usedKeys.has(`${pair.left}${op}${pair.right}`)
    );

    const chosen =
      candidateList.length > 0
        ? pickRandom(candidateList)
        : pickRandom(basePool);

    usedKeys.add(`${chosen.left}${op}${chosen.right}`);
    results.push({
      id: i + 1,
      left: chosen.left,
      right: chosen.right,
      op,
    });
  }

  return results;
}

export function sanitizeProblems(
  raw: unknown,
  maxRange: NumberLineRange
): MathProblem[] {
  if (!Array.isArray(raw) || raw.length !== PROBLEM_COUNT) {
    return DEFAULT_PROBLEMS.map((p) => clampProblem(p, maxRange));
  }

  return raw.map((item, idx) => {
    const fallback = DEFAULT_PROBLEMS[idx] ?? { id: idx + 1, left: 2, right: 3, op: '+' };
    if (!item || typeof item !== 'object') {
      return clampProblem({ ...fallback, id: idx + 1 }, maxRange);
    }
    const rec = item as Record<string, unknown>;
    const op: MathOperator = rec.op === '-' ? '-' : '+';
    const left =
      typeof rec.left === 'number' && Number.isFinite(rec.left)
        ? rec.left
        : fallback.left;
    const right =
      typeof rec.right === 'number' && Number.isFinite(rec.right)
        ? rec.right
        : fallback.right;

    return clampProblem({ id: idx + 1, left, right, op }, maxRange);
  });
}
