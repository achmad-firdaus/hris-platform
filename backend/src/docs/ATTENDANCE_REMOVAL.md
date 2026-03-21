## Attendance Removal and Leave-Based Presence

The system no longer uses attendance tracking (clock in/out) as a signal for presence.

### Presence Model

- **Default**: An employee is considered **present by default**.
- **Absence**: Any planned or unplanned time away from work **must be recorded via a leave request**.
- **Payroll impact**: Only **approved leave with `leave_type = 'unpaid'`** reduces payout.

### Validation Rules

- Leave requests must fully cover the intended absence period.
- Overlapping leave requests are rejected.
- Only leave with status `approved` and `leave_type = 'unpaid'` is considered unpaid absence.

