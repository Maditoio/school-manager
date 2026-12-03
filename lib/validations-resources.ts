import { z } from 'zod'

const optionalText = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((value) => (value ? value : null))

const optionalDate = z
  .string()
  .trim()
  .optional()
  .nullable()
  .refine((value) => !value || !Number.isNaN(new Date(value).getTime()), { message: 'Invalid date' })
  .transform((value) => (value ? value : null))

// ── Assets ────────────────────────────────────────────────────────────

export const ASSET_CATEGORIES = [
  'ELECTRONICS',
  'LAB_EQUIPMENT',
  'APPLIANCE',
  'VEHICLE',
  'FURNITURE',
  'SPORTS_EQUIPMENT',
  'OTHER',
] as const

export const ASSET_STATUSES = ['IN_USE', 'MAINTENANCE', 'RETIRED'] as const

export const assetSchema = z.object({
  assetTag: z.string().trim().max(40).optional().nullable(),
  name: z.string().trim().min(1, 'Asset name is required').max(160),
  category: z.enum(ASSET_CATEGORIES),
  location: optionalText,
  purchaseDate: optionalDate,
  cost: z.coerce.number().min(0, 'Cost cannot be negative').default(0),
  status: z.enum(ASSET_STATUSES).default('IN_USE'),
  serialNumber: optionalText,
  supplier: optionalText,
  notes: optionalText,
})

// ── Stock ─────────────────────────────────────────────────────────────

export const STOCK_CATEGORIES = [
  'STATIONERY',
  'CLEANING',
  'OFFICE_PRINTING',
  'KITCHEN',
  'LAB_SUPPLIES',
  'MAINTENANCE',
  'OTHER',
] as const

export const stockItemSchema = z.object({
  name: z.string().trim().min(1, 'Item name is required').max(160),
  category: z.enum(STOCK_CATEGORIES),
  unit: z.string().trim().min(1).max(30).default('unit'),
  quantity: z.coerce.number().min(0, 'Quantity cannot be negative').default(0),
  reorderLevel: z.coerce.number().min(0, 'Reorder level cannot be negative').default(0),
  unitCost: z
    .union([z.null(), z.literal(''), z.coerce.number().min(0)])
    .optional()
    .transform((value) => (typeof value === 'number' ? value : null)),
  supplier: optionalText,
  notes: optionalText,
})

/** Editing an item never changes quantity directly — use movements for that. */
export const stockItemUpdateSchema = stockItemSchema.omit({ quantity: true })

export const stockMovementSchema = z.object({
  type: z.enum(['IN', 'OUT', 'ADJUSTMENT']),
  /** IN/OUT: positive amount to add/remove. ADJUSTMENT: the new counted quantity. */
  quantity: z.coerce.number().min(0, 'Quantity cannot be negative'),
  note: optionalText,
})

// ── Books ─────────────────────────────────────────────────────────────

export const bookSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200),
  author: optionalText,
  isbn: optionalText,
  category: optionalText,
  publisher: optionalText,
  publicationYear: z
    .union([z.null(), z.literal(''), z.coerce.number().int().min(1000).max(2100)])
    .optional()
    .transform((value) => (typeof value === 'number' ? value : null)),
  shelfLocation: optionalText,
  totalCopies: z.coerce.number().int().min(1, 'At least 1 copy is required').max(10000).default(1),
  notes: optionalText,
})

export const issueLoanSchema = z
  .object({
    bookId: z.string().uuid('Invalid book'),
    borrowerType: z.enum(['STUDENT', 'TEACHER']),
    studentId: z.string().uuid().optional().nullable(),
    teacherId: z.string().uuid().optional().nullable(),
    dueDate: z.string().min(1, 'Due date is required'),
    notes: optionalText,
  })
  .superRefine((data, ctx) => {
    if (Number.isNaN(new Date(data.dueDate).getTime())) {
      ctx.addIssue({ code: 'custom', path: ['dueDate'], message: 'Invalid due date' })
    }
    if (data.borrowerType === 'STUDENT' && !data.studentId) {
      ctx.addIssue({ code: 'custom', path: ['studentId'], message: 'Select a student' })
    }
    if (data.borrowerType === 'TEACHER' && !data.teacherId) {
      ctx.addIssue({ code: 'custom', path: ['teacherId'], message: 'Select a teacher' })
    }
  })

export const returnLoanSchema = z.object({
  outcome: z.enum(['RETURNED', 'LOST']).default('RETURNED'),
  notes: optionalText,
})
