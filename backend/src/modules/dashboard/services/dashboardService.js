const dashboardRepository = require("../repositories/dashboardRepository");
const authRepository = require("../../auth/repositories/authRepository");

/**
 * Org-wide dashboard (calendar, leave list, stats, divisions) when the user
 * may see others' data — aligned with leave history (`leave.read_all_divisions`)
 * and employee directory (`employee.read`).
 */
function hasOrgWideDashboardScope(permissions) {
  if (!Array.isArray(permissions)) return false;
  return (
    permissions.includes("*") ||
    permissions.includes("leave.approve") ||
    permissions.includes("leave.read_all_divisions") ||
    permissions.includes("employee.read") ||
    permissions.includes("rbac.manage")
  );
}

function isSelfScopedUser(permissions = []) {
  return !hasOrgWideDashboardScope(permissions);
}

function toMonthLabel(monthStart) {
  const d = new Date(monthStart);
  return d.toLocaleString("en-US", { month: "short" });
}

async function getScopedEmployeeId({ authUserId, permissions }) {
  if (!isSelfScopedUser(permissions)) return null;
  const row = await authRepository.findEmployeeIdByAuthUserId({ authUserId });
  return row?.employee_id || null;
}

async function getLeaveList({ authUserId, permissions, query }) {
  const employeeId = await getScopedEmployeeId({ authUserId, permissions });
  return dashboardRepository.getLeaveList({
    employeeId,
    month: query.month,
    year: query.year,
    page: query.page,
    limit: query.limit,
  });
}

async function getLeaveStats({ authUserId, permissions, query }) {
  const employeeId = await getScopedEmployeeId({ authUserId, permissions });
  const [statusSummaryRows, growthRows] = await Promise.all([
    dashboardRepository.getStatusSummaryByEmployeeDivision({
      employeeId,
      month: query.month,
      year: query.year,
    }),
    dashboardRepository.getLeaveGrowthByMonth({
      employeeId,
      year: query.year,
    }),
  ]);

  const overview = statusSummaryRows.reduce(
    (acc, row) => {
      acc.approved += Number(row.approved_count || 0);
      acc.rejected += Number(row.rejected_count || 0);
      acc.pending += Number(row.pending_count || 0);
      return acc;
    },
    { approved: 0, rejected: 0, pending: 0 }
  );

  const divisionDistribution = statusSummaryRows.reduce((acc, row) => {
    const key = row.division_name || "Unassigned";
    const total = Number(row.approved_count || 0) + Number(row.rejected_count || 0) + Number(row.pending_count || 0);
    acc[key] = (acc[key] || 0) + total;
    return acc;
  }, {});

  return {
    status_summary: statusSummaryRows.map((row) => ({
      employee_name: [row.first_name, row.last_name].filter(Boolean).join(" ").trim(),
      division_name: row.division_name || "Unassigned",
      approved_count: Number(row.approved_count || 0),
      rejected_count: Number(row.rejected_count || 0),
      pending_count: Number(row.pending_count || 0),
    })),
    status_overview: overview,
    growth: growthRows.map((row) => ({
      month_key: String(row.month_start).slice(0, 7),
      month: toMonthLabel(row.month_start),
      total_leave_requests: Number(row.total_leave_requests || 0),
      employees_with_leave: Number(row.employees_with_leave || 0),
    })),
    division_distribution: Object.entries(divisionDistribution).map(([name, total]) => ({
      name,
      total,
    })),
  };
}

async function getDivisions({ authUserId, permissions }) {
  const employeeId = await getScopedEmployeeId({ authUserId, permissions });
  return dashboardRepository.getDivisionOverview({ employeeId });
}

async function getCalendar({ authUserId, permissions, query }) {
  const employeeId = await getScopedEmployeeId({ authUserId, permissions });
  return dashboardRepository.getCalendarEvents({
    employeeId,
    month: query.month,
    year: query.year,
  });
}

async function getSummary({ authUserId, permissions, query }) {
  const employeeId = await getScopedEmployeeId({ authUserId, permissions });
  const [insights, stats] = await Promise.all([
    dashboardRepository.getInsights({
      employeeId,
      month: query.month,
      year: query.year,
    }),
    getLeaveStats({ authUserId, permissions, query }),
  ]);

  return {
    cards: [
      { key: "approved", label: "Approved", value: stats.status_overview.approved, tone: "success" },
      { key: "rejected", label: "Rejected", value: stats.status_overview.rejected, tone: "danger" },
      { key: "pending", label: "Pending", value: stats.status_overview.pending, tone: "warning" },
    ],
    insights,
  };
}

module.exports = {
  getSummary,
  getLeaveList,
  getLeaveStats,
  getDivisions,
  getCalendar,
};
