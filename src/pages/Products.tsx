import { useEffect, useState, type FormEvent } from 'react'
import { adminApi } from '../lib/api'
import { PREBUILT_CATEGORIES, SPAREPART_ADMIN_CATEGORIES, resolveCategoryKey } from '../lib/categories'
import { AdminProductsSkeleton } from '../components/Skeleton'
import { formatRupiah } from '../storefront/data'
import { Icon, PanelHeader, StatusBadge } from '../components/DashboardUI'

const PAGE_SIZE = 12
const STATUSES = ['Aktif', 'Draft', 'Nonaktif']
const UPGRADE_TITLES = ['Upgrade RAM', 'Upgrade Storage', 'Upgrade GPU', 'Upgrade Cooling']

type ComponentField =
  | 'processor'
  | 'gpu'
  | 'motherboard'
  | 'ram'
  | 'storage'
  | 'psu'
  | 'cooling'
  | 'casing'

const COMPONENT_SLOTS: Array<{ key: string; label: string; field: ComponentField; placeholder: string }> = [
  { key: 'cpu', label: 'Processor', field: 'processor', placeholder: 'Contoh: AMD Ryzen 7 7800X3D' },
  { key: 'gpu', label: 'Kartu grafis (GPU)', field: 'gpu', placeholder: 'Contoh: NVIDIA RTX 4070 12GB' },
  { key: 'motherboard', label: 'Motherboard', field: 'motherboard', placeholder: 'Contoh: MSI MAG B650 Tomahawk WiFi' },
  { key: 'ram', label: 'RAM', field: 'ram', placeholder: 'Contoh: 32GB DDR5 6000MHz (2x16GB)' },
  { key: 'storage', label: 'Storage', field: 'storage', placeholder: 'Contoh: 1TB NVMe PCIe Gen4 SSD' },
  { key: 'psu', label: 'Power supply (PSU)', field: 'psu', placeholder: 'Contoh: 750W 80+ Gold Fully Modular' },
  { key: 'cooling', label: 'Cooling', field: 'cooling', placeholder: 'Contoh: 240mm AIO Liquid Cooler' },
  { key: 'casing', label: 'Casing', field: 'casing', placeholder: 'Contoh: NZXT H5 Flow Mid Tower' },
]

/** Rapikan nama distributor jadi nama komponen yang enak dibaca di halaman detail. */
function componentSpecName(name: string): string {
  let result = name.trim()
  result = result.replace(/^(PROCESSOR|MOTHERBOARD|VGA|RAM|SSD|HDD|POWER SUPPLY|FAN CASING|CASING|COOLING|CPU)\s+/i, '')
  result = result.replace(/\s*\(([^()]*)\)\s*$/, (match, inner) => (/\d/.test(String(inner)) ? '' : match))
  return result.trim() || name.trim()
}

/** Prefiks nama distributor agar komponen asli tampil di atas aksesori. */
const COMPONENT_PREFIXES: Record<string, string[]> = {
  cpu: ['PROCESSOR', 'PROC', 'CPU'],
  gpu: ['VGA'],
  motherboard: ['MOTHERBOARD', 'MAINBOARD', 'MOBO'],
  ram: ['RAM'],
  storage: ['SSD', 'HDD', 'NVME'],
  psu: ['POWER SUPPLY', 'PSU'],
  cooling: ['CPU COOLER', 'COOLER', 'FAN CASING', 'FAN', 'AIO', 'LIQUID'],
  casing: ['CASING', 'CASE'],
}

/** Aksesori (bracket, kabel, riser, dll) tidak ditawarkan sebagai komponen rakitan. */
const COMPONENT_ACCESSORY_PATTERN = /AKSESORIS|ACCESSORY|BRACKET|RISER|CABLE|MOUNTING|STAND\b|HOLDER|DUMMY|FAN HUB|CONTROLLER|ADAPTER|SPLITTER|LCD DISPLAY/i

interface AdminProduct {
  id: string
  name: string
  type: string
  category: string
  brand: string
  price: number
  stock: number
  status: string
  image: string
  gallery: string[]
  specs: Record<string, any>
  raw: any
}

interface BenchmarkDraft {
  gameName: string
  setting: string
  avgFps: string
}

interface UpgradeDraft {
  title: string
  description: string
  additionalPrice: string
}

interface ProductDraft {
  name: string
  type: string
  category: string
  brand: string
  price: string
  stock: string
  status: string
  image: string
  gallery: string
  socket: string
  ramType: string
  powerWattage: string
  processor: string
  gpu: string
  motherboard: string
  ram: string
  storage: string
  psu: string
  casing: string
  cooling: string
  os: string
  warranty: string
  componentIds: Record<string, string>
  benchmarks: BenchmarkDraft[]
  upgrades: UpgradeDraft[]
}


function galleryList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).map((item) => item.trim()).filter(Boolean)
  if (typeof value === 'string') return value.split(/[\n,]+/).map((item) => item.trim()).filter(Boolean)
  return []
}

function toAdminProduct(p: any): AdminProduct {
  return {
    id: String(p._id ?? p.id ?? ''),
    name: String(p.name ?? ''),
    type: String(p.type ?? 'sparepart'),
    category: String(p.category ?? ''),
    brand: String(p.brand ?? ''),
    price: Number(p.price ?? 0),
    stock: Number(p.stock ?? 0),
    status: String(p.status ?? 'Aktif'),
    image: String(p.image_url ?? p.image ?? ''),
    gallery: galleryList(p.gallery_images ?? p.galleryImages),
    specs: p.specs && typeof p.specs === 'object' && !Array.isArray(p.specs) ? p.specs : {},
    raw: p,
  }
}

const emptyDraft: ProductDraft = {
  name: '', type: 'sparepart', category: SPAREPART_ADMIN_CATEGORIES[0], brand: '', price: '', stock: '1',
  status: 'Aktif', image: '', gallery: '', socket: '', ramType: '', powerWattage: '',
  processor: '', gpu: '', motherboard: '', ram: '', storage: '', psu: '', casing: '', cooling: '', os: '', warranty: '',
  componentIds: {}, benchmarks: [], upgrades: [],
}

const tabs = [
  { label: 'Semua', match: (_p: AdminProduct) => true },
  { label: 'Sparepart', match: (p: AdminProduct) => p.type !== 'prebuilt_pc' },
  { label: 'Prebuilt PC', match: (p: AdminProduct) => p.type === 'prebuilt_pc' },
]

export default function Products() {
  const [items, setItems] = useState<AdminProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [activeTab, setActiveTab] = useState('Semua')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<AdminProduct | null>(null)
  const [draft, setDraft] = useState<ProductDraft>(emptyDraft)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  async function load(silent = false) {
    if (!silent) setLoading(true)
    setError('')
    try {
      const res = await adminApi.getProducts()
      setItems((res.data ?? []).map(toAdminProduct))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat produk.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const isPrebuilt = draft.type === 'prebuilt_pc'
  const needsSocket = !isPrebuilt && ['CPU', 'Motherboard'].includes(draft.category)
  const needsRamType = !isPrebuilt && ['Motherboard', 'RAM'].includes(draft.category)
  const needsWattage = isPrebuilt || ['GPU', 'PSU'].includes(draft.category)
  const selectedComponents = COMPONENT_SLOTS
    .map((slot) => items.find((item) => item.id === draft.componentIds[slot.key]))
    .filter((item): item is AdminProduct => Boolean(item))
  const componentTotal = selectedComponents.reduce((sum, item) => sum + item.price, 0)

  function useComponentPrice() {
    setDraft({ ...draft, price: String(componentTotal) })
  }

  function openCreate() {
    setEditing(null)
    setDraft(emptyDraft)
    setFormError('')
    setShowForm(true)
  }

  function openEdit(product: AdminProduct) {
    const specs = product.specs ?? {}
    const rawBenchmarks = Array.isArray(product.raw?.gameBenchmarks) ? product.raw.gameBenchmarks : []
    const rawUpgrades = Array.isArray(product.raw?.upgradeOptions) ? product.raw.upgradeOptions : []
    const storedIds = specs.componentIds && typeof specs.componentIds === 'object' ? specs.componentIds : {}
    const knownIds = new Set(items.map((item) => item.id))
    const componentIds: Record<string, string> = {}
    for (const slot of COMPONENT_SLOTS) {
      const value = (storedIds as Record<string, unknown>)[slot.key]
      if (typeof value === 'string' && knownIds.has(value)) componentIds[slot.key] = value
    }
    setEditing(product)
    setDraft({
      name: product.name,
      type: product.type,
      category: product.category,
      brand: product.brand,
      price: String(product.price),
      stock: String(product.stock),
      status: product.status,
      image: product.image,
      gallery: product.gallery.join('\n'),
      socket: String(specs.socket ?? ''),
      ramType: String(specs.ramType ?? ''),
      powerWattage: specs.powerWattage ? String(specs.powerWattage) : '',
      processor: String(specs.processor ?? ''),
      gpu: String(specs.gpu ?? ''),
      motherboard: String(specs.motherboard ?? ''),
      ram: String(specs.ram ?? ''),
      storage: String(specs.storage ?? ''),
      psu: String(specs.psu ?? ''),
      casing: String(specs.casing ?? ''),
      cooling: String(specs.cooling ?? ''),
      os: String(specs.os ?? ''),
      warranty: String(specs.warranty ?? ''),
      componentIds,
      benchmarks: rawBenchmarks.map((item: any) => ({
        gameName: String(item.gameName ?? ''),
        setting: String(item.setting ?? ''),
        avgFps: item.avgFps != null ? String(item.avgFps) : '',
      })),
      upgrades: rawUpgrades.map((item: any) => ({
        title: String(item.title ?? UPGRADE_TITLES[0]),
        description: String(item.description ?? ''),
        additionalPrice: item.additionalPrice != null ? String(item.additionalPrice) : '',
      })),
    })
    setFormError('')
    setShowForm(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function closeForm() {
    setShowForm(false)
    setEditing(null)
    setFormError('')
  }

  function changeType(type: string) {
    setDraft({ ...draft, type, category: type === 'prebuilt_pc' ? PREBUILT_CATEGORIES[0] : SPAREPART_ADMIN_CATEGORIES[0] })
  }

  function componentOptions(categoryKey: string) {
    const prefixes = COMPONENT_PREFIXES[categoryKey] ?? []
    return items
      .filter((item) => item.type !== 'prebuilt_pc' && resolveCategoryKey(item.category) === categoryKey)
      .filter((item) => !COMPONENT_ACCESSORY_PATTERN.test(item.name))
      .sort((a, b) => {
        const aRank = prefixes.some((prefix) => a.name.toUpperCase().startsWith(prefix)) ? 0 : 1
        const bRank = prefixes.some((prefix) => b.name.toUpperCase().startsWith(prefix)) ? 0 : 1
        return aRank - bRank || a.name.localeCompare(b.name)
      })
  }

  function pickComponent(categoryKey: string, field: ComponentField, productId: string) {
    const product = items.find((item) => item.id === productId)
    if (!product) {
      setDraft({
        ...draft,
        componentIds: { ...draft.componentIds, [categoryKey]: '' },
        [field]: '',
      })
      return
    }

    const next = { ...draft, componentIds: { ...draft.componentIds, [categoryKey]: productId }, [field]: componentSpecName(product.name) }
    if (categoryKey === 'psu' && product.specs.powerWattage) next.powerWattage = String(product.specs.powerWattage)
    if ((categoryKey === 'cpu' || categoryKey === 'motherboard') && product.specs.socket) next.socket = String(product.specs.socket)
    if ((categoryKey === 'motherboard' || categoryKey === 'ram') && product.specs.ramType) next.ramType = String(product.specs.ramType)
    setDraft(next)
  }

  function addBenchmark() {
    setDraft({ ...draft, benchmarks: [...draft.benchmarks, { gameName: '', setting: '', avgFps: '' }] })
  }

  function updateBenchmark(index: number, patch: Partial<BenchmarkDraft>) {
    setDraft({
      ...draft,
      benchmarks: draft.benchmarks.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)),
    })
  }

  function removeBenchmark(index: number) {
    setDraft({ ...draft, benchmarks: draft.benchmarks.filter((_, rowIndex) => rowIndex !== index) })
  }

  function addUpgrade() {
    setDraft({
      ...draft,
      upgrades: [...draft.upgrades, { title: UPGRADE_TITLES[0], description: '', additionalPrice: '' }],
    })
  }

  function updateUpgrade(index: number, patch: Partial<UpgradeDraft>) {
    setDraft({
      ...draft,
      upgrades: draft.upgrades.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)),
    })
  }

  function removeUpgrade(index: number) {
    setDraft({ ...draft, upgrades: draft.upgrades.filter((_, rowIndex) => rowIndex !== index) })
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')

    if (needsSocket && !draft.socket.trim()) return setFormError('Socket wajib diisi untuk CPU dan Motherboard.')
    if (needsRamType && !draft.ramType) return setFormError('Tipe RAM wajib dipilih untuk Motherboard dan RAM.')
    if (needsWattage && !(Number(draft.powerWattage) > 0)) return setFormError('Daya (watt) wajib diisi untuk GPU, PSU, dan Prebuilt PC.')
    if (isPrebuilt && !draft.processor.trim()) return setFormError('Processor wajib diisi untuk Prebuilt PC.')
    if (isPrebuilt && !draft.gpu.trim()) return setFormError('GPU wajib diisi untuk Prebuilt PC.')

    const specs: Record<string, any> = { ...(editing?.specs ?? {}) }
    if (needsSocket) specs.socket = draft.socket.trim()
    if (needsRamType) specs.ramType = draft.ramType
    if (needsWattage) specs.powerWattage = Number(draft.powerWattage)

    if (isPrebuilt) {
      const prebuiltSpecs: Array<[string, string]> = [
        ['processor', draft.processor],
        ['gpu', draft.gpu],
        ['motherboard', draft.motherboard],
        ['ram', draft.ram],
        ['storage', draft.storage],
        ['psu', draft.psu],
        ['casing', draft.casing],
        ['cooling', draft.cooling],
        ['os', draft.os],
        ['warranty', draft.warranty],
      ]
      for (const [key, value] of prebuiltSpecs) {
        const trimmed = value.trim()
        if (trimmed) specs[key] = trimmed
        else delete specs[key]
      }
      if (draft.socket.trim()) specs.socket = draft.socket.trim()
      else delete specs.socket
      if (draft.ramType) specs.ramType = draft.ramType
      else delete specs.ramType

      const selectedIds: Record<string, string> = {}
      for (const slot of COMPONENT_SLOTS) {
        const value = draft.componentIds[slot.key]
        if (value) selectedIds[slot.key] = value
      }
      if (Object.keys(selectedIds).length) specs.componentIds = selectedIds
      else delete specs.componentIds
    }

    const benchmarks = draft.benchmarks
      .filter((row) => row.gameName.trim())
      .map((row) => ({
        gameName: row.gameName.trim(),
        setting: row.setting.trim(),
        avgFps: Math.max(0, Number(row.avgFps) || 0),
      }))
    const upgrades = draft.upgrades
      .filter((row) => row.title.trim())
      .map((row) => ({
        title: row.title.trim(),
        description: row.description.trim(),
        additionalPrice: Math.max(0, Number(row.additionalPrice) || 0),
      }))

    const payload: any = {
      name: draft.name.trim(),
      type: draft.type,
      category: draft.category,
      brand: draft.brand.trim(),
      price: Number(draft.price),
      stock: Number(draft.stock),
      status: draft.status,
      specs,
    }
    if (draft.image.trim()) payload.image_url = draft.image.trim()
    payload.gallery_images = galleryList(draft.gallery)
    if (isPrebuilt) {
      payload.gameBenchmarks = benchmarks
      payload.upgradeOptions = upgrades
    } else {
      // Pertahankan data tambahan yang tidak ada di form ini
      if (editing?.raw?.gameBenchmarks) payload.gameBenchmarks = editing.raw.gameBenchmarks
      if (editing?.raw?.upgradeOptions) payload.upgradeOptions = editing.raw.upgradeOptions
    }

    setSaving(true)
    try {
      if (editing) await adminApi.updateProduct(editing.id, payload)
      else await adminApi.createProduct(payload)
      await load(true)
      setNotice(editing ? `Produk "${payload.name}" diperbarui.` : `Produk "${payload.name}" ditambahkan.`)
      closeForm()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan produk.')
    } finally {
      setSaving(false)
    }
  }

  async function removeProduct(product: AdminProduct) {
    if (!window.confirm(`Hapus produk "${product.name}"? Tindakan ini tidak bisa dibatalkan.`)) return
    setNotice('')
    try {
      await adminApi.deleteProduct(product.id)
      await load(true)
      setNotice(`Produk "${product.name}" dihapus.`)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal menghapus produk.')
    }
  }

  const activeMatcher = tabs.find((tab) => tab.label === activeTab)?.match ?? (() => true)
  const visibleProducts = items.filter(
    (product) => activeMatcher(product) && `${product.name} ${product.category} ${product.brand}`.toLowerCase().includes(query.trim().toLowerCase()),
  )
  const totalPages = Math.max(1, Math.ceil(visibleProducts.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const pagedProducts = visibleProducts.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
  const pageNumbers = Array.from({ length: totalPages }, (_, index) => index + 1)
    .filter((number) => totalPages <= 7 || number === 1 || number === totalPages || Math.abs(number - currentPage) <= 1)

  useEffect(() => { setPage(1) }, [activeTab, query])

  return (
    <div className="page-stack">
      <div className="page-toolbar">
        <div className="toolbar-search"><Icon name="search" /><input aria-label="Cari produk" placeholder="Cari nama, kategori, atau brand" value={query} onChange={(event) => setQuery(event.target.value)} /></div>
        <button className="btn btn-primary" type="button" onClick={() => (showForm ? closeForm() : openCreate())}><Icon name="plus" /> Tambah produk</button>
      </div>

      {notice && <section className="card" role="status"><p className="intro-copy">{notice}</p></section>}

      {showForm && (
        <form className="card product-form" onSubmit={saveProduct}>
          <PanelHeader title={editing ? 'Edit produk' : 'Produk baru'} note={editing ? `Mengubah ${editing.name}` : 'Produk disimpan ke database.'} />
          <div className="form-grid">
            <label>Nama produk<input required value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder={isPrebuilt ? 'Contoh: RigCraft Nova Gaming' : 'Contoh: Ryzen 7 9800X3D'} /></label>
            <label>Jenis
              <select value={draft.type} onChange={(event) => changeType(event.target.value)}>
                <option value="sparepart">Sparepart</option>
                <option value="prebuilt_pc">Prebuilt PC</option>
              </select>
            </label>
            <label>Kategori
              <select value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })}>
                {(isPrebuilt ? PREBUILT_CATEGORIES : SPAREPART_ADMIN_CATEGORIES).map((category) => <option key={category}>{category}</option>)}
              </select>
            </label>
            <label>Brand<input required value={draft.brand} onChange={(event) => setDraft({ ...draft, brand: event.target.value })} placeholder={isPrebuilt ? 'Contoh: RigCraft' : 'Contoh: AMD'} /></label>
            <label>Harga (Rp)<input required min="1" type="number" value={draft.price} onChange={(event) => setDraft({ ...draft, price: event.target.value })} placeholder="8500000" /></label>
            <label>Stok<input required min="0" type="number" value={draft.stock} onChange={(event) => setDraft({ ...draft, stock: event.target.value })} /></label>
            <label>Status
              <select value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value })}>
                {STATUSES.map((status) => <option key={status}>{status}</option>)}
              </select>
            </label>
            <label>URL gambar<input type="url" value={draft.image} onChange={(event) => setDraft({ ...draft, image: event.target.value })} placeholder="https://..." /></label>
            <label className="form-full">Galeri gambar (satu URL per baris)<textarea rows={3} value={draft.gallery} onChange={(event) => setDraft({ ...draft, gallery: event.target.value })} placeholder={'https://...\nhttps://...'} /></label>
            {isPrebuilt && (
              <div className="form-section form-full">
                <h3>Spesifikasi prebuilt</h3>
                <p>Pilih komponen dari katalog sparepart — spesifikasi terisi otomatis. Bisa juga diketik manual.</p>
                {componentTotal > 0 && (
                  <div className="component-total">
                    <span>Total komponen terpilih: <strong>{formatRupiah(componentTotal)}</strong> <small>(belum termasuk jasa rakit)</small></span>
                    <button className="btn btn-outline" type="button" onClick={useComponentPrice}>Isi harga dari komponen</button>
                  </div>
                )}
              </div>
            )}
            {isPrebuilt && (
              <>
                {COMPONENT_SLOTS.map((slot) => (
                  <label key={slot.key}>
                    {slot.label}
                    <select className="component-source" value={draft.componentIds[slot.key] ?? ''} onChange={(event) => pickComponent(slot.key, slot.field, event.target.value)}>
                      <option value="">— Pilih dari katalog sparepart —</option>
                      {componentOptions(slot.key).map((option) => (
                        <option key={option.id} value={option.id}>{option.name} · {formatRupiah(option.price)}</option>
                      ))}
                    </select>
                    <input value={draft[slot.field]} onChange={(event) => setDraft({ ...draft, [slot.field]: event.target.value })} placeholder={slot.placeholder} />
                  </label>
                ))}
                <label>OS<input value={draft.os} onChange={(event) => setDraft({ ...draft, os: event.target.value })} placeholder="Contoh: Windows 11 Home (Pre-installed)" /></label>
                <label>Garansi<input value={draft.warranty} onChange={(event) => setDraft({ ...draft, warranty: event.target.value })} placeholder="Contoh: 2 tahun garansi resmi" /></label>
                <label>Socket (opsional)<input value={draft.socket} onChange={(event) => setDraft({ ...draft, socket: event.target.value })} placeholder="Contoh: AM5 atau LGA1700" /></label>
                <label>Tipe RAM (opsional)
                  <select value={draft.ramType} onChange={(event) => setDraft({ ...draft, ramType: event.target.value })}>
                    <option value="">Pilih tipe</option>
                    <option>DDR4</option>
                    <option>DDR5</option>
                  </select>
                </label>
              </>
            )}
            {needsSocket && <label>Socket<input value={draft.socket} onChange={(event) => setDraft({ ...draft, socket: event.target.value })} placeholder="Contoh: AM5 atau LGA1700" /></label>}
            {needsRamType && (
              <label>Tipe RAM
                <select value={draft.ramType} onChange={(event) => setDraft({ ...draft, ramType: event.target.value })}>
                  <option value="">Pilih tipe</option>
                  <option>DDR4</option>
                  <option>DDR5</option>
                </select>
              </label>
            )}
            {needsWattage && <label>Daya (watt)<input min="1" type="number" value={draft.powerWattage} onChange={(event) => setDraft({ ...draft, powerWattage: event.target.value })} placeholder="Contoh: 750" /></label>}
          </div>

          {isPrebuilt && (
            <>
              <section className="form-repeat-section">
                <div className="form-repeat-head">
                  <div><h3>Benchmark game</h3><p>Opsional. Tampil sebagai grafik performa di halaman detail.</p></div>
                  <button className="btn btn-outline" type="button" onClick={addBenchmark}><Icon name="plus" /> Tambah benchmark</button>
                </div>
                {draft.benchmarks.length === 0 ? (
                  <p className="form-empty">Belum ada benchmark.</p>
                ) : (
                  <div className="form-repeat-rows">
                    {draft.benchmarks.map((row, index) => (
                      <div className="form-repeat-row" key={index}>
                        <label>Game<input value={row.gameName} onChange={(event) => updateBenchmark(index, { gameName: event.target.value })} placeholder="Contoh: Cyberpunk 2077" /></label>
                        <label>Setting<input value={row.setting} onChange={(event) => updateBenchmark(index, { setting: event.target.value })} placeholder="Contoh: 1440p Ultra" /></label>
                        <label>Avg FPS<input min="0" type="number" value={row.avgFps} onChange={(event) => updateBenchmark(index, { avgFps: event.target.value })} placeholder="95" /></label>
                        <button className="form-repeat-remove" type="button" aria-label={`Hapus benchmark ${index + 1}`} onClick={() => removeBenchmark(index)}>×</button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="form-repeat-section">
                <div className="form-repeat-head">
                  <div><h3>Opsi upgrade</h3><p>Opsional. Ditampilkan sebagai rekomendasi upgrade di halaman detail.</p></div>
                  <button className="btn btn-outline" type="button" onClick={addUpgrade}><Icon name="plus" /> Tambah upgrade</button>
                </div>
                {draft.upgrades.length === 0 ? (
                  <p className="form-empty">Belum ada opsi upgrade.</p>
                ) : (
                  <div className="form-repeat-rows">
                    {draft.upgrades.map((row, index) => (
                      <div className="form-repeat-row upgrade" key={index}>
                        <label>Jenis
                          <select value={row.title} onChange={(event) => updateUpgrade(index, { title: event.target.value })}>
                            {UPGRADE_TITLES.map((title) => <option key={title}>{title}</option>)}
                          </select>
                        </label>
                        <label>Deskripsi<input value={row.description} onChange={(event) => updateUpgrade(index, { description: event.target.value })} placeholder="Contoh: Ke 64GB DDR5 6000MHz" /></label>
                        <label>Harga tambahan (Rp)<input min="0" type="number" value={row.additionalPrice} onChange={(event) => updateUpgrade(index, { additionalPrice: event.target.value })} placeholder="1800000" /></label>
                        <button className="form-repeat-remove" type="button" aria-label={`Hapus upgrade ${index + 1}`} onClick={() => removeUpgrade(index)}>×</button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}

          {formError && <p role="alert" style={{ color: 'var(--status-danger)', margin: '8px 0 0' }}>{formError}</p>}
          <div className="form-actions">
            <button className="btn btn-outline" type="button" onClick={closeForm}>Batal</button>
            <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Menyimpan...' : editing ? 'Simpan perubahan' : 'Simpan produk'}</button>
          </div>
        </form>
      )}

      <div className="filter-tabs" role="tablist" aria-label="Jenis produk">
        {tabs.map((tab) => (
          <button className={`filter-tab ${activeTab === tab.label ? 'active' : ''}`} key={tab.label} onClick={() => setActiveTab(tab.label)} type="button" role="tab" aria-selected={activeTab === tab.label}>
            {tab.label}<span className="count">{items.filter(tab.match).length}</span>
          </button>
        ))}
      </div>

      <section>
        <div className="section-heading">
          <div><h2 className="section-title">Katalog produk</h2><p className="card-subtitle">{loading ? 'Memuat produk...' : `${visibleProducts.length} produk ditemukan`}</p></div>
          <span className="inventory-note"><i /> Terhubung ke database</span>
        </div>

        {error && <div className="card"><p className="intro-copy">{error}</p><button className="btn btn-outline" type="button" onClick={() => load()}>Coba lagi</button></div>}

        {loading ? <AdminProductsSkeleton count={12} /> : <div className="products-grid">
          {pagedProducts.map((product, index) => (
            <article className="product-card" key={product.id}>
              <div className={`product-card-image product-visual product-visual-${index % 4}`} style={{ position: 'relative', overflow: 'hidden' }}>
                {product.image && <img src={product.image} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}
                <span className="product-visual-mark">{product.type === 'prebuilt_pc' ? 'RC' : product.category.slice(0, 3).toUpperCase()}</span>
                <span className="product-card-badge"><StatusBadge status={product.status} /></span>
              </div>
              <div className="product-card-body">
                <p className="product-card-category">{product.category}{product.brand ? ` · ${product.brand}` : ''}</p>
                <h3 className="product-card-name">{product.name}</h3>
                <p className="product-card-price">{formatRupiah(product.price)}</p>
                <div className="product-card-footer">
                  <span className="product-card-stock"><i className={`dot ${product.stock <= 5 ? 'low' : ''}`} />{product.stock === 0 ? 'Stok habis' : `${product.stock} unit tersedia`}</span>
                  <span style={{ display: 'flex', gap: 6 }}>
                    <button className="product-card-action-btn edit" type="button" title={`Edit ${product.name}`} aria-label={`Edit ${product.name}`} onClick={() => openEdit(product)}><Icon name="edit" /></button>
                    <button className="btn btn-outline" type="button" style={{ padding: '4px 10px', fontSize: 12 }} aria-label={`Hapus ${product.name}`} onClick={() => removeProduct(product)}>Hapus</button>
                  </span>
                </div>
              </div>
            </article>
          ))}
        </div>}

        {!loading && !error && visibleProducts.length === 0 && <p className="intro-copy">Tidak ada produk yang cocok.</p>}

        {!loading && !error && totalPages > 1 && (
          <div className="pagination">
            <span className="pagination-info">Menampilkan {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, visibleProducts.length)} dari {visibleProducts.length} produk</span>
            <div className="pagination-buttons">
              <button className="pagination-btn" type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} aria-label="Halaman sebelumnya">‹</button>
              {pageNumbers.map((number, index) => {
                const previous = pageNumbers[index - 1]
                const gap = previous !== undefined && number - previous > 1
                return (
                  <span key={number} style={{ display: 'contents' }}>
                    {gap && <span className="pagination-info">…</span>}
                    <button className={`pagination-btn ${number === currentPage ? 'active' : ''}`} type="button" aria-current={number === currentPage ? 'page' : undefined} onClick={() => setPage(number)}>{number}</button>
                  </span>
                )
              })}
              <button className="pagination-btn" type="button" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)} aria-label="Halaman berikutnya">›</button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}