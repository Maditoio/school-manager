export type StockHealth = 'HEALTHY' | 'LOW' | 'OUT'

export function stockHealth(quantity: number, reorderLevel: number): StockHealth {
  if (quantity <= 0) return 'OUT'
  if (quantity <= reorderLevel) return 'LOW'
  return 'HEALTHY'
}
