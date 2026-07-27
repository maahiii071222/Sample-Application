const express = require('express');
const { pool } = require('../db');

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT o.*,
         (SELECT COUNT(*)::int FROM departments d WHERE d.organization_id = o.id) AS department_count,
         (SELECT COUNT(*)::int FROM roles r WHERE r.organization_id = o.id) AS role_count,
         (SELECT COUNT(*)::int FROM employees e WHERE e.organization_id = o.id) AS employee_count
       FROM organizations o
       ORDER BY o.created_at ASC`
    );
    res.json({ items: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const { name, description } = req.body || {};
    if (!name) return res.status(400).json({ error: 'name is required' });
    const { rows } = await pool.query(
      `INSERT INTO organizations (name, description) VALUES ($1, $2) RETURNING *`,
      [name, description || null]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const { name, description } = req.body || {};
    if (!name) return res.status(400).json({ error: 'name is required' });
    const { rows } = await pool.query(
      `UPDATE organizations SET name = $1, description = $2 WHERE id = $3 RETURNING *`,
      [name, description || null, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Organization not found' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const { rows } = await pool.query(`DELETE FROM organizations WHERE id = $1 RETURNING *`, [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Organization not found' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
