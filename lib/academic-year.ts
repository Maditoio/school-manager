import { prisma } from '@/lib/prisma'

/** Current academic year for a school (from is_current year, else current term's year). */
export async function getCurrentAcademicYearForSchool(schoolId: string): Promise<{
  id: string
  year: number
  name: string
} | null> {
  const currentYear = await prisma.academic_years.findFirst({
    where: { school_id: schoolId, is_current: true },
    select: { id: true, year: true, name: true },
  })
  if (currentYear) return currentYear

  const currentTerm = await prisma.terms.findFirst({
    where: { school_id: schoolId, is_current: true },
    select: {
      academic_years: { select: { id: true, year: true, name: true } },
    },
    orderBy: { created_at: 'desc' },
  })

  return currentTerm?.academic_years ?? null
}
