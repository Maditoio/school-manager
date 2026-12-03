import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { issueLoanSchema } from '@/lib/validations-resources'
import { personName, requireResourceAdmin, validationError, writeResourceAudit } from '@/lib/resources-api'
import { daysOverdue, isLoanOverdue, startOfTodayUtc } from '@/lib/library'

export async function GET() {
  try {
    const guard = await requireResourceAdmin()
    if (!guard.ok) return guard.response
    const { schoolId, schoolName } = guard.ctx

    const loans = await prisma.bookLoan.findMany({
      where: { schoolId },
      include: {
        book: { select: { title: true, author: true, isbn: true } },
        student: { select: { admissionNumber: true, class: { select: { name: true } } } },
      },
      orderBy: [{ issuedAt: 'desc' }],
      take: 2000,
    })

    const rows = loans.map((loan) => {
      const overdue = isLoanOverdue(loan)
      return {
        id: loan.id,
        bookId: loan.bookId,
        bookTitle: loan.book.title,
        bookAuthor: loan.book.author,
        borrowerType: loan.borrowerType,
        borrowerName: loan.borrowerName,
        borrowerDetail:
          loan.borrowerType === 'STUDENT'
            ? [loan.student?.class?.name, loan.student?.admissionNumber].filter(Boolean).join(' · ') || null
            : null,
        issuedAt: loan.issuedAt,
        dueDate: loan.dueDate,
        returnedAt: loan.returnedAt,
        status: loan.status,
        overdue,
        daysOverdue: overdue ? daysOverdue(loan.dueDate) : 0,
        notes: loan.notes,
      }
    })

    const summary = {
      issued: rows.filter((r) => r.status === 'ISSUED').length,
      overdue: rows.filter((r) => r.overdue).length,
      returned: rows.filter((r) => r.status === 'RETURNED').length,
      lost: rows.filter((r) => r.status === 'LOST').length,
    }

    return NextResponse.json({ loans: rows, summary, schoolName })
  } catch (error) {
    console.error('Error fetching loans:', error)
    return NextResponse.json({ error: 'Failed to fetch loans' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const guard = await requireResourceAdmin()
    if (!guard.ok) return guard.response
    const { schoolId, userId } = guard.ctx

    const parsed = issueLoanSchema.safeParse(await request.json())
    if (!parsed.success) return validationError(parsed.error.issues)
    const payload = parsed.data

    const due = new Date(payload.dueDate)
    const dueDate = new Date(Date.UTC(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate()))
    if (dueDate.getTime() < startOfTodayUtc().getTime()) {
      return NextResponse.json({ error: 'Due date cannot be in the past' }, { status: 400 })
    }

    // Resolve borrower (must belong to this school)
    let borrowerName: string
    if (payload.borrowerType === 'STUDENT') {
      const student = await prisma.student.findFirst({
        where: { id: payload.studentId!, schoolId, status: 'ACTIVE' },
        select: { firstName: true, lastName: true },
      })
      if (!student) return NextResponse.json({ error: 'Student not found' }, { status: 404 })
      borrowerName = `${student.firstName} ${student.lastName}`.trim()
    } else {
      const teacher = await prisma.user.findFirst({
        where: { id: payload.teacherId!, schoolId, role: 'TEACHER' },
        select: { firstName: true, lastName: true, email: true },
      })
      if (!teacher) return NextResponse.json({ error: 'Teacher not found' }, { status: 404 })
      borrowerName = personName(teacher) || 'Teacher'
    }

    const result = await prisma.$transaction(async (tx) => {
      // Serialise concurrent issues of the same title so we never over-lend.
      await tx.$queryRaw`SELECT id FROM books WHERE id = ${payload.bookId} AND school_id = ${schoolId} FOR UPDATE`

      const book = await tx.book.findFirst({ where: { id: payload.bookId, schoolId } })
      if (!book) return { error: 'Book not found', status: 404 as const }

      const committed = await tx.bookLoan.count({
        where: { bookId: book.id, schoolId, status: { in: ['ISSUED', 'LOST'] } },
      })
      if (committed >= book.totalCopies) {
        return { error: 'No copies of this book are available', status: 409 as const }
      }

      const duplicate = await tx.bookLoan.findFirst({
        where: {
          bookId: book.id,
          schoolId,
          status: 'ISSUED',
          ...(payload.borrowerType === 'STUDENT'
            ? { studentId: payload.studentId! }
            : { teacherId: payload.teacherId! }),
        },
        select: { id: true },
      })
      if (duplicate) {
        return { error: `${borrowerName} already has this book on loan`, status: 409 as const }
      }

      const loan = await tx.bookLoan.create({
        data: {
          schoolId,
          bookId: book.id,
          borrowerType: payload.borrowerType,
          studentId: payload.borrowerType === 'STUDENT' ? payload.studentId : null,
          teacherId: payload.borrowerType === 'TEACHER' ? payload.teacherId : null,
          borrowerName,
          dueDate,
          notes: payload.notes,
          issuedById: userId,
        },
      })

      await writeResourceAudit({
        schoolId,
        actorId: userId,
        resourceType: 'book_loan',
        resourceId: loan.id,
        action: 'issue',
        summary: `"${book.title}" issued to ${borrowerName}`,
        metadata: { bookId: book.id, dueDate: dueDate.toISOString() },
        db: tx,
      })

      return { loan }
    })

    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status })
    }
    return NextResponse.json({ loan: result.loan }, { status: 201 })
  } catch (error) {
    console.error('Error issuing book:', error)
    return NextResponse.json({ error: 'Failed to issue book' }, { status: 500 })
  }
}
