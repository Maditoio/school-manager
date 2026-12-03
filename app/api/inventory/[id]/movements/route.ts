import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { stockMovementSchema } from '@/lib/validations-resources'
import { personName, requireResourceAdmin, validationError } from '@/lib/resources-api'
import { stockHealth } from '@/lib/stock'

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const guard = await requireResourceAdmin()
    if (!guard.ok) return guard.response
    const { schoolId, schoolName } = guard.ctx
    const { id } = await params

    const item = await prisma.stockItem.findFirst({ where: { id, schoolId } })
    if (!item) return NextResponse.json({ error: 'Item not found' }, { status: 404 })

    const movements = await prisma.stockMovement.findMany({
      where: { itemId: id, schoolId },
      include: { actor: { select: { firstName: true, lastName: true, email: true } } },
      orderBy: { createdAt: 'desc' },
    })

    return NextResponse.json({
      item: { ...item, health: stockHealth(item.quantity, item.reorderLevel) },
      schoolName,
      movements: movements.map((m) => ({
        id: m.id,
        type: m.type,
        quantityChange: m.quantityChange,
        balanceAfter: m.balanceAfter,
        note: m.note,
        createdAt: m.createdAt,
        actorName: personName(m.actor) || 'System',
      })),
    })
  } catch (error) {
    console.error('Error fetching stock movements:', error)
    return NextResponse.json({ error: 'Failed to fetch stock history' }, { status: 500 })
  }
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const guard = await requireResourceAdmin()
    if (!guard.ok) return guard.response
    const { schoolId, userId } = guard.ctx
    const { id } = await params

    const parsed = stockMovementSchema.safeParse(await request.json())
    if (!parsed.success) return validationError(parsed.error.issues)
    const { type, quantity, note } = parsed.data

    if ((type === 'IN' || type === 'OUT') && quantity <= 0) {
      return NextResponse.json({ error: 'Quantity must be greater than 0' }, { status: 400 })
    }

    const result = await prisma.$transaction(async (tx) => {
      const item = await tx.stockItem.findFirst({ where: { id, schoolId } })
      if (!item) return { error: 'Item not found', status: 404 as const }

      let change: number
      if (type === 'IN') change = quantity
      else if (type === 'OUT') change = -quantity
      else change = quantity - item.quantity

      const balance = Math.round((item.quantity + change) * 1000) / 1000
      if (balance < 0) {
        return { error: `Not enough stock. Only ${item.quantity} ${item.unit} available.`, status: 400 as const }
      }
      if (type === 'ADJUSTMENT' && change === 0) {
        return { error: 'The counted quantity matches the current stock.', status: 400 as const }
      }

      const updated = await tx.stockItem.update({ where: { id }, data: { quantity: balance } })
      await tx.stockMovement.create({
        data: {
          schoolId,
          itemId: id,
          type,
          quantityChange: Math.round(change * 1000) / 1000,
          balanceAfter: balance,
          note,
          actorId: userId,
        },
      })
      return { item: updated }
    })

    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status })
    }

    return NextResponse.json({
      item: { ...result.item, health: stockHealth(result.item.quantity, result.item.reorderLevel) },
    })
  } catch (error) {
    console.error('Error recording stock movement:', error)
    return NextResponse.json({ error: 'Failed to record stock movement' }, { status: 500 })
  }
}
