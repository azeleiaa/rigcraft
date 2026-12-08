import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { productsApi } from '../../lib/api'
import { SPAREPART_CATEGORY_GROUPS, productMatchesCategory, resolveCategoryKey } from '../../lib/categories'
import { mapProduct, type MappedProduct } from '../../lib/productMapper'
import { ProductGridSkeleton } from '../../components/Skeleton'
import { ProductCard, StoreBreadcrumb, StoreIcon } from '../../storefront/StorefrontUI'

const PAGE_SIZE = 12

export default function Catalog() {
  const [params, setParams] = useSearchParams()
  const [activeCategories, setActiveCategories] = useState<string[]>(() => {
    const key = resolveCategoryKey(params.get('kategori'))
    return key ? [key] : []
  })
  const [activeBrands, setActiveBrands] = useState<string[]>([])
  const [maximumPrice, setMaximumPrice] = useState('')
  const [sort, setSort] = useState('lowest')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [products, setProducts] = useState<MappedProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const selectedCategory = params.get('kategori')
  const selectedCategoryKey = resolveCategoryKey(selectedCategory)

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setError('')
      try {
        const list = await productsApi.getAllProducts({ type: 'sparepart' })
        if (cancelled) return
        setProducts(list.map(mapProduct).filter((p) => p.type !== 'prebuilt_pc'))
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Gagal memuat produk.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!selectedCategoryKey) return
    setActiveCategories([selectedCategoryKey])
  }, [selectedCategoryKey])

  // Daftar brand diambil dari data yang benar-benar ada
  const brands = useMemo(
    () => Array.from(new Set(products.map((p) => p.brand).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
    [products],
  )

  const maxCatalogPrice = useMemo(
    () => Math.max(500000, ...products.map((product) => product.price)),
    [products],
  )
  const effectiveMaxPrice = maximumPrice === '' ? maxCatalogPrice : Number(maximumPrice || 0)

  const visibleProducts = useMemo(() => {
    const filtered = products.filter((product) => {
      const category = String(product.category).toLowerCase()
      const searchText = `${product.name} ${product.description} ${product.category} ${product.brand}`.toLowerCase()
      const matchesSearch = searchText.includes(query.trim().toLowerCase())
      const matchesPrice = product.price <= effectiveMaxPrice
      const matchesCategory =
        activeCategories.length === 0 ||
        activeCategories.some((key) => productMatchesCategory(product.category, key))
      const matchesSelected = !selectedCategory
        || (selectedCategoryKey
          ? productMatchesCategory(product.category, selectedCategoryKey)
          : category.includes(selectedCategory.toLowerCase()))
      const matchesBrand = activeBrands.length === 0 || activeBrands.includes(product.brand)
      return matchesSearch && matchesPrice && matchesCategory && matchesSelected && matchesBrand
    })
    return [...filtered].sort((left, right) => sort === 'highest' ? right.price - left.price : left.price - right.price)
  }, [products, activeBrands, activeCategories, effectiveMaxPrice, query, selectedCategory, selectedCategoryKey, sort])

  const totalPages = Math.max(1, Math.ceil(visibleProducts.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const pagedProducts = visibleProducts.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
  const pageNumbers = Array.from({ length: totalPages }, (_, index) => index + 1)
    .filter((number) => totalPages <= 7 || number === 1 || number === totalPages || Math.abs(number - currentPage) <= 1)

  // Kembali ke halaman 1 setiap filter berubah
  useEffect(() => { setPage(1) }, [activeBrands, activeCategories, effectiveMaxPrice, query, selectedCategory, sort])

  function toggleFilter(value: string, current: string[], update: (next: string[]) => void) {
    update(current.includes(value) ? current.filter((item) => item !== value) : [...current, value])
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
    setMaximumPrice('')
    setQuery('')
    const nextParams = new URLSearchParams(params)
    nextParams.delete('kategori')
    setParams(nextParams, { replace: true })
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
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari komponen, contoh: RTX 4070, DDR5, Ryzen..."
          />
          {query && (
            <button type="button" className="sf-bigsearch-clear" aria-label="Hapus pencarian" onClick={() => setQuery('')}>✕</button>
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
          <fieldset>
            <legend>Produsen (Brand)</legend>
            {brands.map((brand) => (
              <label className="sf-check-row" key={brand}>
                <input type="checkbox" checked={activeBrands.includes(brand)} onChange={() => toggleFilter(brand, activeBrands, setActiveBrands)} />
                <span>{brand}</span>
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>Kisaran Harga</legend>
            <div className="sf-range-value"><span>Rp 0</span><span>{Number(effectiveMaxPrice).toLocaleString('id-ID')}</span></div>
            <input className="sf-range" type="range" min="500000" max={maxCatalogPrice} step="500000" value={Math.min(effectiveMaxPrice, maxCatalogPrice)} onChange={(event) => setMaximumPrice(event.target.value)} aria-label="Harga maksimal" />
            <div className="sf-price-inputs">
              <label>Min<input type="number" value="0" readOnly /></label>
              <label>Maks<input type="number" value={effectiveMaxPrice} onChange={(event) => setMaximumPrice(event.target.value)} /></label>
            </div>
          </fieldset>
          <div className="sf-filter-help"><StoreIcon name="support" /><span>Butuh rekomendasi part?<Link to="/rakit-pc">Tanya builder kami</Link></span></div>
        </aside>

        <div className="sf-catalog-results">
          <div className="sf-catalog-toolbar">
            <p>Menampilkan <strong>{loading ? '...' : visibleProducts.length}</strong> komponen</p>
            <label>Urutkan
              <select value={sort} onChange={(event) => setSort(event.target.value)}>
                <option value="lowest">Harga Terendah</option>
                <option value="highest">Harga Tertinggi</option>
              </select>
            </label>
          </div>

          {loading && <ProductGridSkeleton count={12} className="sf-catalog-grid" />}

          {!loading && error && (
            <div className="sf-empty-results"><StoreIcon name="search" /><h2>Gagal memuat produk</h2><p>{error}</p></div>
          )}

          {!loading && !error && (pagedProducts.length
            ? <div className="sf-product-grid sf-catalog-grid">{pagedProducts.map((product) => <ProductCard product={product} key={product.id} />)}</div>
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
