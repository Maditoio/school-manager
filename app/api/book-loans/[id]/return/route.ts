import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { returnLoanSchema } from '@/lib/validations-resources'
import { requireResourceAdmin, validationError, writeResourceAudit } from '@/lib/resources-api'

type RouteContext = { params: Promise<{ id: string }> }

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const guard = await requireResourceAdmin()
    if (!guard.ok) return guard.response
    const { schoolId, userId } = guard.ctx
    const { id } = await params

    let body: unknown = {}
    try {
      body = await request.json()
    } catch {
      body = {}
    }
    const parsed = returnLoanSchema.safeParse(body)
    if (!parsed.success) return validationError(parsed.error.issues)
    const { outcome, notes } = parsed.data

    const loan = await prisma.bookLoan.findFirst({
      where: { id, schoolId },
      include: { book: { select: { title: true } } },
    })
    if (!loan) return NextResponse.json({ error: 'Loan not found' }, { status: 404 })
    if (loan.status !== 'ISSUED') {
      return NextResponse.json({ error: 'This loan is already closed' }, { status: 409 })
    }

    const updated = await prisma.bookLoan.update({
      where: { id },
      data: {
        status: outcome,
        returnedAt: new Date(),
        returnedById: userId,
        notes: notes ? (loan.notes ? `${loan.notes}\n${notes}` : notes) : loan.notes,
      },
    })

    await writeResourceAudit({
      schoolId,
      actorId: userId,
      resourceType: 'book_loan',
      resourceId: id,
      action: outcome === 'LOST' ? 'mark_lost' : 'return',
      summary:
        outcome === 'LOST'
          ? `"${loan.book.title}" marked lost by ${loan.borrowerName}`
          : `"${loan.book.title}" returned by ${loan.borrowerName}`,
    })

    return NextResponse.json({ loan: updated })
  } catch (error) {
    console.error('Error returning book:', error)
    return NextResponse.json({ error: 'Failed to return book' }, { status: 500 })
  }
}
