import assert from "node:assert/strict";
import { test } from "node:test";
import { formatEmployeeNumber, personLabel } from "./employeeNumber";
import { buildPayrollCsv } from "./csv/payrollCsv";

test("formats sequential employee numbers as EMP-001", () => {
  assert.equal(formatEmployeeNumber(1), "EMP-001");
  assert.equal(formatEmployeeNumber(12), "EMP-012");
  assert.equal(formatEmployeeNumber(1000), "EMP-1000");
});

test("person labels include the employee number when one is on file", () => {
  assert.equal(personLabel({ full_name: "Andrei Popescu", employee_number: "EMP-004" }), "EMP-004 · Andrei Popescu");
  assert.equal(personLabel({ full_name: "Andrei Popescu", employee_number: null }), "Andrei Popescu");
  assert.equal(personLabel(null), "Unknown");
});

test("payroll CSV includes the employee number column", () => {
  const csv = buildPayrollCsv([
    { employeeNumber: "EMP-004", workerName: "Andrei Popescu", jobNumber: "J-26-031", totalHours: 8 },
  ]);
  assert.equal(csv, 'Employee Number,Worker,Job,Total Hours\n"EMP-004","Andrei Popescu",J-26-031,8.00\n');
});
