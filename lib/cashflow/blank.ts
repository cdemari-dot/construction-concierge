import type { CashFlowAssumptions } from "@/lib/types/database";

// A company that has not saved its cash settings yet (or had its data wiped) starts from zeros,
// so the finance pages can ask for the numbers. Saving creates the row.
export const blankAssumptions: CashFlowAssumptions = {
  id: "",
  company_id: "",
  overhead_monthly: 0,
  payroll_per_period: 0,
  payroll_frequency: "weekly",
  hst_reserve_pct: 0,
  tax_reserve_pct: 0,
  equipment_reserve_pct: 0,
  profit_allocation_pct: 0,
  revenue_target_annual: 0,
  gross_margin_target: 0,
  rent_monthly: 0,
  vehicles_monthly: 0,
  insurance_monthly: 0,
  office_staff_monthly: 0,
  other_monthly: 0,
  afford_weights: null,
  updated_by: null,
  updated_at: "",
};
