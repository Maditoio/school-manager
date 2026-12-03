/** Start of today in UTC — loan due dates are stored as DATE values. */
export function startOfTodayUtc(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
}

export function isLoanOverdue(loan: { status: string; dueDate: Date }, now = new Date()): boolean {
  return loan.status === 'ISSUED' && loan.dueDate.getTime() < startOfTodayUtc(now).getTime()
}

export function daysOverdue(dueDate: Date, now = new Date()): number {
  const diff = startOfTodayUtc(now).getTime() - dueDate.getTime()
  return diff > 0 ? Math.floor(diff / 86_400_000) : 0
}
