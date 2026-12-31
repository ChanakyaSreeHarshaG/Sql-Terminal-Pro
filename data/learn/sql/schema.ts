/**
 * Dedicated beginner relational database for SOZO Data Lab — Learn SQL.
 * Kept intentionally small and human-readable so absolute beginners can
 * visually inspect every row while learning SELECT, WHERE, GROUP BY, JOIN,
 * CASE, subqueries, CTEs, and window function introductions.
 */

export interface LearnTableMeta {
  name: string;
  description: string;
  columns: Array<{ name: string; type: string; pk?: boolean; fk?: string; note: string }>;
}

export const LEARN_SQL_TABLES: LearnTableMeta[] = [
  {
    name: 'employees',
    description: 'Core staff directory used from Lesson 01 onward.',
    columns: [
      { name: 'employee_id', type: 'INTEGER', pk: true, note: 'Unique employee ID' },
      { name: 'name', type: 'TEXT', note: 'Employee first name' },
      { name: 'department', type: 'TEXT', note: 'Department name' },
      { name: 'salary', type: 'INTEGER', note: 'Annual salary' },
      { name: 'city', type: 'TEXT', note: 'Work city' },
      { name: 'manager_id', type: 'INTEGER', note: 'Manager employee_id (NULL for top leader)' },
    ],
  },
  {
    name: 'departments',
    description: 'Department reference table with budgets and office locations (PK: department_id).',
    columns: [
      { name: 'department_id', type: 'INTEGER', pk: true, note: 'Unique department ID' },
      { name: 'department_name', type: 'TEXT', note: 'Department name (matches employees.department)' },
      { name: 'location', type: 'TEXT', note: 'Office city' },
      { name: 'budget', type: 'INTEGER', note: 'Annual budget' },
    ],
  },
  {
    name: 'orders',
    description: 'Small fictional sales orders linked to employees (FK: employee_id).',
    columns: [
      { name: 'order_id', type: 'INTEGER', pk: true, note: 'Unique order ID' },
      { name: 'employee_id', type: 'INTEGER', fk: 'employees.employee_id', note: 'Sales/handling employee' },
      { name: 'customer_name', type: 'TEXT', note: 'Customer name' },
      { name: 'category', type: 'TEXT', note: 'Product category' },
      { name: 'amount', type: 'INTEGER', note: 'Order amount' },
      { name: 'order_date', type: 'TEXT', note: 'YYYY-MM-DD' },
      { name: 'status', type: 'TEXT', note: 'Completed, Pending, or Cancelled' },
    ],
  },
];

export const LEARN_SQL_SCHEMA_SQL = `
CREATE TABLE employees (
  employee_id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  department TEXT NOT NULL,
  salary INTEGER NOT NULL,
  city TEXT,
  manager_id INTEGER
);

CREATE TABLE departments (
  department_id INTEGER PRIMARY KEY,
  department_name TEXT NOT NULL,
  location TEXT NOT NULL,
  budget INTEGER NOT NULL
);

CREATE TABLE orders (
  order_id INTEGER PRIMARY KEY,
  employee_id INTEGER NOT NULL,
  customer_name TEXT NOT NULL,
  category TEXT NOT NULL,
  amount INTEGER NOT NULL,
  order_date TEXT NOT NULL,
  status TEXT NOT NULL
);

INSERT INTO employees (employee_id, name, department, salary, city, manager_id) VALUES
  (1, 'Ravi', 'Sales', 30000, 'Hyderabad', 4),
  (2, 'Priya', 'IT', 45000, 'Bengaluru', 4),
  (3, 'Arjun', 'HR', 35000, 'Hyderabad', 4),
  (4, 'Neha', 'IT', 50000, 'Bengaluru', NULL),
  (5, 'Kiran', 'Sales', 38000, 'Pune', 1),
  (6, 'Meera', 'Finance', 52000, 'Mumbai', 4),
  (7, 'Dev', 'IT', 42000, NULL, 4),
  (8, 'Ananya', 'Marketing', 36000, 'Pune', 4);

INSERT INTO departments (department_id, department_name, location, budget) VALUES
  (10, 'Sales', 'Hyderabad', 200000),
  (20, 'IT', 'Bengaluru', 500000),
  (30, 'HR', 'Hyderabad', 150000),
  (40, 'Finance', 'Mumbai', 300000),
  (50, 'Operations', 'Chennai', 180000);

INSERT INTO orders (order_id, employee_id, customer_name, category, amount, order_date, status) VALUES
  (101, 1, 'Alpha Corp', 'Software', 12000, '2026-01-05', 'Completed'),
  (102, 5, 'Beta Ltd', 'Hardware', 8000, '2026-01-12', 'Completed'),
  (103, 1, 'Gamma Inc', 'Software', 15000, '2026-01-20', 'Pending'),
  (104, 2, 'Alpha Corp', 'Consulting', 20000, '2026-02-03', 'Completed'),
  (105, 5, 'Delta Co', 'Software', 9500, '2026-02-11', 'Cancelled'),
  (106, 4, 'Beta Ltd', 'Consulting', 25000, '2026-02-18', 'Completed'),
  (107, 1, 'Epsilon LLC', 'Hardware', 6500, '2026-03-01', 'Completed'),
  (108, 6, 'Gamma Inc', 'Consulting', 18000, '2026-03-09', 'Completed'),
  (109, 2, 'Delta Co', 'Software', 11000, '2026-03-14', 'Pending'),
  (110, 5, 'Alpha Corp', 'Hardware', 14000, '2026-03-22', 'Completed');
`;

export const LEARN_SQL_SECONDARY_SEED = `
CREATE TABLE employees (
  employee_id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  department TEXT NOT NULL,
  salary INTEGER NOT NULL,
  city TEXT,
  manager_id INTEGER
);
CREATE TABLE departments (
  department_id INTEGER PRIMARY KEY,
  department_name TEXT NOT NULL,
  location TEXT NOT NULL,
  budget INTEGER NOT NULL
);
CREATE TABLE orders (
  order_id INTEGER PRIMARY KEY,
  employee_id INTEGER NOT NULL,
  customer_name TEXT NOT NULL,
  category TEXT NOT NULL,
  amount INTEGER NOT NULL,
  order_date TEXT NOT NULL,
  status TEXT NOT NULL
);
INSERT INTO employees VALUES
  (1, 'Sita', 'Sales', 41000, 'Delhi', NULL),
  (2, 'Kabir', 'IT', 62000, 'Pune', 1),
  (3, 'Zoya', 'IT', 58000, NULL, 1),
  (4, 'Rohan', 'HR', 33000, 'Delhi', 1),
  (5, 'Maya', 'Finance', 49000, 'Mumbai', 1);
INSERT INTO departments VALUES
  (10, 'Sales', 'Delhi', 120000),
  (20, 'IT', 'Pune', 400000),
  (30, 'Legal', 'Mumbai', 90000);
INSERT INTO orders VALUES
  (201, 1, 'Nova', 'Software', 10000, '2026-04-01', 'Completed'),
  (202, 2, 'Nova', 'Consulting', 15000, '2026-04-02', 'Completed'),
  (203, 1, 'Orbit', 'Hardware', 5000, '2026-04-05', 'Pending'),
  (204, 3, 'Orbit', 'Software', 22000, '2026-04-09', 'Completed'),
  (205, 5, 'Zenith', 'Consulting', 7000, '2026-04-12', 'Cancelled');
`;
