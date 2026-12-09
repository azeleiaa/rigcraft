export function parseNumber(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return parseNumber(record.value ?? record.total ?? record.amount ?? record.count)
  }
  const digits = String(value ?? '').replace(/[^\d-]/g, '')
  return digits ? Number(digits) || 0 : 0
}

export function formatDate(value: unknown): string {
  if (!value) return '-'
  const date = new Date(String(value))
  if (Number.isNaN(date.getTime())) return String(value)
  return date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
}

export interface OrderView {
  id: string
  number: string
  customer: string
  product: string
  date: string
  total: number
  status: string
  proof: string
  assemblyService: boolean
}

export function moneyToNumber(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw
  const digits = String(raw ?? '').replace(/[^0-9]/g, '')
  return digits ? Number(digits) : 0
}

// Membaca pesanan dari backend dengan beberapa kemungkinan nama field
export function orderView(o: any): OrderView {
  const id = String(o._id ?? o.id ?? '')
  const items: any[] = Array.isArray(o.items) ? o.items : []
  const names = items
    .map((item) => String(item?.name ?? item?.productName ?? item?.product?.name ?? ''))
    .filter(Boolean)
  const directProduct = typeof o.product === 'string' ? o.product : ''
  const product =
    names.length === 0
      ? directProduct || (items.length ? `${items.length} item` : '-')
      : names.length === 1
        ? names[0]
        : `${names[0]} +${names.length - 1} lainnya`
  const directCustomer = typeof o.customer === 'string' ? o.customer : ''
  const assemblyService = Boolean(o.assemblyService ?? o.assembly_service)
  const productWithService = assemblyService ? `${product} • Jasa Rakit` : product

  // Backend mengirim total sebagai string "Rp ..." dan id sebagai orderNumber
  const number = String(o.orderNumber ?? o.order_number ?? o.number ?? id)
  return {
    id,
    number,
    customer: String(o.customerName ?? o.customer_name ?? o.user?.name ?? directCustomer ?? o.customer?.name ?? '-'),
    product: productWithService,
    date: formatDate(o.created_at ?? o.createdAt ?? o.date),
    total: moneyToNumber(o.totalAmount ?? o.total_amount ?? o.total ?? 0),
    status: String(o.status ?? '-'),
    proof: typeof o.paymentProof === 'string' ? o.paymentProof : '',
    assemblyService,
  }
}
