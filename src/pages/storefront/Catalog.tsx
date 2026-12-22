import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { productsApi, type ProductFacets } from '../../lib/api'
import { ProductCard, StoreBreadcrumb, StoreIcon } from '../../storefront/StorefrontUI'
import { resolveCategoryKey, SPAREPART_CATEGORY_GROUPS } from '../../lib/categories'
import { ProductGridSkeleton } from '../../components/Skeleton'

const PAGE_SIZE = 12

function buildDescription(p: any): string {
  if (p.description) return String(p.description)
  const specs = p.specs && typeof p.specs === 'object' ? p.specs : {}
  const parts = Object.entries(specs)
    .filter(([, v]) => typeof v === 'string' || typeof v === 'number')
    .map(([k, v]) => (k === 'powerWattage' ? `${v}W` : String(v)))
  return parts.slice(0, 4).join(' · ')
}

// Ubah bentuk data backend agar cocok dengan yang dibaca ProductCard
function mapProduct(p: any) {
  const id = String(p._id ?? p.id ?? '')
  const hasStock = p.stock === undefined || p.stock === null || Number(p.stock) > 0
  const isActive = p.status === undefined || p.status === 'Aktif' || p.status === 'Tersedia'
  return {
    ...p,
    id,
    slug: id,
    name: p.name ?? '',
    description: buildDescription(p),
    category: p.category ?? '',
    brand: p.brand ?? '',
    price: Number(p.price ?? 0),
    image: p.image ?? p.image_url ?? '',
    status: isActive && hasStock ? 'Tersedia' : 'Habis',
  }
}
type MappedProduct = ReturnType<typeof mapProduct>

export default function Catalog() {
  const [params, setParams] = useSearchParams()
  const [activeCategories, setActiveCategories] = useState<string[]>(() => {
    const key = resolveCategoryKey(params.get('kategori'))
    return key ? [key] : []
  })
  const [activeBrands, setActiveBrands] = useState<string[]>([])
  const [maximumPrice, setMaximumPrice] = useState('50000000')
  const [debouncedMaxPrice, setDebouncedMaxPrice] = useState('50000000')
  const [sort, setSort] = useState('lowest')
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [page, setPage] = useState(1)
  const [products, setProducts] = useState<MappedProduct[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [facets, setFacets] = useState<ProductFacets | null>(null)
  const [facetsError, setFacetsError] = useState('')
  const selectedCategory = params.get('kategori')
  const selectedCategoryKey = resolveCategoryKey(selectedCategory)

  // Ambil daftar brand & kategori untuk filter (sekali, tidak perlu semua produk)
  useEffect(() => {
    let cancelled = false
    productsApi.facets('sparepart')
      .then((res) => {
        if (cancelled) return
        setFacets({
          brands: Array.isArray(res.data?.brands) ? res.data.brands : [],
          categories: Array.isArray(res.data?.categories) ? res.data.categories : [],
        })
      })
      .catch((err) => {
        if (!cancelled) setFacetsError(err instanceof Error ? err.message : 'Gagal memuat filter produk.')
      })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!selectedCategoryKey) return
    setActiveCategories((current) => (
      current.length === 1 && current[0] === selectedCategoryKey ? current : [selectedCategoryKey]
    ))
    setPage(1)
  }, [selectedCategoryKey])

  // Debounce pencarian & harga maksimal supaya tidak request tiap ketikan/geseran
  useEffect(() => {
    const nextQuery = query.trim()
    const nextMax = maximumPrice.trim()
    if (nextQuery === debouncedQuery && nextMax === debouncedMaxPrice) return
    const timer = window.setTimeout(() => {
      setDebouncedQuery(nextQuery)
      setDebouncedMaxPrice(nextMax)
      setPage(1)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [query, maximumPrice, debouncedQuery, debouncedMaxPrice])

  // Daftar brand diambil dari facet backend (semua brand yang punya produk)
  const brands = useMemo(
    () => [...(facets?.brands ?? [])].sort((a, b) => a.localeCompare(b)),
    [facets],
  )

  // Petakan kategori grup (CPU/GPU/...) ke nilai kategori asli di MongoDB
  const categoryValues = useMemo(() => {
    if (!facets || activeCategories.length === 0) return []
    return facets.categories.filter((category) => {
      const key = resolveCategoryKey(category)
      return key !== null && activeCategories.includes(key)
    })
  }, [facets, activeCategories])

  // Filter, sorting, dan pagination dikerjakan server (index MongoDB terpakai)
  useEffect(() => {
    if (facetsError) {
      setError(facetsError)
      setLoading(false)
      setProducts([])
      setTotal(0)
      setTotalPages(1)
      return
    }
    if (!facets) return

    if (activeCategories.length > 0 && categoryValues.length === 0) {
      setError('')
      setProducts([])
      setTotal(0)
      setTotalPages(1)
      setLoading(false)
      return
    }

    let cancelled = false
    async function load() {
      setLoading(true)
      setError('')
      try {
        const maxPrice = debouncedMaxPrice.trim() === '' ? undefined : Number(debouncedMaxPrice)
        const res = await productsApi.getAll({
          type: 'sparepart',
          page,
          per_page: PAGE_SIZE,
          sort,
          ...(categoryValues.length ? { category: categoryValues.join(',') } : {}),
          ...(activeBrands.length ? { brand: activeBrands.join(',') } : {}),
          ...(debouncedQuery ? { search: debouncedQuery } : {}),
          ...(maxPrice !== undefined && Number.isFinite(maxPrice) ? { max_price: maxPrice } : {}),
        })
        if (cancelled) return
        const list = Array.isArray(res.data) ? res.data : []
        const meta = res.meta
        const metaTotal = Number(meta?.total ?? list.length)
        const metaPages = Math.max(
          1,
          Number(meta?.total_pages ?? meta?.last_page ?? (Math.ceil(metaTotal / PAGE_SIZE) || 1)),
        )
        setProducts(list.map(mapProduct).filter((p) => p.type !== 'prebuilt_pc'))
        setTotal(metaTotal)
        setTotalPages(metaPages)
        if (page > metaPages) setPage(metaPages)
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Gagal memuat produk.')
          setProducts([])
          setTotal(0)
          setTotalPages(1)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [facets, facetsError, categoryValues, activeBrands, activeCategories, debouncedQuery, debouncedMaxPrice, page, sort])

  const currentPage = Math.min(page, totalPages)
  const pageNumbers = Array.from({ length: totalPages }, (_, index) => index + 1)
    .filter((number) => totalPages <= 7 || number === 1 || number === totalPages || Math.abs(number - currentPage) <= 1)

  function toggleFilter(value: string, current: string[], update: (next: string[]) => void) {
    update(current.includes(value) ? current.filter((item) => item !== value) : [...current, value])
    setPage(1)
  }

  function toggleCategory(key: string) {
    toggleFilter(key, activeCategories, setActiveCategories)
    if (selectedCategory) {
      const nextParams = new URLSearchParams(params)
      nextParams.delete('kategori')
      setParams(nextParams, { replace: true })
    }
  }

  function resetAll() {
    setActiveCategories([])
    setActiveBrands([])
    setMaximumPrice('50000000')
    setDebouncedMaxPrice('50000000')
    setQuery('')
    setDebouncedQuery('')
    setPage(1)
    const nextParams = new URLSearchParams(params)
    nextParams.delete('kategori')
    setParams(nextParams, { replace: true })
  }

  function clearQuery() {
    setQuery('')
    setDebouncedQuery('')
    setPage(1)
  }

  return (
    <>
      <div className="sf-page-title-band">
        <div className="sf-container">
          <StoreBreadcrumb items={[{ label: 'Beranda', to: '/' }, { label: 'Katalog Sparepart' }]} />
          <h1>Katalog Komponen PC</h1>
          <p>Part pilihan, garansi resmi, dan siap dikirim ke seluruh Indonesia.</p>
        </div>
      </div>

      <div className="sf-container sf-catalog-searchbar">
        <label className="sf-bigsearch">
          <StoreIcon name="search" />
          <input
            type="search"
            aria-label="Cari komponen"
            value={query}
            onChange={(event) => {
              const value = event.target.value
              setQuery(value)
              if (value.trim() === '') clearQuery()
            }}
            placeholder="Cari komponen, contoh: RTX 4070, DDR5, Ryzen..."
          />
          {query && (
            <button type="button" className="sf-bigsearch-clear" aria-label="Hapus pencarian" onClick={clearQuery}>✕</button>
          )}
        </label>
      </div>

      <section className="sf-container sf-catalog-layout">
        <aside className="sf-filter-panel">
          <div className="sf-filter-heading">
            <h2>Filter Part</h2>
            <button type="button" onClick={resetAll}>Reset Semua</button>
          </div>
          <fieldset>
            <legend>Kategori</legend>
            {SPAREPART_CATEGORY_GROUPS.map((category) => (
              <label className="sf-check-row" key={category.key}>
                <input type="checkbox" checked={activeCategories.includes(category.key)} onChange={() => toggleCategory(category.key)} />
                <span>{category.label}</span>
              </label>
            ))}
          </fieldset>
          {brands.length > 0 && (
            <fieldset className="sf-filter-brands">
              <legend>Produsen (Brand)</legend>
              <div className="sf-filter-scroll">
                {brands.map((brand) => (
                  <label className="sf-check-row" key={brand}>
                    <input type="checkbox" checked={activeBrands.includes(brand)} onChange={() => toggleFilter(brand, activeBrands, setActiveBrands)} />
                    <span>{brand}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <fieldset>
            <legend>Kisaran Harga</legend>
            <div className="sf-range-value"><span>Rp 0</span><span>{maximumPrice.trim() === '' ? 'Tanpa batas' : Number(maximumPrice).toLocaleString('id-ID')}</span></div>
            <input className="sf-range" type="range" min="500000" max="50000000" step="500000" value={maximumPrice || '50000000'} onChange={(event) => setMaximumPrice(event.target.value)} aria-label="Harga maksimal" />
            <div className="sf-price-inputs">
              <label>Min<input type="number" value="0" readOnly /></label>
              <label>Maks<input type="number" value={maximumPrice} onChange={(event) => setMaximumPrice(event.target.value)} /></label>
            </div>
          </fieldset>
          <div className="sf-filter-help"><StoreIcon name="support" /><span>Butuh rekomendasi part?<Link to="/rakit-pc">Tanya builder kami</Link></span></div>
        </aside>

        <div className="sf-catalog-results">
          <div className="sf-catalog-toolbar">
            <p>Menampilkan <strong>{loading ? '...' : total}</strong> komponen</p>
            <label>Urutkan
              <select value={sort} onChange={(event) => { setSort(event.target.value); setPage(1) }}>
                <option value="lowest">Harga Terendah</option>
                <option value="highest">Harga Tertinggi</option>
              </select>
            </label>
          </div>

          {loading && <ProductGridSkeleton count={12} className="sf-catalog-grid" />}

          {!loading && error && (
            <div className="sf-empty-results"><StoreIcon name="search" /><h2>Gagal memuat produk</h2><p>{error}</p></div>
          )}

          {!loading && !error && (products.length
            ? <div className="sf-product-grid sf-catalog-grid">{products.map((product) => <ProductCard product={product} key={product.id} />)}</div>
            : <div className="sf-empty-results"><StoreIcon name="search" /><h2>Komponen tidak ditemukan</h2><p>Coba ubah kata kunci, kategori, brand, atau kisaran harga.</p></div>)}

          {!loading && !error && totalPages > 1 && (
            <nav className="sf-pagination" aria-label="Halaman katalog">
              <button disabled={currentPage === 1} aria-label="Halaman sebelumnya" onClick={() => setPage(currentPage - 1)}>‹</button>
              {pageNumbers.map((number, index) => {
                const previous = pageNumbers[index - 1]
                const gap = previous !== undefined && number - previous > 1
                return (
                  <span key={number} style={{ display: 'contents' }}>
                    {gap && <span className="sf-pagination-gap" aria-hidden="true">…</span>}
                    <button className={number === currentPage ? 'is-active' : ''} aria-current={number === currentPage ? 'page' : undefined} onClick={() => setPage(number)}>{number}</button>
                  </span>
                )
              })}
              <button disabled={currentPage === totalPages} aria-label="Halaman berikutnya" onClick={() => setPage(currentPage + 1)}>›</button>
            </nav>
          )}
        </div>
      </section>
    </>
  )
}
