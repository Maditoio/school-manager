import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { assetSchema } from '@/lib/validations-resources'
import { requireResourceAdmin, validationError, writeResourceAudit } from '@/lib/resources-api'

const TAG_PREFIX = 'AST-'

async function nextAssetTag(schoolId: string): Promise<string> {
  const tags = await prisma.asset.findMany({
    where: { schoolId, assetTag: { startsWith: TAG_PREFIX } },
    select: { assetTag: true },
  })
  let max = 0
  for (const { assetTag } of tags) {
    const match = /^AST-(\d+)$/.exec(assetTag)
    if (match) max = Math.max(max, parseInt(match[1], 10))
  }
  return `${TAG_PREFIX}${String(max + 1).padStart(4, '0')}`
}

export async function GET() {
  try {
    const guard = await requireResourceAdmin()
    if (!guard.ok) return guard.response
    const { schoolId, schoolName } = guard.ctx

    const assets = await prisma.asset.findMany({
      where: { schoolId },
      orderBy: [{ createdAt: 'desc' }],
    })

    const summary = {
      total: assets.length,
      inUse: assets.filter((a) => a.status === 'IN_USE').length,
      maintenance: assets.filter((a) => a.status === 'MAINTENANCE').length,
      retired: assets.filter((a) => a.status === 'RETIRED').length,
      totalValue: assets.filter((a) => a.status !== 'RETIRED').reduce((sum, a) => sum + a.cost, 0),
    }

    return NextResponse.json({ assets, summary, schoolName })
  } catch (error) {
    console.error('Error fetching assets:', error)
    return NextResponse.json({ error: 'Failed to fetch assets' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const guard = await requireResourceAdmin()
    if (!guard.ok) return guard.response
    const { schoolId, userId } = guard.ctx

    const parsed = assetSchema.safeParse(await request.json())
    if (!parsed.success) return validationError(parsed.error.issues)
    const payload = parsed.data

    const manualTag = payload.assetTag?.trim() || null

    if (manualTag) {
      const clash = await prisma.asset.findUnique({
        where: { schoolId_assetTag: { schoolId, assetTag: manualTag } },
        select: { id: true },
      })
      if (clash) {
        return NextResponse.json({ error: `Asset tag ${manualTag} is already in use` }, { status: 409 })
      }
    }

    for (let attempt = 0; attempt < 5; attempt++) {
      const assetTag = manualTag ?? (await nextAssetTag(schoolId))
      try {
        const asset = await prisma.asset.create({
          data: {
            schoolId,
            assetTag,
            name: payload.name,
            category: payload.category,
            location: payload.location,
            purchaseDate: payload.purchaseDate ? new Date(payload.purchaseDate) : null,
            cost: payload.cost,
            status: payload.status,
            serialNumber: payload.serialNumber,
            supplier: payload.supplier,
            notes: payload.notes,
            createdById: userId,
            updatedById: userId,
          },
        })

        await writeResourceAudit({
          schoolId,
          actorId: userId,
          resourceType: 'asset',
          resourceId: asset.id,
          action: 'create',
          summary: `Asset ${asset.assetTag} (${asset.name}) added`,
          metadata: { status: asset.status, category: asset.category, cost: asset.cost },
        })

        return NextResponse.json({ asset }, { status: 201 })
      } catch (error) {
        const isTagClash =
          error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002' && !manualTag
        if (!isTagClash) throw error
      }
    }

    return NextResponse.json({ error: 'Could not generate a unique asset tag' }, { status: 500 })
  } catch (error) {
    console.error('Error creating asset:', error)
    return NextResponse.json({ error: 'Failed to create asset' }, { status: 500 })
  }
}
