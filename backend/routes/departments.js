const express = require('express');
const { pool } = require('../db');

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const { organization_id } = req.query;
    const params = [];
    let where = '';
    if (organization_id) {
      params.push(organization_id);
      where = `WHERE d.organization_id = $${params.length}`;
    }
    const { rows } = await pool.query(
      `SELECT d.*, o.name AS organization_name,
         (SELECT COUNT(*)::int FROM employees e WHERE e.department_id = d.id) AS employee_count
       FROM departments d
       JOIN organizations o ON o.id = d.organization_id
       ${where}
       ORDER BY d.created_at ASC`,
      params
    );
    res.json({ items: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const { organization_id, name } = req.body || {};
    if (!organization_id || !name) {
      return res.status(400).json({ error: 'organization_id and name are required' });
    }
    const { rows } = await pool.query(
      `INSERT INTO departments (organization_id, name) VALUES ($1, $2) RETURNING *`,
      [organization_id, name]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const { name } = req.body || {};
    if (!name) return res.status(400).json({ error: 'name is required' });
    const { rows } = await pool.query(
      `UPDATE departments SET name = $1 WHERE id = $2 RETURNING *`,
      [name, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Department not found' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const { rows } = await pool.query(`DELETE FROM departments WHERE id = $1 RETURNING *`, [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Department not found' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
