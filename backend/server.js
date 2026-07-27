const express = require('express');
const cors = require('cors');

const { pool, init } = require('./db');
const organizationsRouter = require('./routes/organizations');
const departmentsRouter = require('./routes/departments');
const rolesRouter = require('./routes/roles');
const employeesRouter = require('./routes/employees');
const salaryRouter = require('./routes/salary');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/hello', (req, res) => {
  res.json({ message: 'Hello from the backend!', time: new Date().toISOString() });
});

app.use('/api/organizations', organizationsRouter);
app.use('/api/departments', departmentsRouter);
app.use('/api/roles', rolesRouter);
app.use('/api/employees', employeesRouter);
app.use('/api/salary-structures', salaryRouter);

app.get('/api/dashboard/stats', async (req, res, next) => {
  try {
    const [orgs, depts, roles, employees, structures] = await Promise.all([
      pool.query('SELECT COUNT(*)::int AS count FROM organizations'),
      pool.query('SELECT COUNT(*)::int AS count FROM departments'),
      pool.query('SELECT COUNT(*)::int AS count FROM roles'),
      pool.query("SELECT COUNT(*)::int AS count FROM employees WHERE status = 'active'"),
      pool.query('SELECT COUNT(*)::int AS count FROM salary_structures'),
    ]);
    res.json({
      organizations: orgs.rows[0].count,
      departments: depts.rows[0].count,
      roles: roles.rows[0].count,
      activeEmployees: employees.rows[0].count,
      salaryStructures: structures.rows[0].count,
    });
  } catch (err) {
    next(err);
  }
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

const PORT = 5000;

init()
  .then(() => {
    app.listen(PORT, () => console.log(`Backend running on port ${PORT}`));
  })
  .catch((err) => {
    console.error('Failed to initialize database:', err);
    process.exit(1);
  });
