import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { bookSchema } from '@/lib/validations-resources'
import { requireResourceAdmin, validationError, writeResourceAudit } from '@/lib/resources-api'
import { daysOverdue, isLoanOverdue } from '@/lib/library'

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const guard = await requireResourceAdmin()
    if (!guard.ok) return guard.response
    const { schoolId } = guard.ctx
    const { id } = await params

    const book = await prisma.book.findFirst({ where: { id, schoolId } })
    if (!book) return NextResponse.json({ error: 'Book not found' }, { status: 404 })

    const loans = await prisma.bookLoan.findMany({
      where: { bookId: id, schoolId },
      orderBy: { issuedAt: 'desc' },
      take: 50,
    })

    const onLoan = loans.filter((l) => l.status === 'ISSUED').length
    const lost = loans.filter((l) => l.status === 'LOST').length

    return NextResponse.json({
      book: { ...book, onLoan, lost, available: Math.max(0, book.totalCopies - onLoan - lost) },
      loans: loans.map((loan) => ({
        id: loan.id,
        borrowerName: loan.borrowerName,
        borrowerType: loan.borrowerType,
        issuedAt: loan.issuedAt,
        dueDate: loan.dueDate,
        returnedAt: loan.returnedAt,
        status: loan.status,
        overdue: isLoanOverdue(loan),
        daysOverdue: isLoanOverdue(loan) ? daysOverdue(loan.dueDate) : 0,
      })),
    })
  } catch (error) {
    console.error('Error fetching book:', error)
    return NextResponse.json({ error: 'Failed to fetch book' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest, { params }: RouteContext) {
  try {
    const guard = await requireResourceAdmin()
    if (!guard.ok) return guard.response
    const { schoolId, userId } = guard.ctx
    const { id } = await params

    const existing = await prisma.book.findFirst({ where: { id, schoolId } })
    if (!existing) return NextResponse.json({ error: 'Book not found' }, { status: 404 })

    const parsed = bookSchema.safeParse(await request.json())
    if (!parsed.success) return validationError(parsed.error.issues)
    const payload = parsed.data

    const committed = await prisma.bookLoan.count({
      where: { bookId: id, schoolId, status: { in: ['ISSUED', 'LOST'] } },
    })
    if (payload.totalCopies < committed) {
      return NextResponse.json(
        { error: `Total copies cannot be lower than ${committed} (copies on loan or lost).` },
        { status: 400 }
      )
    }

    const book = await prisma.book.update({
      where: { id },
      data: {
        title: payload.title,
        author: payload.author,
        isbn: payload.isbn,
        category: payload.category,
        publisher: payload.publisher,
        publicationYear: payload.publicationYear,
        shelfLocation: payload.shelfLocation,
        totalCopies: payload.totalCopies,
        notes: payload.notes,
      },
    })

    await writeResourceAudit({
      schoolId,
      actorId: userId,
      resourceType: 'book',
      resourceId: id,
      action: 'update',
      summary: `Book "${book.title}" updated`,
      metadata: { before: { totalCopies: existing.totalCopies, title: existing.title }, after: { totalCopies: book.totalCopies, title: book.title } },
    })

    return NextResponse.json({ book })
  } catch (error) {
    console.error('Error updating book:', error)
    return NextResponse.json({ error: 'Failed to update book' }, { status: 500 })
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    const guard = await requireResourceAdmin()
    if (!guard.ok) return guard.response
    const { schoolId, userId } = guard.ctx
    const { id } = await params

    const existing = await prisma.book.findFirst({ where: { id, schoolId } })
    if (!existing) return NextResponse.json({ error: 'Book not found' }, { status: 404 })

    const openLoans = await prisma.bookLoan.count({ where: { bookId: id, schoolId, status: 'ISSUED' } })
    if (openLoans > 0) {
      return NextResponse.json(
        { error: `This book still has ${openLoans} copy(ies) on loan. Return them before deleting.` },
        { status: 409 }
      )
    }

    await prisma.book.delete({ where: { id } })

    await writeResourceAudit({
      schoolId,
      actorId: userId,
      resourceType: 'book',
      resourceId: id,
      action: 'delete',
      summary: `Book "${existing.title}" deleted`,
      metadata: { title: existing.title, totalCopies: existing.totalCopies },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting book:', error)
    return NextResponse.json({ error: 'Failed to delete book' }, { status: 500 })
  }
}