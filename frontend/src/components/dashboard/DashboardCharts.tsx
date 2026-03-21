"use client";

import React from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
} from "recharts";

const CHART_COLORS = ["#4f46e5", "#10b981", "#f59e0b", "#ef4444", "#64748b"];

export function DashboardCharts({
  growth,
  statusOverview,
  divisionDistribution,
}: {
  growth: { month: string; total_leave_requests: number; employees_with_leave: number }[];
  statusOverview: { approved: number; rejected: number; pending: number };
  divisionDistribution: { name: string; total: number }[];
}) {
  const statusData = [
    { name: "Approved", total: statusOverview.approved },
    { name: "Rejected", total: statusOverview.rejected },
    { name: "Pending", total: statusOverview.pending },
  ];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
      <div className="card xl:col-span-2">
        <h2 className="cardTitle">Leave Growth vs Employee Growth</h2>
        <p className="cardSub">Monthly trend of leave requests and participating employees</p>
        <div className="h-72 mt-3">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={growth}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="month" />
              <YAxis />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="total_leave_requests" stroke="#4f46e5" strokeWidth={2} />
              <Line type="monotone" dataKey="employees_with_leave" stroke="#10b981" strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card">
        <h2 className="cardTitle">Leave Status</h2>
        <p className="cardSub">Approved, rejected, and pending totals</p>
        <div className="h-72 mt-3">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={statusData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="name" />
              <YAxis />
              <Tooltip />
              <Bar dataKey="total" fill="#4f46e5" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card xl:col-span-3">
        <h2 className="cardTitle">Division Leave Distribution</h2>
        <p className="cardSub">Share of leave requests by division</p>
        <div className="h-72 mt-3">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={divisionDistribution} dataKey="total" nameKey="name" outerRadius={110} label>
                {divisionDistribution.map((entry, idx) => (
                  <Cell key={`${entry.name}-${idx}`} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
