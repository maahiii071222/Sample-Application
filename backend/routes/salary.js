const express = require('express');
const { pool } = require('../db');
const { computeSalary } = require('../salaryCalc');

const router = express.Router();

async function loadStructure(employeeId) {
  const { rows: structRows } = await pool.query(
    `SELECT * FROM salary_structures WHERE employee_id = $1`,
    [employeeId]
  );
  if (!structRows.length) return null;
  const structure = structRows[0];
  const { rows: components } = await pool.query(
    `SELECT * FROM salary_components WHERE salary_structure_id = $1 ORDER BY component_type, sort_order, id`,
    [structure.id]
  );
  return { structure, components };
}

function validateComponents(components) {
  if (!Array.isArray(components) || !components.length) {
    return 'At least one salary component is required';
  }
  for (const c of components) {
    if (!c.name || !c.component_type || !c.calculation_type || c.value === undefined || c.value === null) {
      return 'Each component requires name, component_type, calculation_type and value';
    }
    if (!['earning', 'deduction'].includes(c.component_type)) {
      return `Invalid component_type: ${c.component_type}`;
    }
    if (!['fixed', 'percent_of_ctc', 'percent_of_basic', 'percent_of_gross'].includes(c.calculation_type)) {
      return `Invalid calculation_type: ${c.calculation_type}`;
    }
  }
  const basicCount = components.filter((c) => c.is_basic).length;
  if (basicCount > 1) return 'Only one component can be marked as Basic';
  return null;
}

// Overview across all employees — used for payroll summary / dashboard totals.
router.get('/', async (req, res, next) => {
  try {
    const { organization_id } = req.query;
    const params = [];
    let where = '';
    if (organization_id) {
      params.push(organization_id);
      where = 'WHERE e.organization_id = $1';
    }
    const { rows: employees } = await pool.query(
      `SELECT e.id, e.name, e.email, o.name AS organization_name, d.name AS department_name, r.title AS role_title
       FROM employees e
       JOIN organizations o ON o.id = e.organization_id
       LEFT JOIN departments d ON d.id = e.department_id
       LEFT JOIN roles r ON r.id = e.role_id
       ${where}
       ORDER BY e.name ASC`,
      params
    );

    const { rows: structures } = await pool.query(`SELECT * FROM salary_structures`);
    const { rows: allComponents } = await pool.query(`SELECT * FROM salary_components`);
    const structureByEmployee = new Map(structures.map((s) => [s.employee_id, s]));
    const componentsByStructure = new Map();
    for (const c of allComponents) {
      if (!componentsByStructure.has(c.salary_structure_id)) componentsByStructure.set(c.salary_structure_id, []);
      componentsByStructure.get(c.salary_structure_id).push(c);
    }

    const items = employees.map((emp) => {
      const structure = structureByEmployee.get(emp.id);
      if (!structure) return { employee: emp, hasStructure: false };
      const components = componentsByStructure.get(structure.id) || [];
      const computed = computeSalary(structure.ctc_annual, components);
      return {
        employee: emp,
        hasStructure: true,
        effectiveDate: structure.effective_date,
        ctcAnnual: computed.ctcAnnual,
        grossMonthly: computed.grossMonthly,
        netMonthly: computed.netMonthly,
      };
    });

    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.get('/:employeeId', async (req, res, next) => {
  try {
    const result = await loadStructure(req.params.employeeId);
    if (!result) return res.json({ structure: null, components: [], computed: null });
    const computed = computeSalary(result.structure.ctc_annual, result.components);
    res.json({ structure: result.structure, components: computed.components, computed });
  } catch (err) {
    next(err);
  }
});

router.put('/:employeeId', async (req, res, next) => {
  const client = await pool.connect();
  try {
    const { ctc_annual, effective_date, components } = req.body || {};
    if (!ctc_annual || Number(ctc_annual) <= 0) {
      return res.status(400).json({ error: 'ctc_annual must be a positive number' });
    }
    const validationError = validateComponents(components);
    if (validationError) return res.status(400).json({ error: validationError });

    const { rows: empRows } = await client.query(`SELECT id FROM employees WHERE id = $1`, [req.params.employeeId]);
    if (!empRows.length) return res.status(404).json({ error: 'Employee not found' });

    await client.query('BEGIN');

    const { rows: existing } = await client.query(
      `SELECT id FROM salary_structures WHERE employee_id = $1`,
      [req.params.employeeId]
    );

    let structureId;
    if (existing.length) {
      structureId = existing[0].id;
      await client.query(
        `UPDATE salary_structures SET ctc_annual = $1, effective_date = COALESCE($2, effective_date), updated_at = now() WHERE id = $3`,
        [ctc_annual, effective_date || null, structureId]
      );
      await client.query(`DELETE FROM salary_components WHERE salary_structure_id = $1`, [structureId]);
    } else {
      const { rows } = await client.query(
        `INSERT INTO salary_structures (employee_id, ctc_annual, effective_date)
         VALUES ($1, $2, COALESCE($3, CURRENT_DATE)) RETURNING id`,
        [req.params.employeeId, ctc_annual, effective_date || null]
      );
      structureId = rows[0].id;
    }

    let sortOrder = 0;
    for (const c of components) {
      sortOrder += 1;
      await client.query(
        `INSERT INTO salary_components (salary_structure_id, name, component_type, calculation_type, value, is_basic, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [structureId, c.name, c.component_type, c.calculation_type, c.value, !!c.is_basic, sortOrder]
      );
    }

    await client.query('COMMIT');

    const result = await loadStructure(req.params.employeeId);
    const computed = computeSalary(result.structure.ctc_annual, result.components);
    res.json({ structure: result.structure, components: computed.components, computed });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
});

router.delete('/:employeeId', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `DELETE FROM salary_structures WHERE employee_id = $1 RETURNING *`,
      [req.params.employeeId]
    );
    if (!rows.length) return res.status(404).json({ error: 'Salary structure not found' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
