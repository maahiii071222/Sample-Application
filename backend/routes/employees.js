const express = require('express');
const { pool } = require('../db');

const router = express.Router();

const SELECT_BASE = `
  SELECT e.*, o.name AS organization_name, d.name AS department_name, r.title AS role_title,
    EXISTS(SELECT 1 FROM salary_structures s WHERE s.employee_id = e.id) AS has_salary_structure
  FROM employees e
  JOIN organizations o ON o.id = e.organization_id
  LEFT JOIN departments d ON d.id = e.department_id
  LEFT JOIN roles r ON r.id = e.role_id
`;

router.get('/', async (req, res, next) => {
  try {
    const { organization_id, department_id, role_id } = req.query;
    const clauses = [];
    const params = [];
    if (organization_id) {
      params.push(organization_id);
      clauses.push(`e.organization_id = $${params.length}`);
    }
    if (department_id) {
      params.push(department_id);
      clauses.push(`e.department_id = $${params.length}`);
    }
    if (role_id) {
      params.push(role_id);
      clauses.push(`e.role_id = $${params.length}`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const { rows } = await pool.query(`${SELECT_BASE} ${where} ORDER BY e.created_at ASC`, params);
    res.json({ items: rows });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const { rows } = await pool.query(`${SELECT_BASE} WHERE e.id = $1`, [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Employee not found' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const { organization_id, department_id, role_id, name, email, phone, date_of_joining, status } = req.body || {};
    if (!organization_id || !name || !email) {
      return res.status(400).json({ error: 'organization_id, name and email are required' });
    }
    const { rows } = await pool.query(
      `INSERT INTO employees (organization_id, department_id, role_id, name, email, phone, date_of_joining, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8, 'active'))
       RETURNING id`,
      [organization_id, department_id || null, role_id || null, name, email, phone || null, date_of_joining || null, status || null]
    );
    const { rows: full } = await pool.query(`${SELECT_BASE} WHERE e.id = $1`, [rows[0].id]);
    res.status(201).json(full[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'An employee with that email already exists' });
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const { organization_id, department_id, role_id, name, email, phone, date_of_joining, status } = req.body || {};
    if (!organization_id || !name || !email) {
      return res.status(400).json({ error: 'organization_id, name and email are required' });
    }
    const { rows } = await pool.query(
      `UPDATE employees
       SET organization_id = $1, department_id = $2, role_id = $3, name = $4, email = $5,
           phone = $6, date_of_joining = $7, status = COALESCE($8, status)
       WHERE id = $9
       RETURNING id`,
      [organization_id, department_id || null, role_id || null, name, email, phone || null, date_of_joining || null, status || null, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Employee not found' });
    const { rows: full } = await pool.query(`${SELECT_BASE} WHERE e.id = $1`, [rows[0].id]);
    res.json(full[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'An employee with that email already exists' });
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const { rows } = await pool.query(`DELETE FROM employees WHERE id = $1 RETURNING *`, [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Employee not found' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
