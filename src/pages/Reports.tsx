import { useEffect, useMemo, useState } from 'react'
import { adminApi } from '../lib/api'
import { moneyToNumber } from '../lib/adminMapper'
import { downloadCsv, Icon, PanelHeader } from '../components/DashboardUI'

interface MonthBucket { month: string; value: number }
interface MethodRow { name: string; percentage: number; color: string }
interface PerfRow { product: string; sold: number; revenue: string; revenueRaw: number; trend: 'up' | 'down' | 'neutral' }

const METHOD_COLORS = ['#00E5FF', '#3B82F6', '#EF4444', 'var(--accent)']

export default function Reports() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [months, setMonths] = useState<MonthBucket[]>([])
  const [methods, setMethods] = useState<MethodRow[]>([])
  const [perf, setPerf] = useState<PerfRow[]>([])
  const [totalRevenue, setTotalRevenue] = useState(0)
  const [totalOrders, setTotalOrders] = useState(0)

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setError('')
      try {
        const [statsRes, ordersRes] = await Promise.all([adminApi.getStats(), adminApi.getOrders()])
        if (cancelled) return
        const d = statsRes?.data ?? statsRes
        const orders: any[] = ordersRes?.data ?? []

        // Pendapatan per bulan dari orders (12 bulan terakhir)
        const buckets = new Map<string, number>()
        for (const order of orders) {
          if (order.status === 'Dibatalkan') continue
          const date = new Date(String(order.created_at ?? order.createdAt ?? order.date ?? ''))
          if (Number.isNaN(date.getTime())) continue
          const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
          const total = moneyToNumber(order.totalAmount ?? order.total_amount ?? order.total ?? 0)
          buckets.set(key, (buckets.get(key) ?? 0) + total)
        }
        const keys = [...buckets.keys()].sort().slice(-6)
        setMonths(keys.map((key) => {
          const [year, month] = key.split('-').map(Number)
          return {
            month: new Date(year, month - 1, 1).toLocaleDateString('id-ID', { month: 'short' }),
            value: buckets.get(key) ?? 0,
          }
        }))

        // Metode pembayaran dari orders
        const methodCounts = new Map<string, number>()
        for (const order of orders) {
          if (order.status === 'Dibatalkan') continue
          const method = String(order.paymentMethod ?? order.payment_method ?? 'Transfer Bank')
          methodCounts.set(method, (methodCounts.get(method) ?? 0) + 1)
        }
        const methodTotal = [...methodCounts.values()].reduce((sum, value) => sum + value, 0) || 1
        setMethods([...methodCounts.entries()].map(([name, count], index) => ({
          name,
          percentage: Math.round((count / methodTotal) * 100),
          color: METHOD_COLORS[index % METHOD_COLORS.length],
        })))

        // Performa produk dari item orders
        const perfMap = new Map<string, { sold: number; revenue: number }>()
        for (const order of orders) {
          if (order.status === 'Dibatalkan') continue
          for (const item of order.items ?? []) {
            const name = String(item?.name ?? 'Produk')
            const qty = Number(item?.quantity ?? 1)
            const price = moneyToNumber(item?.priceAtPurchase ?? item?.price ?? 0)
            const entry = perfMap.get(name) ?? { sold: 0, revenue: 0 }
            entry.sold += qty
            entry.revenue += price * qty
            perfMap.set(name, entry)
          }
        }
        setPerf([...perfMap.entries()]
          .sort((a, b) => b[1].revenue - a[1].revenue)
          .slice(0, 5)
          .map(([product, entry]) => ({
            product,
            sold: entry.sold,
            revenueRaw: entry.revenue,
            revenue: entry.revenue >= 1_000_000_000
              ? `Rp ${(entry.revenue / 1_000_000_000).toFixed(2).replace('.', ',')}M`
              : `Rp ${(entry.revenue / 1_000_000).toFixed(1).replace('.', ',')}jt`,
            trend: 'neutral' as const,
          })))

        const stats: any[] = Array.isArray(d?.stats) ? d.stats : []
        const findRaw = (label: string) => stats.find((s: any) => String(s.label ?? '').toLowerCase().includes(label))?.raw
        setTotalRevenue(Number(findRaw('pendapatan') ?? 0))
        setTotalOrders(Number(findRaw('pesanan') ?? orders.length))
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Gagal memuat laporan.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  const highestMonth = Math.max(1, ...months.map((month) => month.value))
  const avgPerOrder = totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0
  const reportStats = useMemo(() => [
    { label: 'TOTAL PENDAPATAN', value: `Rp ${totalRevenue.toLocaleString('id-ID')}` },
    { label: 'RATA-RATA PER PESANAN', value: `Rp ${avgPerOrder.toLocaleString('id-ID')}` },
    { label: 'TOTAL PESANAN', value: totalOrders.toLocaleString('id-ID') },
  ], [totalRevenue, avgPerOrder, totalOrders])

  if (loading) return <div className="page-stack"><section className="card"><p className="intro-copy">Memuat laporan dari database...</p></section></div>
  if (error) return <div className="page-stack"><section className="card"><p className="intro-copy">{error}</p></section></div>

  return (
    <div className="page-stack">
      <div className="page-toolbar report-toolbar"><p className="eyebrow">PERIODE LAPORAN</p><button className="btn btn-outline" type="button"><Icon name="calendar" /> 6 bulan terakhir</button><button className="btn btn-primary" type="button" onClick={() => downloadCsv('rigcraft-laporan.csv', [['Ringkasan', 'Nilai'], ...reportStats.map((stat) => [stat.label, stat.value]), [], ['Produk', 'Unit terjual', 'Pendapatan'], ...perf.map((item) => [item.product, item.sold, item.revenue])])}><Icon name="download" /> Unduh laporan</button></div>
      <section className="stats-grid report-stats">{reportStats.map((stat) => <article className="stat-card" key={stat.label}><p className="stat-card-label">{stat.label}</p><p className="stat-card-value">{stat.value}</p></article>)}</section>
      <div className="content-grid-equal">
        <section className="card"><PanelHeader title="Pertumbuhan pendapatan" note="Pendapatan per bulan dari database pesanan" /><div className="report-chart-legend"><span><i /> Pendapatan</span><strong>Rp {(months.length ? months[months.length - 1].value / 1_000_000 : 0).toFixed(1).replace('.', ',')} jt <small>{months.length ? months[months.length - 1].month : '-'}</small></strong></div><div className="bar-chart month-chart report-chart" role="img" aria-label="Grafik pendapatan 6 bulan terakhir">{months.length ? months.map((month, index) => <div className="bar-chart-item" key={month.month}><span className="bar-chart-value">{Math.round(month.value / 1_000_000)} jt</span><div className={`bar-chart-bar ${index === months.length - 1 ? 'is-current' : ''}`} style={{ height: `${(month.value / highestMonth) * 100}%` }} /><span className="bar-chart-label">{month.month}</span></div>) : <p className="intro-copy">Belum ada data pendapatan.</p>}</div></section>
        <section className="card"><PanelHeader title="Metode pembayaran" note="Distribusi transaksi berdasarkan metode" /><div className="payment-list">{methods.length ? methods.map((method) => <div className="payment-item" key={method.name}><div className="payment-item-header"><span className="payment-item-label">{method.name}</span><span className="payment-item-value">{method.percentage}%</span></div><div className="payment-bar"><div className="payment-bar-fill" style={{ width: `${method.percentage}%`, background: method.color }} /></div></div>) : <p className="intro-copy">Belum ada data pembayaran.</p>}</div>{methods.length > 0 && <div className="payment-footnote"><span>Metode paling populer</span><strong>{methods.reduce((a, b) => (a.percentage >= b.percentage ? a : b)).name} <b>{methods.reduce((a, b) => (a.percentage >= b.percentage ? a : b)).percentage}%</b></strong></div>}</section>
      </div>
      <section className="card"><PanelHeader title="Performa produk" note="Produk dengan kontribusi penjualan tertinggi" /><div className="table-scroll"><table className="data-table"><thead><tr><th>Produk</th><th>Unit terjual</th><th>Pendapatan</th></tr></thead><tbody>{perf.length ? perf.map((item) => <tr key={item.product}><td><span className="cell-primary">{item.product}</span></td><td>{item.sold} unit</td><td className="price">{item.revenue}</td></tr>) : <tr><td className="empty-state" colSpan={3}>Belum ada data penjualan.</td></tr>}</tbody></table></div></section>
    </div>
  )
}
