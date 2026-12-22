import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { builderApi, productsApi, type BuilderResult, type ProductFacets } from '../../lib/api'
import { resolveCategoryKey } from '../../lib/categories'
import { mapProduct, type MappedProduct } from '../../lib/productMapper'
import { cachedRequest } from '../../lib/productCache'
import { formatRupiah } from '../../storefront/data'
import { useStoreCart } from '../../storefront/StorefrontLayout'
import { StoreBreadcrumb, StoreIcon } from '../../storefront/StorefrontUI'
import { BuilderSkeleton } from '../../components/Skeleton'

// categoryKey = kunci kategori terpusat dari src/lib/categories.ts
const slots: Array<{ id: string; label: string; categoryKey: string; optional?: boolean }> = [
  { id: 'motherboard', label: 'Motherboard', categoryKey: 'motherboard' },
  { id: 'processor', label: 'Processor (CPU)', categoryKey: 'cpu' },
  { id: 'ram', label: 'RAM (Memory)', categoryKey: 'ram' },
  { id: 'gpu', label: 'Kartu Grafis (VGA)', categoryKey: 'gpu' },
  { id: 'storage', label: 'Penyimpanan (SSD/HDD)', categoryKey: 'storage' },
  { id: 'psu', label: 'Power Supply (PSU)', categoryKey: 'psu' },
  { id: 'cooling', label: 'CPU Cooler', categoryKey: 'cooling' },
  { id: 'casefan', label: 'Case Fan (opsional)', categoryKey: 'cooling', optional: true },
  { id: 'case', label: 'Casing', categoryKey: 'casing' },
]

// Komponen yang dikirim ke /builder/validate
const CORE_IDS = ['processor', 'motherboard', 'ram', 'gpu', 'psu']

function iconFor(slotId: string) {
  if (slotId === 'processor') return 'cpu' as const
  if (slotId === 'gpu') return 'gpu' as const
  if (slotId === 'psu') return 'power' as const
  if (slotId === 'storage') return 'storage' as const
  if (slotId === 'ram') return 'ram' as const
  if (slotId === 'casefan') return 'spark' as const
  if (slotId === 'case') return 'case' as const
  return 'board' as const
}

/** Case fan (fan casing/lampu casing) dipisah dari CPU cooler. */
function isCaseFanProduct(product: MappedProduct) {
  const name = String(product.raw?.name ?? product.name ?? '').toUpperCase()
  return /(FAN\s*CASING|CASING\s*FAN|CASE\s*FAN|FAN\s*CASE|CASING\s*LAMPU|CASE\s*LAMPU|LAMPU\s*CASING)/.test(name)
}

function QuantityStepper({
  value,
  max,
  label,
  onChange,
}: {
  value: number
  max: number
  label: string
  onChange: (next: number) => void
}) {
  return (
    <div
      className="sf-cooling-quantity"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        marginTop: '8px',
      }}
    >
      <button
        type="button"
        aria-label={`Kurangi jumlah ${label}`}
        disabled={value <= 1}
        onClick={() => onChange(Math.max(1, value - 1))}
        style={{
          width: '30px',
          height: '30px',
          border: '1px solid var(--sf-border, #444)',
          borderRadius: '4px',
          cursor: value <= 1 ? 'not-allowed' : 'pointer',
          opacity: value <= 1 ? 0.5 : 1,
        }}
      >
        −
      </button>

      <strong aria-live="polite" style={{ minWidth: '20px', textAlign: 'center' }}>
        {value}
      </strong>

      <button
        type="button"
        aria-label={`Tambah jumlah ${label}`}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
        style={{
          width: '30px',
          height: '30px',
          border: '1px solid var(--sf-border, #444)',
          borderRadius: '4px',
          cursor: value >= max ? 'not-allowed' : 'pointer',
          opacity: value >= max ? 0.5 : 1,
        }}
      >
        +
      </button>
    </div>
  )
}

function specOf(product?: MappedProduct): Record<string, any> {
  return (product?.raw?.specs ?? {}) as Record<string, any>
}

function specLine(product: MappedProduct) {
  const specs = specOf(product)
  const parts: string[] = []
  if (specs.socket) parts.push(String(specs.socket))
  if (specs.ramType) parts.push(String(specs.ramType))
  if (specs.powerWattage) parts.push(`${specs.powerWattage}W`)
  return parts.length ? parts.join(' · ') : product.brand
}

/**
 * Nama bersih untuk orang awam: buang kode distributor dalam kurung,
 * kata generik depan (PROCESSOR/MOTHERBOARD/RAM/VGA/...), catatan
 * "HARUS PASANG VGA", dan rapikan spasi. Contoh:
 * "PROCESSOR AMD RYZEN 5 5500GT BOX INCLUDE FAN" -> "AMD Ryzen 5 5500GT"
 * "RAM TEAM GAMING T-FORCE DDR5 XTREEM 32GB (2x16GB) 7600 CL36 Black (FFXD...)"
 *   -> "Team Gaming T-Force DDR5 32GB 7600"
 */
export function cleanDisplayName(raw: string, category: string): string {
  let name = String(raw ?? '')
  // Buang semua blok dalam kurung (kode distributor/SKU)
  name = name.replace(/\s*\([^)]*\)\s*/g, ' ').trim()
  // Buang kata generik di depan sesuai kategori
  const generic: Record<string, string[]> = {
    processor: ['PROCESSOR', 'PROC', 'CPU'],
    motherboard: ['MOTHERBOARD', 'MOBO', 'MAINBOARD'],
    ram: ['RAM', 'MEMORY'],
    gpu: ['VGA', 'GPU', 'GRAPHIC CARD'],
    storage: ['SSD', 'HDD', 'HARDDISK', 'HARDISK'],
    psu: ['POWER SUPPLY', 'POWER SUPLY', 'PSU'],
    cooling: ['CPU COOLER', 'COOLER', 'FAN'],
    casing: ['CASING', 'CASE', 'CABINET'],
  }
  const cat = category.toLowerCase()
  const slot = Object.entries({
    processor: ['cpu', 'processor'],
    motherboard: ['motherboard', 'mobo'],
    ram: ['ram', 'memory'],
    gpu: ['gpu', 'vga'],
    storage: ['ssd', 'hdd', 'storage'],
    psu: ['psu', 'power'],
    cooling: ['cooling', 'cooler'],
    case: ['casing', 'case'],
  }).find(([, keys]) => keys.some((k) => cat.includes(k)))?.[0]

  // RAM: rumuskan ulang sebagai "Brand Seri DDR Kapasitas Speed"
  // ("RAM ADATA DDR4 XPG GAMMIX D35 32GB (2x16GB) PC4-25600 speed 3200Mhz AX4U... BLACK"
  //  -> "ADATA XPG GamMIX D35 DDR4 32GB 3200")
  if (slot === 'ram') {
    const short = shortenRamName(name)
    if (short) return short
  }

  // SSD/HDD: rumuskan ulang sebagai "Brand Seri Kapasitas NVMe/SATA Gen"
  // ("SSD VISIPRO VAULT 128GB SATA III 2.5 UP TO 560MB/S SDVPSA25T..." -> "Visipro Vault 128GB SATA")
  if (slot === 'storage') {
    const short = shortenStorageName(name)
    if (short) return titleCase(short)
  }

  for (const word of generic[slot ?? ''] ?? []) {
    const re = new RegExp(`^${word}\\s+`, 'i')
    name = name.replace(re, '')
  }
  // Buang catatan toko yang membingungkan awam
  name = name
    .replace(/\bHARUS\s+PASANG\s+VGA\b/gi, '')
    .replace(/\bTANPA\s+FAN\b/gi, '')
    .replace(/\bINCLUDE\s+FAN\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()

  return titleCase(name)
}

/** "RAM ADATA DDR4 XPG SPECTRIX D35G 32GB (2x8GB) RGB speed 3200MHz PC4-25600 BLACK" -> "ADATA XPG Spectrix D35G DDR4 32GB 3200" */
function shortenRamName(raw: string): string | null {
  const upper = raw.toUpperCase()
  const ddr = upper.match(/DDR\s?([345])/)?.[1]
  if (!ddr) return null
  // Kapasitas: pola "32GB" yang BUKAN bagian kode SKU (SKU menempel huruf, mis. TPD48G3200)
  const capMatch = raw.match(/(?:^|\s)(\d+)\s?GB\b/i)
  const speedMatch = raw.match(/(\d{4})\s?(?:MHZ|MT\/S)/i)
  // Ambil brand + seri. "Gaming" dipertahankan sbg bagian seri (T-Force Gaming);
  // "PC" dibuang (redundan dgn speed). Token SKU menempel dibuang via pola huruf+angka.
  const skip = new Set(['RAM', 'MEMORY', 'DDR3', 'DDR4', 'DDR5', 'RGB', 'BLACK', 'WHITE', 'GREY', 'GRAY', 'BLUE', 'RED', 'GREEN', 'HEATSINK', 'LOW', 'PROFILE', 'PENDINGIN', 'SPEED', 'CLASSIC', 'EXPERT', 'KIT', 'READY', 'INTEL', 'AMD'])
  const tokens = raw
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  const kept: string[] = []
  for (const token of tokens) {
    const t = token.toUpperCase().replace(/[^A-Z0-9/]/g, '')
    if (/^\d+(GB|MHZ|MT)$/.test(t) || /^\d{4}(MHZ|MT)$/.test(t)) continue
    if (/^PC\d+$/.test(t)) continue // PC3200 / PC6000 -> diwakili speed
    if (/^MT\/S$/i.test(token)) continue
    if (/^PC\d+MHZ$/i.test(t)) continue
    if (skip.has(t)) continue
    if (/^(CL\d+|PC\d+|XMP|EXPO)$/.test(t)) continue
    if (/^\d+(X\d+GB|GB)$/.test(t)) continue
    if (/^\d+$/.test(t) && token.length >= 4) continue // angka SKU
    if (/^[A-Z0-9/]{12,}$/.test(t)) continue // SKU panjang menempel
    if (/^(1\.\dV)$/.test(t)) continue
    if (/^[A-Z]+\d+[A-Z0-9/.\-]+\d[A-Z0-9/.-]*$/.test(t) && t.length > 9) continue // SKU menempel
    if (/^[A-Z]*\d+[A-Z]*\d+[A-Z0-9/.-]*$/.test(t) && /[A-Z]{4,}/.test(t) && t.length > 10) continue // SKU alfanumerik
    kept.push(token)
    if (kept.length >= 7) break
  }
  // Brand = token pertama, seri = token berikut (buang warna & sisa teknis)
  const brand = kept[0] ?? ''
  const series: string[] = []
  for (const token of kept.slice(1)) {
    const t = token.toUpperCase()
    if (/^(BLACK|WHITE|GREY|GRAY)$/.test(t)) continue
    if (/^(PC|KIT)$/.test(t)) continue
    if (/^(READY|XMP|EXPO|RGB)$/.test(t)) continue
    if (/^\d/.test(t) && !/[A-Z]{2,}/.test(t)) continue
    series.push(token)
    if (series.length >= 3) break
  }
  const cap = capMatch ? `${capMatch[1]}GB` : ''
  const speed = speedMatch ? speedMatch[1] : ''
  const parts = [brand, ...series.slice(0, 2), `DDR${ddr}`, cap, speed].filter(Boolean)
  if (parts.length < 3) return null
  return titleCase(parts.join(' '))
}

/** "SSD VISIPRO VAULT 128GB SATA M.2 SDVPM226..." -> "Visipro Vault 128GB SATA M.2"
 *  "SSD LEXAR 1TB NM610 PRO M.2 2280 NVMe PCIe Gen3x4 3300MB/s LNM610..." -> "Lexar NM610 Pro 1TB NVMe Gen3" */
function shortenStorageName(raw: string): string | null {
  const upper = raw.toUpperCase()
  // Kapasitas: "128GB"/"1TB" yang berdiri sendiri (BUKAN bagian SKU menempel)
  const capMatch = raw.match(/(?:^|\s)(\d+(?:[.,]\d+)?)\s?(GB|TB)\b/i)
  if (!capMatch) return null
  const gen = upper.match(/GEN\s?([345])/)?.[1] ?? upper.match(/PCIE\s*([345])\.0/)?.[1] ?? ''
  const iface = upper.includes('NVME') ? 'NVMe' : (upper.includes('SATA') ? 'SATA' : '')
  const stopWords = new Set(['SSD', 'HDD', 'HARDDISK', 'HARDISK', 'M.2', '2280', '2230', '2242', '22110', '2.5', '3.5', 'SATA', 'NVME', 'PCIE', 'BLACK', 'WHITE', 'GREY', 'GRAY', 'BLUE', 'RED', 'WITH', 'HEATSINK', 'READ', 'WRITE', 'UP', 'TO', 'VALUE', 'III', 'X4', 'X2', 'LOW', 'PROFILE', 'PENDINGIN', '3D', 'NAND', 'GRAPHENE', 'SATA6GB/S', '6GB/S'])
  const tokens = raw
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  const kept: string[] = []
  for (const token of tokens) {
    const t = token.toUpperCase().replace(/[^A-Z0-9/.]/g, '')
    if (/^\d+(\.\d+)?(GB|TB)$/.test(t)) continue
    if (/^\d{3,5}MB\/S$/.test(t)) continue       // 3300MB/s, 560MB/S
    if (/^\d+(,\d+)?\/\d+(,\d+)?$/.test(t)) continue // 7,250/6,900
    if (/^GEN\d/.test(t)) continue
    if (/^PCIE/i.test(t)) continue
    if (stopWords.has(t)) continue
    if (/^[\dX/.,"]+$/.test(t)) continue           // angka/dimensi murni
    if (/^[A-Z]+\d+[A-Z0-9/.-]+\d[A-Z0-9/.-]*$/.test(t) && t.length > 8) continue // SKU menempel
    if (/^[A-Z0-9/.-]{12,}$/.test(t)) continue    // SKU panjang
    kept.push(token)
    if (kept.length >= 6) break
  }
  // Brand = token pertama, seri = token bermakna berikut (buang kata pengisi)
  const filler = new Set(['NAN', 'NAND', 'WITH', 'AND', 'THE', 'FOR', 'UP', 'TO'])
  const brand = kept[0] ?? ''
  const series: string[] = []
  for (const token of kept.slice(1)) {
    const t = token.toUpperCase()
    if (filler.has(t)) continue
    if (/^\d/.test(t) && !/[A-Z]{2,}/.test(t)) continue
    series.push(token)
    if (series.length >= 3) break
  }
  const cap = capMatch ? `${capMatch[1].replace(',', '.')} ${capMatch[2].toUpperCase()}` : ''
  const tail = [iface, gen ? `Gen${gen}` : ''].filter(Boolean).join(' ')
  const parts = [brand, ...series.slice(0, 2), cap, tail].filter(Boolean)
  if (parts.length < 3) return null
  return parts.join(' ')
}

/** Title Case + caps resmi istilah teknis & brand */
function titleCase(raw: string): string {
  let name = raw.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase())
    const keep: Record<string, string> = {
      Xpg: 'XPG', Gammix: 'GamMIX', Spectrix: 'Spectrix',
      Vengeance: 'Vengeance', Lpx: 'LPX', Ripjaws: 'Ripjaws', Trident: 'Trident',
      Tforce: 'T-Force', Delta: 'Delta', Vulcan: 'Vulcan', Elite: 'Elite',
      Gb: 'GB', Mhz: 'MHz', Mt: 'MT', Cl: 'CL', Pc: 'PC', Sodimm: 'SODIMM',
    }
  name = name.split(' ').map((w) => keep[w] ?? w).join(' ')
  return name
}

/** Ringkasan ramah-awam untuk kartu Builder: kapasitas + kecepatan + tipe. */
function friendlySpec(product: MappedProduct): string {
  const specs = specOf(product)
  const name = String(product.name ?? '')
  const cat = String(product.category ?? '').toLowerCase()
  const pick = (re: RegExp) => (name.match(re)?.[0] ?? '').toUpperCase()
  if (cat.includes('ram') || cat.includes('memory')) {
    const cap = pick(/\d+\s?GB/i)
    const speed = pick(/\d{4}\s?MT\/S/i) || pick(/\d{4}\s?MHZ/i)
    const type = String(specs.ramType ?? pick(/DDR\d/i) ?? '')
    return [cap, type, speed].filter(Boolean).join(' · ') || specLine(product)
  }
  if (cat.includes('cpu') || cat.includes('processor')) {
    const model = name.match(/(Ryzen\s+\d+\s+\S+|Core\s+(?:Ultra\s+)?[a-z]?\d+\S*)/i)?.[0]
    const tail = [specs.socket ? String(specs.socket) : ''].filter(Boolean).join(' · ')
    return [model, tail].filter(Boolean).join(' · ') || specLine(product)
  }
  return specLine(product)
}

function mismatch(a?: unknown, b?: unknown) {
  if (!a || !b) return false
  return String(a).trim().toLowerCase() !== String(b).trim().toLowerCase()
}

// Petunjuk visual saja ("TIDAK COCOK"); keputusan akhir tetap dari server
function hintIncompatible(slotId: string, item: MappedProduct, picked: Record<string, MappedProduct | undefined>) {
  const specs = specOf(item)
  if (slotId === 'processor') return mismatch(specs.socket, specOf(picked.motherboard).socket)
  if (slotId === 'motherboard') {
    return mismatch(specs.socket, specOf(picked.processor).socket) || mismatch(specs.ramType, specOf(picked.ram).ramType)
  }
  if (slotId === 'ram') return mismatch(specs.ramType, specOf(picked.motherboard).ramType)
  return false
}

// Ambil produk hanya untuk kategori yang dibuka; di-cache di memori selama sesi tab
function loadCategoryProducts(categoryKey: string, dbCategories: string[]): Promise<MappedProduct[]> {
  const cacheKey = `builder:category:${categoryKey}:${dbCategories.join(',')}`
  return cachedRequest(
    cacheKey,
    () =>
      productsApi
        .getAll({ type: 'sparepart', category: dbCategories.join(','), per_page: 500 })
        .then((res) =>
          (Array.isArray(res.data) ? res.data : [])
            .map(mapProduct)
            .filter((item) => item.type !== 'prebuilt_pc'),
        ),
    5 * 60_000,
  )
}

export default function Builder() {
  const [facets, setFacets] = useState<ProductFacets | null>(null)
  const [productsByCategory, setProductsByCategory] = useState<Record<string, MappedProduct[]>>({})
  const [categoryLoading, setCategoryLoading] = useState<Record<string, boolean>>({})
  const [categoryErrors, setCategoryErrors] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [selected, setSelected] = useState<Record<string, string | null>>({})
  const [validation, setValidation] = useState<BuilderResult | null>(null)
  const [validating, setValidating] = useState(false)
  const [validationError, setValidationError] = useState('')
  const [added, setAdded] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [caseFanQty, setCaseFanQty] = useState(1)
  const [ramQty, setRamQty] = useState(1)
  const { addToCart } = useStoreCart()
  const navigate = useNavigate()

  // Ambil facet kategori dulu (ringan), bukan seluruh 980 produk
  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setLoadError('')
      try {
        const res = await productsApi.facets('sparepart')
        if (cancelled) return
        setFacets({
          brands: Array.isArray(res.data?.brands) ? res.data.brands : [],
          categories: Array.isArray(res.data?.categories) ? res.data.categories : [],
        })
      } catch (err) {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : 'Gagal memuat komponen.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  function dbCategoriesFor(categoryKey: string) {
    return (facets?.categories ?? []).filter((category) => resolveCategoryKey(category) === categoryKey)
  }

  function slotHasCatalog(categoryKey: string) {
    return dbCategoriesFor(categoryKey).length > 0
  }

  function ensureCategoryLoaded(categoryKey: string) {
    if (productsByCategory[categoryKey] || categoryLoading[categoryKey]) return
    const dbCategories = dbCategoriesFor(categoryKey)
    if (dbCategories.length === 0) return
    setCategoryLoading((prev) => ({ ...prev, [categoryKey]: true }))
    setCategoryErrors((prev) => ({ ...prev, [categoryKey]: '' }))
    loadCategoryProducts(categoryKey, dbCategories)
      .then((list) => {
        setProductsByCategory((prev) => ({ ...prev, [categoryKey]: list }))
      })
      .catch((err) => {
        setCategoryErrors((prev) => ({
          ...prev,
          [categoryKey]: err instanceof Error ? err.message : 'Gagal memuat komponen.',
        }))
      })
      .finally(() => {
        setCategoryLoading((prev) => ({ ...prev, [categoryKey]: false }))
      })
  }

  useLayoutEffect(() => {
    const page = document.querySelector<HTMLElement>('.sf-builder-page')
    const header = document.querySelector<HTMLElement>('.sf-header')
    const status = page?.querySelector<HTMLElement>('.sf-builder-status')
    if (!page || !header || !status) return

    const updateStickyHeights = () => {
      page.style.setProperty('--nav-h', `${header.getBoundingClientRect().height}px`)
      page.style.setProperty('--bar-h', `${status.getBoundingClientRect().height}px`)
    }
    const observer = new ResizeObserver(updateStickyHeights)
    observer.observe(header)
    observer.observe(status)
    updateStickyHeights()

    return () => observer.disconnect()
  }, [])

  // Kelompokkan produk yang sudah dimuat ke slot berdasar kunci kategori terpusat
  // (resolveCategoryKey menangani label mentah backend maupun label tampil)
  const optionsBySlot = useMemo(() => {
    const map: Record<string, MappedProduct[]> = {}
    for (const slot of slots) map[slot.id] = []
    for (const slot of slots) {
      const list = productsByCategory[slot.categoryKey] ?? []
      if (!list.length) continue
      if (slot.id === 'casefan') map.casefan = list.filter(isCaseFanProduct)
      else if (slot.categoryKey === 'cooling') map.cooling = list.filter((item) => !isCaseFanProduct(item))
      else map[slot.id] = list
    }
    return map
  }, [productsByCategory])

  const picked: Record<string, MappedProduct | undefined> = {}
  for (const slot of slots) {
    picked[slot.id] = (optionsBySlot[slot.id] ?? []).find((item) => item.id === selected[slot.id])
  }

  // Kelompokkan produk ke slot: yang cocok pilihan user di atas, sisanya di bawah.
  // useMemo didefinisikan setelah `picked` agar sorting mengikuti pilihan terkini.
  const sortedBySlot = useMemo(() => {
    const map: Record<string, MappedProduct[]> = {}
    for (const slot of slots) {
      const items = optionsBySlot[slot.id] ?? []
      const compatible: MappedProduct[] = []
      const rest: MappedProduct[] = []
      for (const item of items) {
        const soldOut = item.status === 'Habis'
        const bad = !soldOut && hintIncompatible(slot.id, item, picked)
        if (bad) rest.push(item)
        else compatible.push(item)
      }
      const sortByPrice = (a: MappedProduct, b: MappedProduct) => a.price - b.price
      const sortByPsu = (a: MappedProduct, b: MappedProduct) => {
        const recommendedWatt = Number(validation?.recommendedPsuWattage ?? 0)
        const wattOf = (product: MappedProduct) => Number(specOf(product).powerWattage ?? 0)
        const aWatt = wattOf(a)
        const bWatt = wattOf(b)
        if (recommendedWatt > 0) {
          const aEnough = aWatt >= recommendedWatt
          const bEnough = bWatt >= recommendedWatt
          if (aEnough !== bEnough) return aEnough ? -1 : 1
          if (aEnough && bEnough) return aWatt - bWatt
          return bWatt - aWatt
        }
        return bWatt - aWatt
      }
      const sorter = slot.id === 'psu' ? sortByPsu : sortByPrice
      compatible.sort(sorter)
      rest.sort(sorter)
      map[slot.id] = [...compatible, ...rest]
    }
    return map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [optionsBySlot, JSON.stringify(selected), validation?.recommendedPsuWattage])

  const unavailableSlots = slots.filter((slot) => !slot.optional && !slotHasCatalog(slot.categoryKey))
  const requiredSlots = slots.filter((slot) => !slot.optional)
  const availableRequiredSlots = requiredSlots.filter((slot) => slotHasCatalog(slot.categoryKey))
  const requiredCount = availableRequiredSlots.length
  const selectedCount = availableRequiredSlots.filter((slot) => picked[slot.id]).length
  const maxCaseFanQty = Math.max(1, Math.min(99, Number(picked.casefan?.stock ?? 1)))
  const effectiveCaseFanQty = Math.min(caseFanQty, maxCaseFanQty)
  const maxRamQty = Math.max(1, Math.min(99, Number(picked.ram?.stock ?? 1)))
  const effectiveRamQty = Math.min(ramQty, maxRamQty)

  function slotQuantity(slotId: string) {
    if (slotId === 'ram') return effectiveRamQty
    if (slotId === 'casefan') return effectiveCaseFanQty
    return 1
  }

  function slotMaxQuantity(slotId: string) {
    if (slotId === 'ram') return maxRamQty
    if (slotId === 'casefan') return maxCaseFanQty
    return 1
  }

  const total = slots.reduce((sum, slot) => {
    return sum + (picked[slot.id]?.price ?? 0) * slotQuantity(slot.id)
  }, 0)

  // Pilihan yang dikirim ke server untuk divalidasi
  const coreSelection: Record<string, string> = {}
  for (const id of CORE_IDS) {
    const value = picked[id]?.id
    if (value) coreSelection[id] = value
  }
  const coreCount = Object.keys(coreSelection).length
  const validationKey = JSON.stringify(coreSelection)

  useEffect(() => {
    setValidation(null)
    setValidationError('')
    if (coreCount < 2) {
      setValidating(false)
      return
    }
    let cancelled = false
    setValidating(true)
    const timer = window.setTimeout(() => {
      builderApi
        .validate(coreSelection)
        .then((data) => { if (!cancelled) setValidation(data) })
        .catch((err) => { if (!cancelled) setValidationError(err instanceof Error ? err.message : 'Gagal memeriksa.') })
        .finally(() => { if (!cancelled) setValidating(false) })
    }, 350)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [validationKey])

  const hasIssues = validation ? !validation.compatible : Boolean(validationError)
  const estimated = validation?.estimatedWattage ?? 0
  const recommended = validation?.recommendedPsuWattage ?? 0
  const powerWarning = validation?.checks?.wattage === false
  const serverMessages = validation ? [...validation.issues.map((issue) => issue.message), ...validation.warnings] : []

  let statusMessage = 'Pilih komponen untuk mulai memeriksa kompatibilitas.'
  if (selectedCount > 0 && coreCount < 2) statusMessage = 'Pilih minimal dua komponen inti (CPU, motherboard, RAM, GPU, PSU) agar bisa diperiksa.'
  else if (validating) statusMessage = 'Memeriksa kompatibilitas ke server...'
  else if (validationError) statusMessage = `Belum bisa memeriksa: ${validationError}`
  else if (validation) {
    statusMessage = validation.issues.length
      ? validation.issues.map((issue) => issue.message).join(' ')
      : validation.warnings[0] ?? 'Komponen yang dipilih sejauh ini kompatibel.'
  }

  const badgeLabel = validation ? (validation.compatible ? 'Kompatibel' : 'Perlu Penyesuaian') : validating ? 'Memeriksa' : validationError ? 'Gagal Memeriksa' : 'Belum Diperiksa'
  const badgeClass = validation ? (validation.compatible ? 'is-valid' : 'is-warning') : validationError ? 'is-warning' : ''

  function checkLine(key: string, label: string, okText: string, badText: string) {
    const value = validation?.checks?.[key]
    const bad = value === false
    return (
      <p className={bad ? 'is-warning' : ''}>
        <StoreIcon name={bad ? 'spark' : value ? 'check' : 'shield'} /> {label} {value === undefined ? 'belum diperiksa' : value ? okText : badText}
      </p>
    )
  }

  function choose(slotId: string, productId: string | null) {
    setSelected((current) => ({ ...current, [slotId]: productId }))
    if (slotId === 'ram') setRamQty(1)
    if (slotId === 'casefan') setCaseFanQty(1)
    setAdded(false)
    setOpenId(null)
  }

  // Tiap komponen masuk keranjang sebagai produk asli, jadi bisa dipesan di checkout
  function addBuild() {
    slots.forEach((slot) => {
      const product = picked[slot.id]
      if (product) addToCart(product, slotQuantity(slot.id))
    })
    setAdded(true)
    window.setTimeout(() => navigate('/keranjang'), 500)
  }

  const canAdd = requiredCount > 0 && selectedCount === requiredCount && !validating && Boolean(validation?.compatible)
  let hint = 'Siap dimasukkan ke keranjang.'
  if (selectedCount < requiredCount) hint = `Pilih ${requiredCount - selectedCount} komponen lagi untuk melanjutkan.`
  else if (validating) hint = 'Menunggu hasil pemeriksaan kompatibilitas.'
  else if (!validation) hint = 'Kompatibilitas belum bisa diperiksa.'
  else if (!validation.compatible) hint = 'Perbaiki masalah kompatibilitas dulu.'

  return (
    <div className="sf-container sf-builder-page">
      <StoreBreadcrumb items={[{ label: 'Beranda', to: '/' }, { label: 'Simulasi Rakit PC' }]} />
      <div className="sf-page-intro">
        <span className="sf-eyebrow">SMART PC BUILDER INDONESIA</span>
        <h1>Simulasi PC Builder Cerdas</h1>
        <p>Pilih komponen komputer custom di bawah ini. Server RigCraft akan memeriksa kecocokan soket, tipe RAM, dan kebutuhan daya PSU secara real-time.</p>
      </div>

      <div className={`sf-builder-status ${hasIssues ? 'is-warning' : 'is-valid'}`}>
        <div className="sf-status-state">
          <span className={`sf-compatibility ${badgeClass}`}>
            <StoreIcon name={badgeClass === 'is-valid' ? 'check' : 'spark'} /> {badgeLabel}
          </span>
          <span className="sf-status-message">{statusMessage}</span>
        </div>
        <div className="sf-status-power">
          <div className="sf-status-power-copy">
            <small>Estimasi Daya</small>
            <strong>{validation ? `${estimated}W` : '—'} <i>/ rekomendasi PSU {validation ? `${recommended}W` : '—'}</i></strong>
          </div>
          <div className={`sf-power-meter ${powerWarning ? 'is-warning' : ''}`}>
            <span style={{ width: `${recommended > 0 ? Math.min((estimated / recommended) * 100, 100) : 0}%` }} />
          </div>
        </div>
        <div className="sf-build-total">
          <small>Total Rakitan</small>
          <strong>{formatRupiah(total)}</strong>
        </div>
      </div>

      <div className="sf-builder-content">
        <div className="sf-builder-parts">
          {loading && <BuilderSkeleton />}
          {!loading && loadError && <div className="sf-empty-results"><StoreIcon name="search" /><h2>Gagal memuat komponen</h2><p>{loadError}</p></div>}

          {!loading && !loadError && slots
            .filter((slot) => {
              if (!slotHasCatalog(slot.categoryKey)) return !slot.optional
              if (slot.optional) return (optionsBySlot[slot.id] ?? []).length > 0
              return true
            })
            .map((slot, index) => {
            const options = sortedBySlot[slot.id] ?? []
            const categoryKey = slot.categoryKey
            const isCategoryLoading = Boolean(categoryLoading[categoryKey])
            const categoryError = categoryErrors[categoryKey] ?? ''
            const compatibleCount = options.filter((item) => item.status !== 'Habis' && !hintIncompatible(slot.id, item, picked)).length
            const option = picked[slot.id]
            const isOpen = openId === slot.id
            const unavailable = !slotHasCatalog(categoryKey)

            return (
              <div className="sf-builder-part-wrap" key={slot.id}>
                <article className={`sf-builder-part ${option ? 'is-filled' : ''} ${isOpen ? 'is-open' : ''}`}>
                  <span className="sf-builder-number">{String(index + 1).padStart(2, '0')}</span>
                  <span className="sf-builder-part-icon sf-builder-thumb">
                    {option?.image ? <img src={option.image} alt={option.name} /> : <StoreIcon name={iconFor(slot.id)} />}
                  </span>
                  <div className="sf-builder-part-info">
                    <small>{slot.label.toUpperCase()}</small>
                    <strong>{option?.name ?? (unavailable ? 'Belum tersedia di katalog' : isCategoryLoading ? 'Memuat komponen...' : 'Belum dipilih')}</strong>
                    <span>{option ? specLine(option) : unavailable ? 'Produk belum ditambahkan di backend' : isCategoryLoading ? 'Mengambil data dari server...' : 'Pilih komponen yang kompatibel'}</span>
                  </div>
                  <div className="sf-builder-part-price">
                    {option ? (
                      <>
                        <small>
                          {slotQuantity(slot.id) > 1
                            ? `Harga × ${slotQuantity(slot.id)}`
                            : 'Harga'}
                        </small>

                        <strong>
                          {formatRupiah(option.price * slotQuantity(slot.id))}
                        </strong>

                        {(slot.id === 'ram' || slot.id === 'casefan') && (
                          <QuantityStepper
                            value={slotQuantity(slot.id)}
                            max={slotMaxQuantity(slot.id)}
                            label={slot.id === 'ram' ? 'RAM' : 'case fan'}
                            onChange={slot.id === 'ram' ? setRamQty : setCaseFanQty}
                          />
                        )}
                      </>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className="sf-part-trigger"
                    aria-expanded={isOpen}
                    disabled={unavailable}
                    onClick={() => {
                      if (isOpen) {
                        setOpenId(null)
                        return
                      }
                      setOpenId(slot.id)
                      ensureCategoryLoaded(categoryKey)
                    }}
                  >
                    {unavailable ? 'Belum tersedia' : option ? 'Ganti Part' : 'Pilih Part'}
                    {!unavailable && <span className="sf-part-trigger-arrow" aria-hidden="true">{isOpen ? '▴' : '▾'}</span>}
                  </button>
                </article>

                {isOpen && (
                  <div className="sf-pick-panel">
                    {isCategoryLoading ? (
                      <div className="sf-pick-panel-head">
                        <span>Memuat {slot.label} dari server...</span>
                      </div>
                    ) : categoryError ? (
                      <div className="sf-pick-panel-head">
                        <span>Gagal memuat {slot.label}: {categoryError}</span>
                        <button type="button" onClick={() => ensureCategoryLoaded(categoryKey)}>Coba lagi</button>
                      </div>
                    ) : options.length === 0 ? (
                      <div className="sf-pick-panel-head">
                        <span>Belum ada produk {slot.label} di katalog.</span>
                      </div>
                    ) : (
                      <>
                        <div className="sf-pick-panel-head">
                          <span>Menampilkan <strong>{options.length}</strong> {slot.label}{compatibleCount > 0 && compatibleCount < options.length ? <> · <strong>{compatibleCount} cocok</strong> dengan pilihanmu</> : null}</span>
                          {option && <button type="button" onClick={() => choose(slot.id, null)}>Hapus pilihan</button>}
                        </div>
                        <div className="sf-pick-grid">
                          {options.map((item) => {
                            const isSelected = option?.id === item.id
                            const soldOut = item.status === 'Habis'
                            const incompatible = !isSelected && hintIncompatible(slot.id, item, picked)

                            return (
                              <button
                                type="button"
                                key={item.id}
                                disabled={soldOut}
                                className={`sf-pick-card ${isSelected ? 'is-selected' : ''} ${incompatible || soldOut ? 'is-incompatible' : ''}`}
                                onClick={() => choose(slot.id, item.id)}
                              >
                                <span className="sf-pick-media">
                                  {item.image ? <img src={item.image} alt={item.name} loading="lazy" /> : <StoreIcon name={iconFor(slot.id)} />}
                                  {isSelected && <span className="sf-pick-badge">DIPILIH</span>}
                                  {!isSelected && soldOut && <span className="sf-pick-badge is-warning">HABIS</span>}
                                  {!isSelected && !soldOut && incompatible && <span className="sf-pick-badge is-warning">TIDAK COCOK</span>}
                                </span>
                                <span className="sf-pick-tag">{slot.label.toUpperCase()}</span>
                                <strong className="sf-pick-name">{cleanDisplayName(item.name, item.category)}</strong>
                                <span className="sf-pick-spec">{friendlySpec(item)}</span>
                                <span className="sf-pick-foot">
                                  <span><small>Harga</small><b>{formatRupiah(item.price)}</b></span>
                                  <span className="sf-icon-add sf-pick-add" aria-hidden="true">
                                    <StoreIcon name={isSelected ? 'check' : 'plus'} />
                                  </span>
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>

        <aside className="sf-builder-aside">
          <div className="sf-build-completion">
            <div>
              <span>Build selesai</span>
              <strong>{selectedCount}<small> / {requiredCount} komponen</small></strong>
            </div>
            <div className="sf-completion-track"><span style={{ width: `${requiredCount ? (selectedCount / requiredCount) * 100 : 0}%` }} /></div>
          </div>

          <div className="sf-build-checks">
            {checkLine('socket', 'Soket CPU & motherboard', 'cocok', 'tidak cocok')}
            {checkLine('ram', 'Tipe RAM & motherboard', 'cocok', 'tidak cocok')}
            {checkLine('wattage', 'Daya PSU', 'mencukupi kebutuhan', 'di bawah kebutuhan')}
            <p><StoreIcon name="shield" /> Garansi resmi setiap komponen</p>
          </div>

          {serverMessages.map((message) => (
            <div className="sf-builder-warning" key={message}><StoreIcon name="spark" /> {message}</div>
          ))}

          <p className="sf-builder-hint">Jasa rakit &amp; instalasi OS bisa dipilih saat checkout.</p>

          <button className="sf-button sf-build-add" type="button" onClick={addBuild} disabled={!canAdd}>
            {added ? 'Build ditambahkan' : 'Tambah ke Keranjang'} <StoreIcon name="arrow" />
          </button>
          <p className="sf-builder-hint">{hint}</p>
          {unavailableSlots.length > 0 && (
            <p className="sf-builder-hint">Belum ada di katalog: {unavailableSlots.map((slot) => slot.label).join(', ')}.</p>
          )}
        </aside>
      </div>
    </div>
  )
}