function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

// Computes monthly amounts for a flexible list of salary components.
// Resolution order: fixed/percent_of_ctc -> percent_of_basic -> percent_of_gross.
// This lets deductions like PF (% of basic) and taxes (% of gross) resolve
// correctly regardless of the order components were entered in.
function computeSalary(ctcAnnual, components) {
  const ctc = Number(ctcAnnual) || 0;
  const ctcMonthly = ctc / 12;

  const resolved = components.map((c) => ({ ...c, computedMonthly: null }));

  let basicMonthly = 0;
  for (const c of resolved) {
    if (c.calculation_type === 'fixed') {
      c.computedMonthly = Number(c.value) || 0;
    } else if (c.calculation_type === 'percent_of_ctc') {
      c.computedMonthly = (ctcMonthly * (Number(c.value) || 0)) / 100;
    }
    if (c.is_basic && c.computedMonthly !== null) {
      basicMonthly = c.computedMonthly;
    }
  }

  for (const c of resolved) {
    if (c.calculation_type === 'percent_of_basic') {
      c.computedMonthly = (basicMonthly * (Number(c.value) || 0)) / 100;
    }
  }

  const grossMonthly = resolved
    .filter((c) => c.component_type === 'earning')
    .reduce((sum, c) => sum + (c.computedMonthly || 0), 0);

  for (const c of resolved) {
    if (c.calculation_type === 'percent_of_gross') {
      c.computedMonthly = (grossMonthly * (Number(c.value) || 0)) / 100;
    }
  }

  const totalDeductionsMonthly = resolved
    .filter((c) => c.component_type === 'deduction')
    .reduce((sum, c) => sum + (c.computedMonthly || 0), 0);

  const netMonthly = grossMonthly - totalDeductionsMonthly;

  return {
    components: resolved.map((c) => ({ ...c, computedMonthly: round2(c.computedMonthly || 0) })),
    grossMonthly: round2(grossMonthly),
    totalDeductionsMonthly: round2(totalDeductionsMonthly),
    netMonthly: round2(netMonthly),
    netAnnual: round2(netMonthly * 12),
    ctcAnnual: round2(ctc),
  };
}

module.exports = { computeSalary };
