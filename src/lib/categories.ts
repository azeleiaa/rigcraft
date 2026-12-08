export interface SparepartCategoryGroup {
  key: string
  label: string
  tileLabel: string
  icon: string
  aliases: string[]
}

export const SPAREPART_CATEGORY_GROUPS: SparepartCategoryGroup[] = [
  { key: 'cpu', label: 'CPU (Processor)', tileLabel: 'Processor', icon: 'cpu', aliases: ['cpu', 'processor'] },
  { key: 'gpu', label: 'GPU (VGA Card)', tileLabel: 'VGA', icon: 'gpu', aliases: ['gpu', 'vga', 'graphic'] },
  { key: 'motherboard', label: 'Motherboard', tileLabel: 'Motherboard', icon: 'board', aliases: ['motherboard', 'mobo', 'mainboard'] },
  { key: 'ram', label: 'RAM (Memory)', tileLabel: 'RAM', icon: 'ram', aliases: ['ram', 'memory'] },
  { key: 'storage', label: 'SSD & HDD Storage', tileLabel: 'Storage', icon: 'storage', aliases: ['ssd', 'hdd', 'storage', 'nvme'] },
  { key: 'psu', label: 'Power Supply (PSU)', tileLabel: 'Power Supply', icon: 'power', aliases: ['psu', 'power', 'power supply'] },
  { key: 'cooling', label: 'Cooling', tileLabel: 'Cooling', icon: 'spark', aliases: ['cooling', 'cooler', 'fan'] },
  { key: 'casing', label: 'Casing', tileLabel: 'Casing', icon: 'case', aliases: ['casing', 'case'] },
]

export const PREBUILT_CATEGORIES = ['Gaming PC', 'Workstation', 'Office PC', 'Creator PC']

export const SPAREPART_ADMIN_CATEGORIES = ['CPU', 'Motherboard', 'RAM', 'GPU', 'SSD', 'PSU', 'Cooling', 'Casing']

function normalize(value: string) {
  return value.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ')
}

export function resolveCategoryKey(value?: string | null): string | null {
  if (!value) return null
  const normalized = normalize(value)
  if (!normalized) return null

  const group = SPAREPART_CATEGORY_GROUPS.find(
    (item) =>
      item.key === normalized ||
      normalize(item.label) === normalized ||
      normalize(item.tileLabel) === normalized ||
      item.aliases.includes(normalized),
  )
  return group?.key ?? null
}

export function productMatchesCategory(category: string | null | undefined, value: string | null | undefined): boolean {
  const group = SPAREPART_CATEGORY_GROUPS.find((item) => item.key === resolveCategoryKey(value))
  if (!group) return true
  const normalizedCategory = normalize(String(category ?? ''))
  return group.aliases.some((alias) => normalizedCategory.includes(alias))
}

export function categoryParamFor(category: string | null | undefined): string {
  return resolveCategoryKey(category) ?? String(category ?? '').trim().toLowerCase()
}
