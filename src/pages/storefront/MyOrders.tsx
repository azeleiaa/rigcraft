import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ordersApi } from '../../lib/api'
import { formatRupiah } from '../../storefront/data'
import { StoreBreadcrumb, StoreIcon } from '../../storefront/StorefrontUI'

interface MyOrder {
  id: string
  number: string
  total: number
  status: string
  date: string
  items: Array<{ name: string; quantity: number }>
}

function toMyOrder(o: any): MyOrder {
  const date = o.created_at ?? o.createdAt ?? o.date
  return {
    id: String(o._id ?? o.id ?? ''),
    number: String(o.orderNumber ?? o.order_number ?? o.id ?? '-'),
    total: Number(o.totalAmount ?? o.total_amount ?? o.total ?? 0),
    status: String(o.status ?? '-'),
    date: date ? new Date(String(date)).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '-',
    items: Array.isArray(o.items) ? o.items.map((item: any) => ({ name: String(item?.name ?? '-'), quantity: Number(item?.quantity ?? 1) })) : [],
  }
}

export default function MyOrders() {
  const [orders, setOrders] = useState<MyOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [cancellingId, setCancellingId] = useState<string | null>(null)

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

  async function cancelOrder(order: MyOrder) {
    if (!['Diproses', 'Menunggu Pembayaran'].includes(order.status)) return
    if (!window.confirm(`Batalkan pesanan ${order.number}?`)) return
    setCancellingId(order.id)
    setNotice('')
    try {
      await ordersApi.cancelOrder(order.id)
      setOrders((current) => current.map((item) => (item.id === order.id ? { ...item, status: 'Dibatalkan' } : item)))
      setNotice(`Pesanan ${order.number} dibatalkan.`)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal membatalkan pesanan.')
    } finally {
      setCancellingId(null)
    }
  }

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
        <div className="sf-cart-layout">
          <div className="sf-cart-lines">
            {orders.map((order) => (
              <article className="sf-cart-item" key={order.id}>
                <div className="sf-cart-product">
                  <strong>{order.number}</strong>
                  <span>{order.date} · {order.status}</span>
                  <small>{order.items.map((item) => `${item.name} ×${item.quantity}`).join(' · ') || 'Tidak ada item'}</small>
                </div>
                <strong className="sf-cart-line-total">{formatRupiah(order.total)}</strong>
                {['Diproses', 'Menunggu Pembayaran'].includes(order.status) && (
                  <button
                    className="sf-remove-item"
                    type="button"
                    aria-label={`Batalkan pesanan ${order.number}`}
                    onClick={() => cancelOrder(order)}
                    disabled={cancellingId === order.id}
                  >
                    {cancellingId === order.id ? '...' : 'Batalkan'}
                  </button>
                )}
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
