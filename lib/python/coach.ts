import type { PythonEvalError, PythonEvalResult, PythonQuestion } from './types';

export type PythonCoachConfidence = 'confirmed' | 'likely' | 'suggestion';

export interface PythonCoachNote {
  id: string;
  title: string;
  confidence: PythonCoachConfidence;
  detail: string;
  actionHint: string;
  line?: number;
}

const RUNTIME_PATTERNS: Array<{
  match: RegExp;
  title: string;
  detail: string;
  actionHint: string;
}> = [
  {
    match: /IndentationError/i,
    title: 'Indentation mismatch',
    detail: 'Python uses indentation to define blocks. A line is indented inconsistently or a colon-terminated block is missing an indented body.',
    actionHint: 'Use exactly 4 spaces per indentation level and avoid mixing tabs with spaces.',
  },
  {
    match: /SyntaxError/i,
    title: 'Syntax error',
    detail: 'Python could not parse your code before executing it. Common causes include a missing colon (:), unclosed parenthesis/quote, or invalid assignment (= instead of ==).',
    actionHint: 'Check the indicated line and the line directly above it for unclosed brackets or missing colons.',
  },
  {
    match: /NameError:\s*name '([^']+)' is not defined/i,
    title: 'Undefined variable or function',
    detail: 'A name was referenced before it was assigned or imported in the current scope.',
    actionHint: 'Check spelling, capitalization, and make sure helper imports or variables are defined before use.',
  },
  {
    match: /TypeError/i,
    title: 'Type mismatch',
    detail: 'An operation or function received a value of an unexpected type (for example adding int + str, indexing None, or passing the wrong argument count).',
    actionHint: 'Confirm the parameter types and return value types against the problem contract.',
  },
  {
    match: /ValueError/i,
    title: 'Invalid value',
    detail: 'An operation received the right type but an invalid value (such as int("abc"), unpacking the wrong number of items, or removing a missing element).',
    actionHint: 'Validate input format and edge cases before converting or unpacking.',
  },
  {
    match: /IndexError/i,
    title: 'Index out of range',
    detail: 'A list, tuple, or string was indexed past its valid bounds (0 to len - 1).',
    actionHint: 'Guard empty inputs and check loop bounds (e.g. range(len(xs)) or i + 1 < len(xs)).',
  },
  {
    match: /KeyError/i,
    title: 'Missing dictionary key',
    detail: 'You looked up a key directly with d[key] when the key was not present.',
    actionHint: 'Use d.get(key, default) or check `if key in d:` before indexing.',
  },
  {
    match: /AttributeError/i,
    title: 'Attribute or method not found',
    detail: 'The object does not have that method or attribute (often because a variable is None or a different type than expected).',
    actionHint: 'Verify the object type — e.g. lists have .append(), strings are immutable and do not.',
  },
  {
    match: /ZeroDivisionError/i,
    title: 'Division by zero',
    detail: 'A division or modulo operation had a denominator of 0.',
    actionHint: 'Add a guard for empty collections or zero denominators before dividing.',
  },
  {
    match: /RecursionError/i,
    title: 'Maximum recursion depth exceeded',
    detail: 'A recursive function kept calling itself without reaching a terminating base case.',
    actionHint: 'Ensure every recursive call moves closer to the base case and check small inputs like 0 or 1.',
  },
  {
    match: /timed out|Time limit|timeout/i,
    title: 'Execution timed out',
    detail: 'The run exceeded the 5-second safety limit. This usually indicates an infinite loop or exponential time complexity.',
    actionHint: 'Verify while-loop pointers advance every iteration and consider a hash map or sliding window for large inputs.',
  },
];

function extractLineNumber(errorText: string): number | undefined {
  const m = errorText.match(/line\s+(\d+)/i);
  if (!m) return undefined;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function getValueType(val: unknown): string {
  if (val === null) return 'None';
  if (typeof val === 'boolean') return 'bool';
  if (typeof val === 'number') return Number.isInteger(val) ? 'int' : 'float';
  if (typeof val === 'string') return 'str';
  if (Array.isArray(val)) return 'list';
  if (typeof val === 'object') return 'dict';
  return typeof val;
}

/**
 * Generates cautious, local-only diagnostic guidance from actual Python execution
 * output. Never reveals the full solution automatically.
 */
export function diagnosePythonAttempt(
  question: PythonQuestion,
  code: string,
  outcome: PythonEvalResult | PythonEvalError | null
): PythonCoachNote[] {
  if (!outcome) return [];
  if (outcome.ok && outcome.passedAll) return [];

  const notes: PythonCoachNote[] = [];

  // 1. Confirmed runtime / syntax error
  const rawError = !outcome.ok ? outcome.error : outcome.firstExampleFailure?.error;
  if (rawError) {
    const line = extractLineNumber(rawError);
    if (outcome.ok === false && outcome.timedOut) {
      notes.push({
        id: 'timeout',
        title: 'Execution timed out',
        confidence: 'confirmed',
        detail: 'Your code ran past the 5-second sandbox limit and the worker was safely stopped.',
        actionHint: 'Check loop termination conditions and consider avoiding nested scans over large inputs.',
        line,
      });
      return notes;
    }

    const matched = RUNTIME_PATTERNS.find((p) => p.match.test(rawError));
    if (matched) {
      notes.push({
        id: matched.title.toLowerCase().replace(/\s+/g, '-'),
        title: matched.title,
        confidence: 'confirmed',
        detail: matched.detail,
        actionHint: matched.actionHint,
        line,
      });
    } else {
      notes.push({
        id: 'runtime-error',
        title: 'Runtime error raised',
        confidence: 'confirmed',
        detail: 'Execution stopped because Python raised an exception.',
        actionHint: 'Read the last line of the error message above and trace the failing example step by step.',
        line,
      });
    }
    return notes;
  }

  // 2. Output / logic mismatch diagnostics (only when eval returned ok=true & failed)
  if (!outcome.ok) return notes;
  const f = outcome.firstExampleFailure;

  if (f) {
    const expType = getValueType(f.expected);
    const actType = getValueType(f.actual);

    if (f.inputMutated) {
      notes.push({
        id: 'input-mutated',
        title: 'Input argument mutated in place',
        confidence: 'confirmed',
        detail: 'Your function modified the caller’s list or dictionary directly.',
        actionHint: 'Work on a copy (e.g. `arr = list(arr)` or `dict(d)`) before sorting, popping, or updating.',
      });
    }

    if (f.actual === null && f.expected !== null) {
      const hasReturn = /\breturn\b/.test(code);
      notes.push({
        id: 'returned-none',
        title: hasReturn ? 'Function returned None' : 'Missing return statement',
        confidence: hasReturn ? 'likely' : 'confirmed',
        detail: hasReturn
          ? 'At least one execution path finished without hitting a `return` value.'
          : 'This exercise expects your function to `return` the answer rather than only printing it.',
        actionHint: hasReturn
          ? 'Verify every `if`/`else` branch and loop exit returns the expected result.'
          : 'Replace `print(...)` with `return ...` (or add a final `return`).',
      });
    } else if (expType !== actType) {
      notes.push({
        id: 'wrong-type',
        title: `Output type mismatch (got ${actType}, expected ${expType})`,
        confidence: 'confirmed',
        detail: `The failing test expected a \`${expType}\` value, but your function returned a \`${actType}\`.`,
        actionHint: 'Check the function return contract in the problem statement (for example list vs tuple vs string).',
      });
    }

    if (Array.isArray(f.expected) && Array.isArray(f.actual)) {
      const exp = f.expected;
      const act = f.actual;
      if (exp.length !== act.length) {
        const diff = act.length - exp.length;
        notes.push({
          id: 'length-diff',
          title: Math.abs(diff) === 1 ? 'Possible off-by-one length' : 'Output length mismatch',
          confidence: 'likely',
          detail: `Expected ${exp.length} element(s), received ${act.length}.`,
          actionHint:
            Math.abs(diff) === 1
              ? 'Check inclusive vs exclusive bounds (`range`, `<` vs `<=`, or slice end index).'
              : 'Ensure you are not returning early inside a loop or forgetting to collect all matching items.',
        });
      } else {
        const expSorted = [...exp].map((x) => JSON.stringify(x)).sort();
        const actSorted = [...act].map((x) => JSON.stringify(x)).sort();
        if (JSON.stringify(expSorted) === JSON.stringify(actSorted)) {
          notes.push({
            id: 'ordering-diff',
            title: 'Same elements, different order',
            confidence: 'likely',
            detail: 'Your result contains the exact right items, just not in the expected sequence.',
            actionHint: 'Review whether the problem requires preserving input order, sorting ascending/descending, or tie-breaking.',
          });
        }
        const expUniq = new Set(expSorted).size;
        const actUniq = new Set(actSorted).size;
        if (expUniq === actUniq && exp.length !== expUniq && act.length === actUniq) {
          notes.push({
            id: 'duplicates-diff',
            title: 'Duplicate handling check',
            confidence: 'suggestion',
            detail: 'Duplicates may have been collapsed or filtered unexpectedly.',
            actionHint: 'Check if using a `set` removed duplicates that the task expects you to keep.',
          });
        }
      }
    }

    if (typeof f.expected === 'string' && typeof f.actual === 'string') {
      if (f.expected.toLowerCase() === f.actual.toLowerCase() && f.expected !== f.actual) {
        notes.push({
          id: 'case-sensitivity',
          title: 'Letter case mismatch',
          confidence: 'confirmed',
          detail: 'Your characters match, but uppercase/lowercase differs from the expected output.',
          actionHint: 'Check whether the problem asks to preserve original casing or normalize with `.lower()` / `.upper()`.',
        });
      } else if (f.expected.trim() === f.actual.trim() && f.expected !== f.actual) {
        notes.push({
          id: 'whitespace-diff',
          title: 'Extra or missing whitespace',
          confidence: 'confirmed',
          detail: 'Your text matches once leading/trailing whitespace is ignored.',
          actionHint: 'Inspect spaces or newlines added during joining or slicing.',
        });
      }
    }

    if (
      typeof f.expected === 'number' &&
      typeof f.actual === 'number' &&
      Math.abs(f.expected - f.actual) === 1
    ) {
      notes.push({
        id: 'numeric-off-by-one',
        title: 'Off by 1',
        confidence: 'likely',
        detail: `Expected ${f.expected} but received ${f.actual}.`,
        actionHint: 'Check initial counter values (0 vs 1) and whether the upper bound is inclusive.',
      });
    }

    // Check if failed example looks like an empty input edge case
    const hasEmptyArg = f.args.some(
      (a) => a === '' || (Array.isArray(a) && a.length === 0) || (a && typeof a === 'object' && Object.keys(a as object).length === 0)
    );
    if (hasEmptyArg) {
      notes.push({
        id: 'empty-input',
        title: 'Empty input edge case',
        confidence: 'suggestion',
        detail: 'The failing example includes an empty string, list, or dictionary.',
        actionHint: 'Handle empty input explicitly at the top of your function before indexing or iterating.',
      });
    }
  } else if (outcome.hiddenFailureSummary) {
    notes.push({
      id: 'hidden-edge-cases',
      title: 'Hidden edge cases failed',
      confidence: 'suggestion',
      detail: 'All visible examples passed, so the core idea is working! A hidden boundary case failed.',
      actionHint: 'Double-check empty inputs, single-element inputs, negative numbers, duplicates, ties, and input mutation.',
    });
  }

  return notes.slice(0, 3);
}
