const { Pool } = require('pg');

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL environment variable is required');
}

const needsSsl = /rlwy\.net|railway\.app|sslmode=require/.test(connectionString);

const pool = new Pool({
  connectionString,
  ssl: needsSsl ? { rejectUnauthorized: false } : false,
});

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS organizations (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS departments (
  id SERIAL PRIMARY KEY,
  organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS roles (
  id SERIAL PRIMARY KEY,
  organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS employees (
  id SERIAL PRIMARY KEY,
  organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  role_id INTEGER REFERENCES roles(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  date_of_joining DATE,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS salary_structures (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER NOT NULL UNIQUE REFERENCES employees(id) ON DELETE CASCADE,
  ctc_annual NUMERIC(14,2) NOT NULL,
  effective_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS salary_components (
  id SERIAL PRIMARY KEY,
  salary_structure_id INTEGER NOT NULL REFERENCES salary_structures(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  component_type TEXT NOT NULL CHECK (component_type IN ('earning', 'deduction')),
  calculation_type TEXT NOT NULL CHECK (calculation_type IN ('fixed', 'percent_of_ctc', 'percent_of_basic', 'percent_of_gross')),
  value NUMERIC(14,4) NOT NULL,
  is_basic BOOLEAN NOT NULL DEFAULT false,
  sort_order INTEGER NOT NULL DEFAULT 0
);
`;

const SEED_SQL_CHECK = 'SELECT COUNT(*)::int AS count FROM organizations';

async function seedIfEmpty() {
  const { rows } = await pool.query(SEED_SQL_CHECK);
  if (rows[0].count > 0) return;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const orgRes = await client.query(
      `INSERT INTO organizations (name, description) VALUES ($1, $2) RETURNING id`,
      ['Acme Corporation', 'Default seeded organization']
    );
    const orgId = orgRes.rows[0].id;

    const deptNames = ['Engineering', 'Human Resources', 'Sales'];
    const deptIds = {};
    for (const name of deptNames) {
      const res = await client.query(
        `INSERT INTO departments (organization_id, name) VALUES ($1, $2) RETURNING id`,
        [orgId, name]
      );
      deptIds[name] = res.rows[0].id;
    }

    const roleNames = ['Software Engineer', 'HR Manager', 'Sales Executive'];
    const roleIds = {};
    for (const title of roleNames) {
      const res = await client.query(
        `INSERT INTO roles (organization_id, title) VALUES ($1, $2) RETURNING id`,
        [orgId, title]
      );
      roleIds[title] = res.rows[0].id;
    }

    const empRes = await client.query(
      `INSERT INTO employees (organization_id, department_id, role_id, name, email, phone, date_of_joining, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'active') RETURNING id`,
      [orgId, deptIds['Engineering'], roleIds['Software Engineer'], 'Jordan Rivera', 'jordan.rivera@acme.test', '555-0100', '2024-01-15']
    );
    const empId = empRes.rows[0].id;

    const structRes = await client.query(
      `INSERT INTO salary_structures (employee_id, ctc_annual, effective_date) VALUES ($1, $2, $3) RETURNING id`,
      [empId, 600000, '2024-01-15']
    );
    const structureId = structRes.rows[0].id;

    const components = [
      ['Basic Salary', 'earning', 'percent_of_ctc', 50, true, 1],
      ['House Rent Allowance', 'earning', 'percent_of_basic', 50, false, 2],
      ['Conveyance Allowance', 'earning', 'fixed', 1600, false, 3],
      ['Special Allowance', 'earning', 'percent_of_ctc', 10, false, 4],
      ['Provident Fund', 'deduction', 'percent_of_basic', 12, false, 1],
      ['Professional Tax', 'deduction', 'fixed', 200, false, 2],
    ];
    for (const [name, componentType, calculationType, value, isBasic, sortOrder] of components) {
      await client.query(
        `INSERT INTO salary_components (salary_structure_id, name, component_type, calculation_type, value, is_basic, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [structureId, name, componentType, calculationType, value, isBasic, sortOrder]
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function init() {
  await pool.query(SCHEMA_SQL);
  await seedIfEmpty();
}

module.exports = { pool, init };
