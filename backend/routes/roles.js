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
      where = `WHERE r.organization_id = $${params.length}`;
    }
    const { rows } = await pool.query(
      `SELECT r.*, o.name AS organization_name,
         (SELECT COUNT(*)::int FROM employees e WHERE e.role_id = r.id) AS employee_count
       FROM roles r
       JOIN organizations o ON o.id = r.organization_id
       ${where}
       ORDER BY r.created_at ASC`,
      params
    );
    res.json({ items: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const { organization_id, title } = req.body || {};
    if (!organization_id || !title) {
      return res.status(400).json({ error: 'organization_id and title are required' });
    }
    const { rows } = await pool.query(
      `INSERT INTO roles (organization_id, title) VALUES ($1, $2) RETURNING *`,
      [organization_id, title]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const { title } = req.body || {};
    if (!title) return res.status(400).json({ error: 'title is required' });
    const { rows } = await pool.query(
      `UPDATE roles SET title = $1 WHERE id = $2 RETURNING *`,
      [title, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Role not found' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const { rows } = await pool.query(`DELETE FROM roles WHERE id = $1 RETURNING *`, [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Role not found' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
