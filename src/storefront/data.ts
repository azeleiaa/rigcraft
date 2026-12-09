export type ProductSpec = [string, string]

export interface ProductBenchmark {
  game: string
  fps: number
  max: number
}

export interface StoreProduct {
  slug: string
  name: string
  category: string
  price: number
  description: string
  image: string
  status: 'Tersedia' | 'Habis'
  featured?: string
  /** true = berasal dari database dan bisa diproses checkout (termasuk _id slug). */
  orderable?: boolean
  specs?: ProductSpec[]
  benchmarks?: ProductBenchmark[]
}

export const categoryLinks = [
  { title: 'Processor', icon: 'cpu' },
  { title: 'VGA', icon: 'gpu' },
  { title: 'RAM', icon: 'ram' },
  { title: 'Storage', icon: 'storage' },
  { title: 'Motherboard', icon: 'board' },
  { title: 'Power Supply', icon: 'power' },
  { title: 'Casing', icon: 'case' },
]

export function formatRupiah(value: number) {
  return `Rp ${new Intl.NumberFormat('id-ID').format(value)}`
}
