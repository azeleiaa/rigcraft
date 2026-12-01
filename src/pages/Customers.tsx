import { useEffect, useMemo, useState } from 'react'
import { adminApi } from '../lib/api'
import { downloadCsv, Icon, PanelHeader, StatusBadge } from '../components/DashboardUI'

interface CustomerRow {
  name: string
  email: string
  orders: number
  spent: number
  joined: string
  segment: 'VIP' | 'Reguler'
}

function loadCustomers(): CustomerRow[] {
  try {
    const saved = window.localStorage.getItem('rigcraft-customers')
    const parsed = saved ? JSON.parse(saved) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

// Agregasi pelanggan dari riwayat pesanan (sumber kebenaran: database orders)
function aggregateFromOrders(orders: any[]): CustomerRow[] {
  const map = new Map<string, { name: string; email: string; orders: number; spent: number; first: string }>()
  const sorted = [...orders].sort((a, b) =>
    new Date(String(a.created_at ?? a.createdAt ?? 0)).getTime() -
    new Date(String(b.created_at ?? b.createdAt ?? 0)).getTime(),
  )
  for (const order of sorted) {
    const email = String(order.customerEmail ?? order.customer_email ?? order.user?.email ?? '').toLowerCase()
    const name = String(order.customerName ?? order.customer_name ?? order.customer ?? order.user?.name ?? 'Pelanggan')
    const key = email || `nama:${name.toLowerCase()}`
    const total = Number(order.totalAmount ?? order.total_amount ?? order.total ?? 0)
    const date = String(order.created_at ?? order.createdAt ?? order.date ?? '')
    const entry = map.get(key) ?? { name, email, orders: 0, spent: 0, first: date }
    entry.orders += 1
    entry.spent += Number.isFinite(total) ? total : 0
    if (!entry.first && date) entry.first = date
    if (entry.name === 'Pelanggan' && name !== 'Pelanggan') entry.name = name
    map.set(key, entry)
  }
  return [...map.values()].map((entry) => ({
    name: entry.name,
    email: entry.email || '-',
    orders: entry.orders,
    spent: entry.spent,
    joined: entry.first
      ? new Date(entry.first).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
      : '-',
    segment: entry.spent >= 50000000 || entry.orders >= 7 ? 'VIP' : 'Reguler',
  }))
}

export default function Customers() {
  const [query, setQuery] = useState('')
  const [rows, setRows] = useState<CustomerRow[]>(loadCustomers)
  const [loading, setLoading] = useState(true)
  const [note, setNote] = useState('')

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      try {
        // Endpoint /admin/users belum ada di backend -> agregasi dari orders
        const res = await adminApi.getOrders()
        if (cancelled) return
        const aggregated = aggregateFromOrders(res.data ?? [])
        setRows(aggregated)
        window.localStorage.setItem('rigcraft-customers', JSON.stringify(aggregated))
        setNote('')
      } catch (err) {
        if (!cancelled) setNote('Gagal memuat dari server, menampilkan data tersimpan.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  const filteredCustomers = rows.filter((customer) =>
    `${customer.name} ${customer.email}`.toLowerCase().includes(query.trim().toLowerCase()),
  )
  const stats = useMemo(() => {
    const vip = rows.filter((row) => row.segment === 'VIP').length
    return [
      { label: 'TOTAL PELANGGAN', value: rows.length.toLocaleString('id-ID') },
      { label: 'TOTAL PESANAN', value: rows.reduce((sum, row) => sum + row.orders, 0).toLocaleString('id-ID') },
      { label: 'PELANGGAN VIP', value: vip.toLocaleString('id-ID') },
    ]
  }, [rows])

  return (
    <div className="page-stack">
      <section className="stats-grid customer-stats">
        {stats.map((stat) => (
          <article className="stat-card" key={stat.label}>
            <p className="stat-card-label">{stat.label}</p>
            <p className="stat-card-value">{loading ? '...' : stat.value}</p>
          </article>
        ))}
      </section>
      <section className="card table-card">
        <PanelHeader
          title="Pelanggan"
          note={loading ? 'Memuat dari data pesanan...' : `Diagregasi dari ${rows.length} pelanggan unik di database pesanan`}
          action={<span className="customer-total"><Icon name="users" /> {loading ? '...' : `${rows.length} pelanggan`}</span>}
        />
        {note && <p className="intro-copy" role="status">{note}</p>}
        <div className="table-toolbar"><div className="toolbar-search"><Icon name="search" /><input aria-label="Cari pelanggan" placeholder="Cari nama atau email" value={query} onChange={(event) => setQuery(event.target.value)} /></div><button className="btn btn-outline" type="button" onClick={() => downloadCsv('rigcraft-pelanggan.csv', [['Nama', 'Email', 'Pesanan', 'Total belanja (Rp)', 'Bergabung', 'Segmen'], ...filteredCustomers.map((customer) => [customer.name, customer.email, customer.orders, customer.spent, customer.joined, customer.segment])])}><Icon name="download" /> Ekspor</button></div>
        <div className="table-scroll"><table className="data-table"><thead><tr><th>Nama pelanggan</th><th>Pesanan</th><th>Total belanja</th><th>Bergabung</th><th>Segmen</th><th aria-label="Aksi" /></tr></thead><tbody>{filteredCustomers.length ? filteredCustomers.map((customer) => <tr key={`${customer.email}-${customer.name}`}><td><div className="customer-cell"><span className="customer-avatar">{customer.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span><span><span className="cell-primary">{customer.name}</span><span className="cell-secondary">{customer.email}</span></span></div></td><td>{customer.orders}</td><td className="price">Rp {customer.spent.toLocaleString('id-ID')}</td><td className="text-secondary">{customer.joined}</td><td><StatusBadge status={customer.segment} /></td><td><button className="action-icon" aria-label={`Opsi ${customer.name}`} title="Opsi pelanggan" type="button"><Icon name="more" /></button></td></tr>) : <tr><td className="empty-state" colSpan={6}>{loading ? 'Memuat...' : 'Pelanggan tidak ditemukan.'}</td></tr>}</tbody></table></div>
        <div className="pagination"><span className="pagination-info">Menampilkan {filteredCustomers.length} pelanggan</span><div className="pagination-buttons"><button className="pagination-btn active" type="button">1</button></div></div>
      </section>
    </div>
  )
}
