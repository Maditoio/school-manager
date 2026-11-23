import { Prisma, PrismaClient } from '@prisma/client'
import { prisma } from '@/lib/prisma'

export const UNASSIGNED_CLASS_NAME = 'Unassigned'

type DbClient = PrismaClient | Prisma.TransactionClient

/**
 * Finds or creates the single persistent "Unassigned" classroom for a school.
 * Classes are year-independent — unique on schoolId + name only.
 */
export async function getOrCreateUnassignedClass(
  schoolId: string,
  client: DbClient = prisma
): Promise<{ id: string; schoolId: string; name: string }> {
  return client.class.upsert({
    where: {
      schoolId_name: {
        schoolId,
        name: UNASSIGNED_CLASS_NAME,
      },
    },
    create: {
      schoolId,
      name: UNASSIGNED_CLASS_NAME,
      grade: 'Unassigned',
    },
    update: {},
    select: { id: true, schoolId: true, name: true },
  })
}
