import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { bookSchema } from '@/lib/validations-resources'
import { requireResourceAdmin, validationError, writeResourceAudit } from '@/lib/resources-api'
import { startOfTodayUtc } from '@/lib/library'

export async function GET() {
  try {
    const guard = await requireResourceAdmin()
    if (!guard.ok) return guard.response
    const { schoolId, schoolName } = guard.ctx

    const [books, openLoans, lostLoans] = await Promise.all([
      prisma.book.findMany({ where: { schoolId }, orderBy: [{ title: 'asc' }] }),
      prisma.bookLoan.findMany({
        where: { schoolId, status: 'ISSUED' },
        select: { bookId: true, dueDate: true },
      }),
      prisma.bookLoan.groupBy({
        by: ['bookId'],
        where: { schoolId, status: 'LOST' },
        _count: { _all: true },
      }),
    ])

    const today = startOfTodayUtc().getTime()
    const issued = new Map<string, number>()
    const overdue = new Map<string, number>()
    for (const loan of openLoans) {
      issued.set(loan.bookId, (issued.get(loan.bookId) ?? 0) + 1)
      if (loan.dueDate.getTime() < today) overdue.set(loan.bookId, (overdue.get(loan.bookId) ?? 0) + 1)
    }
    const lost = new Map(lostLoans.map((row) => [row.bookId, row._count._all]))

    const rows = books.map((book) => {
      const onLoan = issued.get(book.id) ?? 0
      const lostCount = lost.get(book.id) ?? 0
      return {
        ...book,
        onLoan,
        lost: lostCount,
        overdue: overdue.get(book.id) ?? 0,
        available: Math.max(0, book.totalCopies - onLoan - lostCount),
      }
    })

    const summary = {
      titles: rows.length,
      totalCopies: rows.reduce((sum, b) => sum + b.totalCopies, 0),
      onLoan: rows.reduce((sum, b) => sum + b.onLoan, 0),
      overdue: rows.reduce((sum, b) => sum + b.overdue, 0),
    }

    return NextResponse.json({ books: rows, summary, schoolName })
  } catch (error) {
    console.error('Error fetching books:', error)
    return NextResponse.json({ error: 'Failed to fetch books' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const guard = await requireResourceAdmin()
    if (!guard.ok) return guard.response
    const { schoolId, userId } = guard.ctx

    const parsed = bookSchema.safeParse(await request.json())
    if (!parsed.success) return validationError(parsed.error.issues)
    const payload = parsed.data

    const book = await prisma.book.create({
      data: {
        schoolId,
        title: payload.title,
        author: payload.author,
        isbn: payload.isbn,
        category: payload.category,
        publisher: payload.publisher,
        publicationYear: payload.publicationYear,
        shelfLocation: payload.shelfLocation,
        totalCopies: payload.totalCopies,
        notes: payload.notes,
        createdById: userId,
      },
    })

    await writeResourceAudit({
      schoolId,
      actorId: userId,
      resourceType: 'book',
      resourceId: book.id,
      action: 'create',
      summary: `Book "${book.title}" added (${book.totalCopies} copies)`,
    })

    return NextResponse.json({ book }, { status: 201 })
  } catch (error) {
    console.error('Error creating book:', error)
    return NextResponse.json({ error: 'Failed to create book' }, { status: 500 })
  }
}
