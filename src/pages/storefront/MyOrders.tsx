import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ordersApi, reviewsApi } from '../../lib/api'
import { moneyToNumber } from '../../lib/adminMapper'
import { formatRupiah } from '../../storefront/data'
import { StoreBreadcrumb, StoreIcon } from '../../storefront/StorefrontUI'
import { StatusBadge } from '../../components/DashboardUI'

interface MyOrderItem {
  productId: string
  name: string
  quantity: number
}

interface MyOrder {
  id: string
  number: string
  total: number
  status: string
  date: string
  assemblyService: boolean
  courier: string
  address: string
  items: MyOrderItem[]
}

function toMyOrder(o: any): MyOrder {
  const date = o.created_at ?? o.createdAt ?? o.date
  const shipping = o.shippingDetails ?? o.shipping_details ?? {}
  return {
    id: String(o._id ?? o.id ?? ''),
    number: String(o.orderNumber ?? o.order_number ?? o.id ?? '-'),
    total: moneyToNumber(o.totalAmount ?? o.total_amount ?? o.total ?? 0),
    status: String(o.status ?? '-'),
    date: date ? new Date(String(date)).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '-',
    assemblyService: Boolean(o.assemblyService ?? o.assembly_service),
    courier: String(shipping.courier ?? ''),
    address: String(shipping.address ?? ''),
    items: Array.isArray(o.items)
      ? o.items.map((item: any) => ({
          productId: String(item?.productId ?? item?.product_id ?? ''),
          name: String(item?.name ?? item?.productName ?? item?.product?.name ?? '-'),
          quantity: Number(item?.quantity ?? 1),
        }))
      : [],
  }
}

const STATUS_FILTERS: Array<{ label: string; match: (status: string) => boolean }> = [
  { label: 'Semua', match: () => true },
  { label: 'Perlu dibayar', match: (status) => status === 'Menunggu Pembayaran' },
  { label: 'Verifikasi', match: (status) => status === 'Menunggu Verifikasi Pembayaran' },
  { label: 'Diproses', match: (status) => status === 'Diproses' || status === 'Dikirim' },
  { label: 'Selesai', match: (status) => status === 'Selesai' },
  { label: 'Dibatalkan', match: (status) => status === 'Dibatalkan' },
]

const REVIEWABLE_STATUSES = ['Diproses', 'Dikirim', 'Selesai']
const CANCELABLE_STATUSES = ['Diproses', 'Menunggu Pembayaran', 'Menunggu Verifikasi Pembayaran']
const PROOF_STATUSES = ['Menunggu Pembayaran', 'Menunggu Verifikasi Pembayaran']

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.size > 2 * 1024 * 1024) {
      reject(new Error('Ukuran gambar maksimal 2MB.'))
      return
    }
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('Gagal membaca gambar.'))
    reader.readAsDataURL(file)
  })
}

// Midtrans Snap (popup bayar). Client key publik, aman di frontend.
const MIDTRANS_CLIENT_KEY = import.meta.env.VITE_MIDTRANS_CLIENT_KEY || ''
const MIDTRANS_IS_PRODUCTION = String(import.meta.env.VITE_MIDTRANS_IS_PRODUCTION ?? 'false').toLowerCase() === 'true'

function loadSnapScript(): Promise<any> {
  if (typeof window !== 'undefined' && (window as any).snap) return Promise.resolve((window as any).snap)
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = MIDTRANS_IS_PRODUCTION
      ? 'https://app.midtrans.com/snap/snap.js'
      : 'https://app.sandbox.midtrans.com/snap/snap.js'
    if (MIDTRANS_CLIENT_KEY) script.setAttribute('data-client-key', MIDTRANS_CLIENT_KEY)
    script.onload = () => resolve((window as any).snap)
    script.onerror = () => reject(new Error('Gagal memuat Midtrans Snap.'))
    document.body.appendChild(script)
  })
}

function itemReviewKey(orderId: string, item: MyOrderItem, index: number) {
  return `${orderId}:${item.productId || item.name}:${index}`
}

export default function MyOrders() {
  const [orders, setOrders] = useState<MyOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [cancellingId, setCancellingId] = useState<string | null>(null)
  const [payingId, setPayingId] = useState<string | null>(null)
  const [activeFilter, setActiveFilter] = useState('Semua')
  const [detailOrder, setDetailOrder] = useState<MyOrder | null>(null)

  // Form ulasan di dalam popup detail pesanan.
  const [reviewKey, setReviewKey] = useState('')
  const [reviewProductId, setReviewProductId] = useState('')
  const [reviewRating, setReviewRating] = useState(5)
  const [reviewComment, setReviewComment] = useState('')
  const [reviewNotice, setReviewNotice] = useState('')
  const [reviewSubmitting, setReviewSubmitting] = useState(false)
  const [reviewedKeys, setReviewedKeys] = useState<string[]>([])

  // Upload bukti pembayaran QRIS dari popup detail pesanan.
  const [proofDataUrl, setProofDataUrl] = useState('')
  const [proofFileName, setProofFileName] = useState('')
  const [proofNotice, setProofNotice] = useState('')
  const [proofBusy, setProofBusy] = useState(false)

  async function onProofFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setProofNotice('')
    try {
      const dataUrl = await readFileAsDataUrl(file)
      setProofDataUrl(dataUrl)
      setProofFileName(file.name)
    } catch (err) {
      setProofNotice(err instanceof Error ? err.message : 'Gagal membaca gambar.')
    }
  }

  async function submitProof(order: MyOrder) {
    if (!proofDataUrl) {
      setProofNotice('Pilih foto bukti transfer dulu.')
      return
    }
    setProofBusy(true)
    setProofNotice('')
    try {
      await ordersApi.uploadProof(order.id, proofDataUrl)
      const updated: MyOrder = { ...order, status: 'Menunggu Verifikasi Pembayaran' }
      setOrders((current) => current.map((item) => (item.id === order.id ? updated : item)))
      setDetailOrder(updated)
      setProofDataUrl('')
      setProofFileName('')
      setProofNotice('Bukti pembayaran terkirim. Menunggu verifikasi admin.')
    } catch (err) {
      setProofNotice(err instanceof Error ? err.message : 'Gagal mengirim bukti pembayaran.')
    } finally {
      setProofBusy(false)
    }
  }

  async function load() {
    setLoading(true)
    setError('')
    try {
      const res = await ordersApi.getMyOrders()
      setOrders((res.data ?? []).map(toMyOrder))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat pesanan.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  // Kunci scroll + tutup popup dengan Escape.
  useEffect(() => {
    if (!detailOrder) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setDetailOrder(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [detailOrder])

  function openDetail(order: MyOrder) {
    setDetailOrder(order)
    setReviewKey('')
    setReviewNotice('')
    setProofDataUrl('')
    setProofFileName('')
    setProofNotice('')
  }

  function openReview(order: MyOrder, item: MyOrderItem, index: number) {
    const key = itemReviewKey(order.id, item, index)
    if (reviewKey === key) {
      setReviewKey('')
      return
    }
    setReviewKey(key)
    setReviewProductId(item.productId)
    setReviewRating(5)
    setReviewComment('')
    setReviewNotice('')
  }

  async function submitReview(event: FormEvent<HTMLFormElement>, key: string, item: MyOrderItem) {
    event.preventDefault()
    if (!reviewComment.trim()) {
      setReviewNotice('Tulis komentar dulu sebelum mengirim ulasan.')
      return
    }
    setReviewSubmitting(true)
    setReviewNotice('')
    try {
      await reviewsApi.submit(reviewProductId, reviewRating, reviewComment.trim())
      setReviewedKeys((current) => [...current, key])
      setReviewKey('')
      setNotice(`Ulasan untuk ${item.name} berhasil dikirim. Terima kasih!`)
    } catch (err) {
      setReviewNotice(err instanceof Error ? err.message : 'Ulasan gagal dikirim. Coba lagi.')
    } finally {
      setReviewSubmitting(false)
    }
  }

  async function cancelOrder(order: MyOrder) {
    if (!CANCELABLE_STATUSES.includes(order.status)) return
    if (!window.confirm(`Batalkan pesanan ${order.number}?`)) return
    setCancellingId(order.id)
    setNotice('')
    try {
      await ordersApi.cancelOrder(order.id)
      setOrders((current) => current.map((item) => (item.id === order.id ? { ...item, status: 'Dibatalkan' } : item)))
      setNotice(`Pesanan ${order.number} dibatalkan.`)
      setDetailOrder(null)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal membatalkan pesanan.')
    } finally {
      setCancellingId(null)
    }
  }

  async function payAgain(order: MyOrder) {
    setPayingId(order.id)
    setNotice('')
    try {
      const res = await ordersApi.snapToken(order.id)
      const data: any = res.data ?? {}
      const token = data.snapToken ?? data.snap_token ?? data.token ?? ''
      if (!token) throw new Error('Token pembayaran tidak tersedia untuk pesanan ini.')
      const snap = await loadSnapScript()
      snap.pay(token, {
        onSuccess: () => { setNotice(`Pembayaran ${order.number} berhasil.`); load() },
        onPending: () => { setNotice(`Pembayaran ${order.number} menunggu penyelesaian.`); load() },
        onError: () => setNotice(`Pembayaran ${order.number} gagal. Coba lagi.`),
        onClose: () => setNotice('Popup pembayaran ditutup sebelum selesai.'),
      })
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal membuka pembayaran.')
    } finally {
      setPayingId(null)
    }
  }

  const activeMatcher = STATUS_FILTERS.find((filter) => filter.label === activeFilter)?.match ?? (() => true)
  const visibleOrders = orders.filter((order) => activeMatcher(order.status))

  return (
    <div className="sf-container sf-flow-page">
      <StoreBreadcrumb items={[{ label: 'Beranda', to: '/' }, { label: 'Pesanan Saya' }]} />
      <div className="sf-flow-heading">
        <div><span className="sf-eyebrow">RIWAYAT TRANSAKSI</span><h1>Pesanan Saya</h1></div>
      </div>

      {notice && <p className="sf-cart-note" role="status">{notice}</p>}

      {loading && <div className="sf-empty-results"><StoreIcon name="search" /><h2>Memuat pesanan...</h2></div>}
      {!loading && error && <div className="sf-empty-results"><StoreIcon name="search" /><h2>Gagal memuat pesanan</h2><p>{error}</p></div>}
      {!loading && !error && orders.length === 0 && (
        <div className="sf-empty-cart">
          <span className="sf-empty-cart-icon"><StoreIcon name="card" /></span>
          <h2>Belum ada pesanan</h2>
          <p>Pesanan yang kamu buat lewat checkout akan muncul di sini.</p>
          <Link className="sf-button" to="/katalog">Jelajahi katalog <StoreIcon name="arrow" /></Link>
        </div>
      )}
      {!loading && !error && orders.length > 0 && (
        <>
          <div className="filter-tabs order-filters" role="tablist" aria-label="Filter status pesanan">
            {STATUS_FILTERS.map((filter) => (
              <button
                className={`filter-tab ${activeFilter === filter.label ? 'active' : ''}`}
                key={filter.label}
                type="button"
                role="tab"
                aria-selected={activeFilter === filter.label}
                onClick={() => setActiveFilter(filter.label)}
              >
                {filter.label}
                <span className="count">{orders.filter((order) => filter.match(order.status)).length}</span>
              </button>
            ))}
          </div>

          <div className="sf-cart-lines">
            {visibleOrders.length === 0 && (
              <p className="sf-cart-note">Tidak ada pesanan dengan status ini.</p>
            )}
            {visibleOrders.map((order) => {
              const units = order.items.reduce((sum, item) => sum + item.quantity, 0)
              return (
                <article className="sf-cart-item sf-order-card" key={order.id || order.number}>
                  <header className="sf-order-head">
                    <strong className="sf-order-number">{order.number}</strong>
                    <StatusBadge status={order.status} />
                  </header>

                  <div className="sf-order-meta">
                    <span>{order.date}</span>
                    <strong className="sf-cart-line-total">{formatRupiah(order.total)}</strong>
                  </div>

                  <p className="sf-order-summary-line">
                    {order.items.length} produk · {units} unit
                    {order.assemblyService ? ' · termasuk perakitan' : ''}
                  </p>

                  <div className="sf-order-actions">
                    <button className="sf-button sf-button-small sf-button-outline" type="button" onClick={() => openDetail(order)}>
                      Lihat detail
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        </>
      )}

      {detailOrder && (
        <div className="sf-modal-overlay" role="presentation" onClick={() => setDetailOrder(null)}>
          <section className="sf-order-modal" role="dialog" aria-modal="true" aria-label={`Detail pesanan ${detailOrder.number}`} onClick={(event) => event.stopPropagation()}>
            <header className="sf-order-modal-head">
              <div>
                <span className="sf-eyebrow">DETAIL PESANAN</span>
                <h2>{detailOrder.number}</h2>
              </div>
              <button className="sf-order-modal-close" type="button" aria-label="Tutup detail pesanan" onClick={() => setDetailOrder(null)}>×</button>
            </header>

            <div className="sf-order-modal-meta">
              <div><small>Tanggal</small><span>{detailOrder.date}</span></div>
              <div><small>Total</small><strong>{formatRupiah(detailOrder.total)}</strong></div>
              <StatusBadge status={detailOrder.status} />
            </div>

            <div className="sf-order-modal-section">
              <h3>Produk</h3>
              <div className="sf-order-items">
                {detailOrder.items.map((item, index) => {
                  const key = itemReviewKey(detailOrder.id, item, index)
                  const isReviewed = reviewedKeys.includes(key)
                  const canReview = REVIEWABLE_STATUSES.includes(detailOrder.status) && Boolean(item.productId)
                  return (
                    <div className="sf-order-item" key={key}>
                      <div className="sf-order-item-line">
                        <span>{item.name} ×{item.quantity}</span>
                        {canReview && !isReviewed && (
                          <button className="sf-order-review-link" type="button" onClick={() => openReview(detailOrder, item, index)}>
                            {reviewKey === key ? 'Tutup' : 'Tulis ulasan'}
                          </button>
                        )}
                        {isReviewed && <span className="sf-order-reviewed">✓ Sudah diulas</span>}
                      </div>

                      {reviewKey === key && (
                        <form className="sf-order-review" onSubmit={(event) => submitReview(event, key, item)}>
                          <div className="sf-review-stars" role="radiogroup" aria-label="Rating ulasan">
                            {[1, 2, 3, 4, 5].map((value) => (
                              <button
                                key={value}
                                type="button"
                                role="radio"
                                aria-checked={reviewRating === value}
                                aria-label={`${value} bintang`}
                                className={value <= reviewRating ? 'is-active' : ''}
                                onClick={() => setReviewRating(value)}
                              >
                                ★
                              </button>
                            ))}
                          </div>
                          <textarea
                            value={reviewComment}
                            onChange={(event) => setReviewComment(event.target.value)}
                            placeholder={`Bagaimana pengalamanmu memakai ${item.name}?`}
                            rows={3}
                            maxLength={1000}
                            required
                          />
                          {reviewNotice && <p className="sf-form-notice" role="alert">{reviewNotice}</p>}
                          <div className="sf-order-review-actions">
                            <button className="sf-button sf-button-small" type="submit" disabled={reviewSubmitting}>
                              {reviewSubmitting ? 'Mengirim...' : 'Kirim ulasan'}
                            </button>
                            <button className="sf-text-link" type="button" onClick={() => setReviewKey('')}>Batal</button>
                          </div>
                        </form>
                      )}
                    </div>
                  )
                })}
                {detailOrder.assemblyService && <span>+ Jasa rakit &amp; instalasi OS</span>}
              </div>
            </div>

            {PROOF_STATUSES.includes(detailOrder.status) && (
              <div className="sf-order-modal-section">
                <h3>Pembayaran QRIS</h3>
                <p className="sf-order-modal-text">
                  {detailOrder.status === 'Menunggu Pembayaran'
                    ? 'Belum ada bukti pembayaran. Scan QRIS toko, bayar sesuai total, lalu unggah foto bukti transfer.'
                    : 'Bukti pembayaran sudah terkirim dan sedang menunggu verifikasi admin. Kamu masih bisa mengganti bukti jika salah unggah.'}
                </p>
                <div className="sf-order-proof-row">
                  <label className="sf-proof-upload">
                    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={onProofFile} />
                    <span>{proofFileName ? 'Ganti foto bukti' : 'Pilih foto bukti transfer'}</span>
                  </label>
                  {proofFileName && <small className="sf-proof-filename">{proofFileName}</small>}
                </div>
                {proofNotice && <p className="sf-form-notice" role="status">{proofNotice}</p>}
                <button
                  className="sf-button sf-button-small"
                  type="button"
                  onClick={() => submitProof(detailOrder)}
                  disabled={proofBusy || !proofDataUrl}
                >
                  {proofBusy ? 'Mengirim...' : detailOrder.status === 'Menunggu Pembayaran' ? 'Kirim bukti pembayaran' : 'Kirim ulang bukti'}
                </button>
              </div>
            )}

            {(detailOrder.address || detailOrder.courier) && (
              <div className="sf-order-modal-section">
                <h3>Pengiriman</h3>
                {detailOrder.courier && <p className="sf-order-modal-text">{detailOrder.courier}</p>}
                {detailOrder.address && <p className="sf-order-modal-text">{detailOrder.address}</p>}
              </div>
            )}

            <div className="sf-order-modal-actions">
              <button className="sf-button sf-button-small sf-button-outline" type="button" onClick={() => setDetailOrder(null)}>
                Tutup
              </button>
              {CANCELABLE_STATUSES.includes(detailOrder.status) && (
                <button className="sf-button sf-button-small sf-button-danger" type="button" onClick={() => cancelOrder(detailOrder)} disabled={cancellingId === detailOrder.id}>
                  {cancellingId === detailOrder.id ? 'Membatalkan...' : 'Batalkan pesanan'}
                </button>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
