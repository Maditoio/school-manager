import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { daysOverdue, isLoanOverdue } from '@/lib/library'

/**
 * GET /api/student/book-loans
 * Library books the signed-in student has borrowed (current loans first, then history).
 */
export async function GET() {
  const session = await auth()
  if (!session?.user || session.user.role !== 'STUDENT' || !session.user.studentId || !session.user.schoolId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const loans = await prisma.bookLoan.findMany({
    where: {
      studentId: session.user.studentId,
      schoolId: session.user.schoolId,
    },
    include: {
      book: { select: { title: true, author: true, isbn: true, category: true } },
    },
    orderBy: [{ issuedAt: 'desc' }],
    take: 200,
  })

  const rows = loans.map((loan) => {
    const overdue = isLoanOverdue(loan)
    return {
      id: loan.id,
      title: loan.book.title,
      author: loan.book.author,
      isbn: loan.book.isbn,
      category: loan.book.category,
      issuedAt: loan.issuedAt,
      dueDate: loan.dueDate,
      returnedAt: loan.returnedAt,
      status: loan.status,
      overdue,
      daysOverdue: overdue ? daysOverdue(loan.dueDate) : 0,
    }
  })

  const current = rows
    .filter((r) => r.status === 'ISSUED')
    .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime())
  const history = rows.filter((r) => r.status !== 'ISSUED')

  return NextResponse.json({
    current,
    history,
    summary: {
      borrowed: current.length,
      overdue: current.filter((r) => r.overdue).length,
    },
  })
}
