/**
 * Beginner-friendly Error Coach for Learn Python & Learn SQL.
 * Always shows original error, simple plain-English explanation, line reference
 * when available, concept link, and suggested next step — never reveals full solutions.
 */

export interface BeginnerCoachFeedback {
  title: string;
  originalError: string;
  explanation: string;
  line: number | null;
  conceptRef: string;
  nextStep: string;
}

export function diagnoseBeginnerPythonError(
  errorMsg: string,
  opts?: { errorType?: string; line?: number | null; topic?: string }
): BeginnerCoachFeedback {
  const msg = String(errorMsg || '').trim();
  const lineMatch = msg.match(/line\s+(\d+)/i);
  const line = opts?.line ?? (lineMatch ? Number(lineMatch[1]) : null);

  if (/EOFError/i.test(msg) || opts?.errorType === 'EOFError') {
    return {
      title: 'Missing input line',
      originalError: msg,
      explanation:
        'Your program called input(), but there were no more lines waiting in the Input box. Every input() call consumes one line of text.',
      line,
      conceptRef: 'User input (input())',
      nextStep:
        'Check how many times your code calls input() and make sure each required line is present in the Input tab.',
    };
  }

  const nameMatch = msg.match(/NameError:\s*name\s+'([^']+)'\s+is not defined/i);
  if (nameMatch) {
    const varName = nameMatch[1];
    return {
      title: `Variable "${varName}" is not defined`,
      originalError: msg,
      explanation: `Python has not received a value for ${varName} yet. Create the variable before using it, or check spelling and capitalization.`,
      line,
      conceptRef: 'Variables and assignment',
      nextStep: `Check whether "${varName}" is misspelled or assigned on a line below where it is used.`,
    };
  }

  if (/TypeError/i.test(msg) && (/str/i.test(msg) || /concatenate|unsupported operand/i.test(msg))) {
    return {
      title: 'Mixing text and numbers',
      originalError: msg,
      explanation:
        'input() gives you text (a string). Convert the value into a number using int() or float() before performing arithmetic, or use str() when joining text.',
      line,
      conceptRef: 'Type conversion (int, float, str)',
      nextStep: 'Convert input text with int(input()) for whole numbers or float(input()) for decimals.',
    };
  }

  if (/ValueError/i.test(msg) && /invalid literal for int|could not convert string to float/i.test(msg)) {
    return {
      title: 'Cannot convert this text to a number',
      originalError: msg,
      explanation:
        'int() or float() received text that is not a valid number (for example, a word, extra words on the same line, or an empty line).',
      line,
      conceptRef: 'Type conversion',
      nextStep: 'Inspect the Input tab to confirm the line contains only the expected numeric value.',
    };
  }

  if (/IndentationError/i.test(msg) || /unexpected indent|expected an indented block/i.test(msg)) {
    return {
      title: 'Indentation needs fixing',
      originalError: msg,
      explanation:
        'Python uses spaces at the start of a line to group code inside if, for, while, and def blocks. Use 4 spaces consistently for each level.',
      line,
      conceptRef: 'Blocks and indentation',
      nextStep: 'Check the highlighted line and the line right above it (look for a missing colon or misaligned spaces).',
    };
  }

  if (/SyntaxError/i.test(msg)) {
    let detail = 'Python could not read the structure of your line. Common causes are a missing closing parenthesis, quote, or colon (:).';
    if (/unterminated string/i.test(msg)) {
      detail = 'A quotation mark (" or \') was opened but never closed on the same line.';
    } else if (/expected ':'/i.test(msg)) {
      detail = 'if, elif, else, for, while, and def statements must end with a colon (:).';
    } else if (/never closed/i.test(msg)) {
      detail = 'A parenthesis (, bracket [, or brace { was opened without a matching closing symbol.';
    }
    return {
      title: 'Syntax mistake',
      originalError: msg,
      explanation: detail,
      line,
      conceptRef: opts?.topic ?? 'Basic syntax',
      nextStep: 'Read the line right at or just before the reported line number for missing symbols.',
    };
  }

  if (/ZeroDivisionError/i.test(msg)) {
    return {
      title: 'Cannot divide by zero',
      originalError: msg,
      explanation: 'Python tried to divide a number by 0, which is mathematically undefined.',
      line,
      conceptRef: 'Arithmetic operators and conditions',
      nextStep: 'Add an if check for divisor == 0 before dividing.',
    };
  }

  if (/IndexError/i.test(msg)) {
    return {
      title: 'Position is out of range',
      originalError: msg,
      explanation:
        'You tried to access an item position that does not exist. Remember Python counting starts at index 0, so the last item of length N is at index N - 1.',
      line,
      conceptRef: 'Strings and lists indexing',
      nextStep: 'Check your index value and loop bounds against len().',
    };
  }

  if (/KeyError/i.test(msg)) {
    return {
      title: 'Dictionary key not found',
      originalError: msg,
      explanation: 'You looked up a key that does not exist in the dictionary.',
      line,
      conceptRef: 'Dictionaries',
      nextStep: 'Check spelling/case or use dict.get(key, default) when a key might be missing.',
    };
  }

  if (/FileNotFoundError/i.test(msg)) {
    return {
      title: 'File name not found',
      originalError: msg,
      explanation: 'Python tried to open a file that does not exist in the lesson folder.',
      line,
      conceptRef: 'File handling',
      nextStep: 'Verify the exact filename specified in the Task tab.',
    };
  }

  return {
    title: 'Program error',
    originalError: msg,
    explanation: 'Python stopped running your program because of an unexpected error.',
    line,
    conceptRef: opts?.topic ?? 'Python fundamentals',
    nextStep: 'Re-read the Task instructions and run Visualize to step through your variables line by line.',
  };
}

export function diagnoseBeginnerSqlError(errorMsg: string, availableTables?: string[]): BeginnerCoachFeedback {
  const msg = String(errorMsg || '').trim();

  const colMatch = msg.match(/no such column:\s*([^\s]+)/i);
  if (colMatch) {
    const col = colMatch[1];
    return {
      title: `Column "${col}" not found`,
      originalError: msg,
      explanation: `The table in your query does not contain a column called ${col}. Check the spelling against the available columns.`,
      line: null,
      conceptRef: 'SELECT and column names',
      nextStep: availableTables?.length
        ? `Check the schema for: ${availableTables.join(', ')}.`
        : 'Compare your column spelling carefully with the table schema.',
    };
  }

  const tblMatch = msg.match(/no such table:\s*([^\s]+)/i);
  if (tblMatch) {
    const tbl = tblMatch[1];
    return {
      title: `Table "${tbl}" not found`,
      originalError: msg,
      explanation: `The database does not have a table named ${tbl}. Check spelling and make sure you are querying a table shown in this lesson.`,
      line: null,
      conceptRef: 'FROM clause and table names',
      nextStep: availableTables?.length
        ? `Available table(s) for this lesson: ${availableTables.join(', ')}.`
        : 'Open the Lesson schema panel to view valid table names.',
    };
  }

  if (/ambiguous column name/i.test(msg)) {
    return {
      title: 'Column exists in more than one table',
      originalError: msg,
      explanation:
        'When joining tables, two tables can share a column name like id or department_id. Prefix the column with the table name or alias (e.g., e.department_id).',
      line: null,
      conceptRef: 'JOINs and table prefixes',
      nextStep: 'Add table_name.column_name or alias.column_name wherever the name appears.',
    };
  }

  if (/misuse of aggregate/i.test(msg)) {
    return {
      title: 'Aggregate function in the wrong clause',
      originalError: msg,
      explanation:
        'Functions like COUNT(), SUM(), and AVG() cannot go inside WHERE because WHERE filters individual rows before grouping.',
      line: null,
      conceptRef: 'WHERE vs HAVING',
      nextStep: 'Use HAVING instead of WHERE to filter grouped aggregate results.',
    };
  }

  if (/syntax error/i.test(msg)) {
    return {
      title: 'SQL syntax mistake',
      originalError: msg,
      explanation:
        'SQLite could not understand the order or punctuation of your query. Common causes are a missing comma between columns, a typo in SELECT/FROM/WHERE, or mismatched quotes.',
      line: null,
      conceptRef: 'SQL clause order',
      nextStep: 'Check clause order: SELECT → FROM → JOIN → WHERE → GROUP BY → HAVING → ORDER BY → LIMIT.',
    };
  }

  return {
    title: 'Query error',
    originalError: msg,
    explanation: 'SQLite could not run your query. Check your table name, column names, and clause spelling.',
    line: null,
    conceptRef: 'SQL fundamentals',
    nextStep: 'Compare your query structure with the worked example in the Concept tab.',
  };
}
