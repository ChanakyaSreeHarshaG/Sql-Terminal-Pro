import type { PandasEvalError, PandasEvalResult } from './types';

export interface PandasCoachNote {
  id: string;
  title: string;
  confidence: 'confirmed' | 'likely' | 'suggestion';
  concept: string;
  detail: string;
  actionHint: string;
}

/**
 * Local-only Pandas diagnostic Coach.
 * Provides targeted guidance for common Pandas mistakes without auto-revealing full solutions.
 */
export function diagnosePandasAttempt(
  code: string,
  outcome: PandasEvalResult | PandasEvalError | null
): PandasCoachNote[] {
  if (!outcome) return [];
  if (outcome.ok && outcome.passedAll) return [];

  const notes: PandasCoachNote[] = [];

  if (!outcome.ok) {
    const err = outcome.error;

    if (/truth value of a Series is ambiguous/i.test(err) || /\band\b|\bor\b/.test(code) && /\[.*\]/.test(code) && /ValueError/i.test(err)) {
      notes.push({
        id: 'ambiguous-bool',
        title: 'Ambiguous Boolean expression on a Series',
        confidence: 'confirmed',
        concept: 'Element-wise Boolean masks',
        detail: 'Pandas compares multiple values at once. Python keywords `and`, `or`, and `not` cannot combine Series masks.',
        actionHint: 'Use element-wise operators `&`, `|`, and `~`, and place each comparison inside parentheses: `(df["a"] > 1) & (df["b"] == "x")`.',
      });
    } else if (/KeyError/i.test(err)) {
      notes.push({
        id: 'key-error',
        title: 'Column or index label not found',
        confidence: 'confirmed',
        concept: 'Schema & column names',
        detail: 'The referenced column name or index label does not exist on this DataFrame.',
        actionHint: 'Check exact spelling and capitalization against the Input dataset tab.',
      });
    } else if (/MergeError/i.test(err)) {
      notes.push({
        id: 'merge-error',
        title: 'Merge key or column conflict',
        confidence: 'confirmed',
        concept: 'Relational merges',
        detail: 'Pandas could not align the merge keys or received incompatible key types/suffixes.',
        actionHint: 'Pass explicit `on=` (or `left_on=` / `right_on=`) and verify join key dtypes match.',
      });
    } else if (/SettingWithCopyWarning|ValueError/i.test(err)) {
      notes.push({
        id: 'value-error',
        title: 'Invalid value or shape alignment',
        confidence: 'confirmed',
        concept: 'DataFrame shape & alignment',
        detail: 'A column assignment, conversion, or transformation received incompatible lengths or values.',
        actionHint: 'Check whether your expression matches the DataFrame row count and consider `errors="coerce"` for numeric/date parsing.',
      });
    } else if (/TypeError/i.test(err)) {
      notes.push({
        id: 'type-error',
        title: 'Type mismatch in Pandas operation',
        confidence: 'confirmed',
        concept: 'Dtypes & method signatures',
        detail: 'An operation combined incompatible types (for example comparing strings to numbers or missing parentheses on a method).',
        actionHint: 'Inspect column dtypes in the Column Inspector and convert explicitly with `pd.to_numeric` or `pd.to_datetime`.',
      });
    } else if (/AttributeError/i.test(err)) {
      notes.push({
        id: 'attr-error',
        title: 'Attribute not available on this object',
        confidence: 'confirmed',
        concept: 'Series vs DataFrame API',
        detail: 'Some methods exist only on a Series (like `.str`, `.dt`, `.value_counts()`) or only on a DataFrame (like `.sort_values(by=...)`).',
        actionHint: 'Verify whether your variable is a DataFrame (`df[["col"]]`) or a Series (`df["col"]`).',
      });
    } else if (/IndexError/i.test(err)) {
      notes.push({
        id: 'index-error',
        title: 'Positional index out of bounds',
        confidence: 'confirmed',
        concept: 'iloc & positional indexing',
        detail: 'A positional lookup went beyond the row or column count (watch out for empty datasets!).',
        actionHint: 'Guard empty DataFrames with `if df.empty:` before positional access.',
      });
    } else {
      notes.push({
        id: 'runtime-err',
        title: 'Execution error raised',
        confidence: 'confirmed',
        concept: 'Python / Pandas runtime',
        detail: 'Pandas raised an exception while evaluating your function.',
        actionHint: 'Inspect the exact error message above and test intermediate steps with Visualize.',
      });
    }
    return notes;
  }

  // Schema / result diff guidance
  const diff = outcome.diff;
  if (outcome.primaryError && /Expected DataFrame, got Series/i.test(outcome.primaryError)) {
    notes.push({
      id: 'series-vs-df',
      title: 'Returned a Series instead of a DataFrame',
      confidence: 'confirmed',
      concept: 'Series vs DataFrame',
      detail: 'Single-bracket selection or `groupby().sum()` returns a Series.',
      actionHint: 'Call `.reset_index()` or use double brackets `df[["col"]]` to return a DataFrame.',
    });
  } else if (diff && !diff.compatible) {
    if (diff.missingCols.length || diff.extraCols.length) {
      notes.push({
        id: 'schema-mismatch',
        title: 'Output columns do not match expected schema',
        confidence: 'confirmed',
        concept: 'Output contract',
        detail: `${diff.missingCols.length ? `Missing: ${diff.missingCols.join(', ')}. ` : ''}${diff.extraCols.length ? `Extra: ${diff.extraCols.join(', ')}.` : ''}`,
        actionHint: 'Select, rename, or `.reset_index()` so your column names match the exact contract.',
      });
    }
  } else if (diff && diff.extraRows > 0) {
    notes.push({
      id: 'extra-rows',
      title: 'More rows returned than expected',
      confidence: 'likely',
      concept: 'Filtering / deduplication / join cardinality',
      detail: `Your result has ${diff.extraRows} extra row(s). Common causes: missing filter condition, retained duplicates, or duplicate-key merge multiplication.`,
      actionHint: 'Verify your Boolean mask, `drop_duplicates()`, or join keys (`how=`, `on=`).',
    });
  } else if (diff && diff.missingRows > 0) {
    notes.push({
      id: 'missing-rows',
      title: 'Fewer rows returned than expected',
      confidence: 'likely',
      concept: 'Filtering / missing values / join type',
      detail: `Your result is missing ${diff.missingRows} row(s). An inner join or strict filter may have dropped unmatched or NaN rows.`,
      actionHint: 'Consider `how="left"`, `dropna=False`, or checking boundary comparisons (`>=` vs `>`).',
    });
  } else if (outcome.primaryMatched && outcome.altError) {
    notes.push({
      id: 'alt-failed',
      title: 'Passed primary dataset, failed alternate dataset',
      confidence: 'likely',
      concept: 'Generalization & edge cases',
      detail: 'Your code matched the visible dataset but failed when evaluated on hidden alternate data.',
      actionHint: 'Avoid hardcoding values and handle empty rows, ties, duplicates, and missing values dynamically.',
    });
  } else if (diff && diff.colOrderMismatch) {
    notes.push({
      id: 'col-order',
      title: 'Same columns, different order',
      confidence: 'confirmed',
      concept: 'Column ordering',
      detail: 'All expected columns exist, just in a different sequence.',
      actionHint: 'Reorder with `result[expected_cols]`.',
    });
  } else {
    notes.push({
      id: 'value-mismatch',
      title: 'Cell values or row order differ',
      confidence: 'suggestion',
      concept: 'Aggregation & sorting',
      detail: 'Check rounding, sort order (`ascending=`), missing-value handling (`NaN`), or grouping keys.',
      actionHint: 'Inspect the Compare tab to spot the exact mismatched records.',
    });
  }

  return notes.slice(0, 3);
}
