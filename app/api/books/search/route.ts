import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireResourceAdmin } from '@/lib/resources-api'

type BookHit = {
  id: string
  title: string
  author: string | null
  isbn: string | null
  category: string | null
  shelfLocation: string | null
  totalCopies: number
  available: number
}

async function withAvailability(
  schoolId: string,
  books: Array<{
    id: string
    title: string
    author: string | null
    isbn: string | null
    category: string | null
    shelfLocation: string | null
    totalCopies: number
  }>
): Promise<BookHit[]> {
  if (books.length === 0) return []

  const ids = books.map((book) => book.id)
  const [issued, lost] = await Promise.all([
    prisma.bookLoan.groupBy({
      by: ['bookId'],
      where: { schoolId, bookId: { in: ids }, status: 'ISSUED' },
      _count: { _all: true },
    }),
    prisma.bookLoan.groupBy({
      by: ['bookId'],
      where: { schoolId, bookId: { in: ids }, status: 'LOST' },
      _count: { _all: true },
    }),
  ])

  const onLoan = new Map(issued.map((row) => [row.bookId, row._count._all]))
  const lostCount = new Map(lost.map((row) => [row.bookId, row._count._all]))

  return books.map((book) => ({
    id: book.id,
    title: book.title,
    author: book.author,
    isbn: book.isbn,
    category: book.category,
    shelfLocation: book.shelfLocation,
    totalCopies: book.totalCopies,
    available: Math.max(0, book.totalCopies - (onLoan.get(book.id) ?? 0) - (lostCount.get(book.id) ?? 0)),
  }))
}

function isbnVariants(q: string) {
  const compact = q.replace(/[\s-]/g, '')
  return compact && compact !== q ? [q, compact] : [q]
}

/** Search catalog titles for issuing a loan. Empty query returns nothing. */
export async function GET(request: NextRequest) {
  try {
    const guard = await requireResourceAdmin()
    if (!guard.ok) return guard.response
    const { schoolId } = guard.ctx

    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')?.trim() || ''
    const q = searchParams.get('q')?.trim() || ''

    if (id) {
      const book = await prisma.book.findFirst({
        where: { id, schoolId },
        select: {
          id: true,
          title: true,
          author: true,
          isbn: true,
          category: true,
          shelfLocation: true,
          totalCopies: true,
        },
      })
      if (!book) return NextResponse.json({ error: 'Book not found' }, { status: 404 })
      const [hit] = await withAvailability(schoolId, [book])
      return NextResponse.json({ books: hit ? [hit] : [] })
    }

    if (!q) return NextResponse.json({ books: [] })

    const isbnNeedles = isbnVariants(q)
    const compact = q.replace(/[\s-]/g, '')
    let isbnIds: string[] = []
    if (compact.length >= 3) {
      const like = `%${compact.replace(/[%_\\]/g, '\\$&')}%`
      const rows = await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM books
        WHERE school_id = ${schoolId}
          AND REPLACE(REPLACE(COALESCE(isbn, ''), '-', ''), ' ', '') ILIKE ${like}
        LIMIT 20
      `
      isbnIds = rows.map((row) => row.id)
    }

    const books = await prisma.book.findMany({
      where: {
        schoolId,
        OR: [
          { title: { contains: q, mode: 'insensitive' } },
          { author: { contains: q, mode: 'insensitive' } },
          { category: { contains: q, mode: 'insensitive' } },
          { publisher: { contains: q, mode: 'insensitive' } },
          { shelfLocation: { contains: q, mode: 'insensitive' } },
          ...isbnNeedles.map((needle) => ({ isbn: { contains: needle, mode: 'insensitive' as const } })),
          ...(isbnIds.length ? [{ id: { in: isbnIds } }] : []),
        ],
      },
      select: {
        id: true,
        title: true,
        author: true,
        isbn: true,
        category: true,
        shelfLocation: true,
        totalCopies: true,
      },
      orderBy: [{ title: 'asc' }],
      take: 20,
    })

    const hits = await withAvailability(schoolId, books)
    const needle = q.toLowerCase()
    const compactNeedle = compact.toLowerCase()
    hits.sort((a, b) => {
      const score = (book: BookHit) => {
        const isbn = (book.isbn || '').replace(/[\s-]/g, '').toLowerCase()
        if (isbn && (isbn === compactNeedle || isbn === needle)) return 0
        if (book.title.toLowerCase().startsWith(needle)) return 1
        if (isbn.includes(compactNeedle) && compactNeedle.length >= 4) return 2
        return 3
      }
      return score(a) - score(b) || a.title.localeCompare(b.title)
    })

    return NextResponse.json({ books: hits.slice(0, 12) })
  } catch (error) {
    console.error('Error searching books:', error)
    return NextResponse.json({ error: 'Failed to search books' }, { status: 500 })
  }
}
