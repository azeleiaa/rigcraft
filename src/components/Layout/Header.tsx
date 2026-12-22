import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { adminApi } from '../../lib/api'
import { orderView, type OrderView } from '../../lib/adminMapper'
import { formatRupiah } from '../../storefront/data'
import { StatusBadge } from '../DashboardUI'

interface HeaderProps {
  title: string
  subtitle: string
  searchPlaceholder?: string
  demo?: boolean
  onMenuToggle?: () => void
}

// Status pesanan yang dianggap masih butuh perhatian admin.
const ACTIVE_STATUSES = ['Menunggu Pembayaran', 'Menunggu Verifikasi Pembayaran', 'Diproses']

export default function Header({ title, subtitle, searchPlaceholder = 'Cari transaksi, produk...', demo = false, onMenuToggle }: HeaderProps) {
  const navigate = useNavigate()
  const currentMonth = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date())
  const [notifications, setNotifications] = useState<OrderView[]>([])
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [search, setSearch] = useState('')
  const notificationRef = useRef<HTMLDivElement>(null)

  // Badge & dropdown dari pesanan aktif yang sebenarnya, bukan angka hardcode.
  useEffect(() => {
    let cancelled = false
    adminApi
      .getOrders()
      .then((res) => {
        if (cancelled) return
        const active = [...(res.data ?? [])]
          .sort((a, b) =>
            new Date(String(b.created_at ?? b.createdAt ?? b.date ?? 0)).getTime() -
            new Date(String(a.created_at ?? a.createdAt ?? a.date ?? 0)).getTime(),
          )
          .map(orderView)
          .filter((order) => ACTIVE_STATUSES.includes(order.status))
          .slice(0, 3)
        setNotifications(active)
      })
      .catch(() => {
        if (!cancelled) setNotifications([])
      })
    return () => { cancelled = true }
  }, [])

  // Tutup dropdown saat klik di luar.
  useEffect(() => {
    if (!notificationsOpen) return
    function handleClick(event: MouseEvent) {
      if (notificationRef.current && !notificationRef.current.contains(event.target as Node)) {
        setNotificationsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [notificationsOpen])

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const query = search.trim()
    if (!query) return
    navigate(/^#?RG-/i.test(query) ? '/pesanan' : '/produk')
  }

  return (
    <header className="header">
      <button className="header-menu" type="button" onClick={onMenuToggle} aria-label="Buka navigasi">
        <svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
      </button>
      <div className="header-title">
        <h1>{title}{demo && <span className="badge badge-warning header-demo-badge">Data contoh</span>}</h1>
        <p>{subtitle}</p>
      </div>
      <div className="header-actions">
        {/* Search */}
        <form className="header-search" role="search" onSubmit={submitSearch}>
          <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" /></svg>
          <input
            type="text"
            placeholder={searchPlaceholder}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="Cari"
          />
        </form>

        {/* Notification Bell */}
        <div className="header-notification-wrap" ref={notificationRef}>
          <button
            className="header-notification"
            type="button"
            aria-label={`Notifikasi, ${notifications.length} pemberitahuan`}
            aria-expanded={notificationsOpen}
            onClick={() => setNotificationsOpen((open) => !open)}
          >
            <svg viewBox="0 0 24 24"><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 01-3.46 0" /></svg>
            {notifications.length > 0 && <span className="header-notification-badge">{notifications.length}</span>}
          </button>
          {notificationsOpen && (
            <div className="header-notification-menu" role="menu" aria-label="Notifikasi pesanan">
              {notifications.length === 0 ? (
                <p className="header-notification-empty">Tidak ada notifikasi</p>
              ) : (
                notifications.map((order) => (
                  <button
                    key={order.id || order.number}
                    className="header-notification-item"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setNotificationsOpen(false)
                      navigate('/pesanan')
                    }}
                  >
                    <span className="header-notification-item-top">
                      <strong>{order.number}</strong>
                      <StatusBadge status={order.status} />
                    </span>
                    <span className="header-notification-item-meta">
                      <span>{order.customer}</span>
                      <b>{formatRupiah(order.total)}</b>
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Date */}
        <div className="header-date">
          <svg viewBox="0 0 24 24">
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
            <line x1="16" y1="2" x2="16" y2="6" />
            <line x1="8" y1="2" x2="8" y2="6" />
            <line x1="3" y1="10" x2="21" y2="10" />
          </svg>
          {currentMonth}
        </div>
      </div>
    </header>
  )
}
