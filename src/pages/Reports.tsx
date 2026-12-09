import { useEffect, useState } from 'react'
import { adminApi } from '../lib/api'
import { moneyToNumber, parseNumber } from '../lib/adminMapper'
import { formatRupiah } from '../storefront/data'
import { Icon, PanelHeader } from '../components/DashboardUI'
import { downloadPdf } from '../lib/pdf'

const PAYMENT_COLORS = ['#00E5FF', '#A855F7', '#EC4899', '#3B82F6', '#F59E0B', '#10B981']

interface MonthPoint {
  key: string
  label: string
  year: number
  value: number
}

interface PaymentRow {
  name: string
  count: number
  percentage: number
  color: string
}

interface ProductPerformance {
  name: string
  units: number
  revenue: number
}

// 6 bulan terakhir (termasuk bulan berjalan), urut dari yang paling lama.
function lastSixMonths(): MonthPoint[] {
  const now = new Date()
  return Array.from({ length: 6 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - (5 - index), 1)
    return {
      key: `${date.getFullYear()}-${date.getMonth()}`,
      label: date.toLocaleDateString('id-ID', { month: 'short' }),
      year: date.getFullYear(),
      value: 0,
    }
  })
}

function isCancelled(order: any) {
  return /dibatalkan/i.test(String(order?.status ?? ''))
}

export default function Reports() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [revenue, setRevenue] = useState(0)
  const [orderCount, setOrderCount] = useState(0)
  const [months, setMonths] = useState<MonthPoint[]>(lastSixMonths)
  const [methods, setMethods] = useState<PaymentRow[]>([])
  const [performance, setPerformance] = useState<ProductPerformance[]>([])

  async function load() {
    setLoading(true)
    setError('')
    try {
      const [statsRes, ordersRes] = await Promise.all([
        adminApi.getStats(),
        adminApi.getOrders(),
      ])

      const statsData: any = (statsRes as any)?.data ?? statsRes
      const stats: any[] = Array.isArray(statsData?.stats) ? statsData.stats : []
      const orders: any[] = Array.isArray(ordersRes?.data) ? ordersRes.data : []

      const revenueStat = stats.find((stat) => /pendapatan|revenue|omzet|penjualan/i.test(String(stat?.label ?? '')))
      const ordersStat = stats.find((stat) => /pesanan|orders?\b/i.test(String(stat?.label ?? '')))

      // Pendapatan: pakai `raw` dari stats agar tidak kehilangan presisi.
      const totalRevenue = revenueStat ? parseNumber(revenueStat.raw ?? revenueStat.value) : 0
      const totalOrders = ordersStat ? parseNumber(ordersStat.raw ?? ordersStat.value) : 0

      // Grafik 6 bulan terakhir dari created_at, lewati pesanan yang dibatalkan.
      const chart = lastSixMonths()
      const chartByKey = new Map(chart.map((month) => [month.key, month]))
      for (const order of orders) {
        if (isCancelled(order)) continue
        const rawDate = order.created_at ?? order.createdAt ?? order.date
        if (!rawDate) continue
        const date = new Date(String(rawDate))
        if (Number.isNaN(date.getTime())) continue
        const month = chartByKey.get(`${date.getFullYear()}-${date.getMonth()}`)
        if (!month) continue
        month.value += moneyToNumber(order.totalAmount ?? order.total_amount ?? order.total ?? 0)
      }

      // Metode pembayaran: hitung apa adanya dari field paymentMethod.
      const methodCounts = new Map<string, number>()
      for (const order of orders) {
        if (isCancelled(order)) continue
        const name = String(order.paymentMethod ?? order.payment_method ?? '').trim() || 'Tidak dicatat'
        methodCounts.set(name, (methodCounts.get(name) ?? 0) + 1)
      }
      const methodTotal = [...methodCounts.values()].reduce((sum, count) => sum + count, 0)
      const paymentRows = [...methodCounts.entries()]
        .map(([name, count], index) => ({
          name,
          count,
          percentage: methodTotal ? Math.round((count / methodTotal) * 100) : 0,
          color: PAYMENT_COLORS[index % PAYMENT_COLORS.length],
        }))
        .sort((a, b) => b.count - a.count)

      // Performa produk: agregasi items[] (unit terjual + pendapatan).
      const productMap = new Map<string, ProductPerformance>()
      for (const order of orders) {
        if (isCancelled(order)) continue
        const items: any[] = Array.isArray(order.items) ? order.items : []
        for (const item of items) {
          const name = String(item?.name ?? item?.productName ?? item?.product?.name ?? 'Tanpa nama')
          const quantity = Number(item?.quantity ?? 1) || 1
          const price = moneyToNumber(item?.priceAtPurchase ?? item?.price_at_purchase ?? item?.price ?? item?.product?.price ?? 0)
          const entry = productMap.get(name) ?? { name, units: 0, revenue: 0 }
          entry.units += quantity
          entry.revenue += price * quantity
          productMap.set(name, entry)
        }
      }

      setRevenue(totalRevenue)
      setOrderCount(totalOrders)
      setMonths(chart)
      setMethods(paymentRows)
      setPerformance([...productMap.values()].sort((a, b) => b.revenue - a.revenue))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat laporan.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const average = orderCount > 0 ? Math.round(revenue / orderCount) : 0
  const highestMonth = Math.max(1, ...months.map((month) => month.value))
  const lastMonth = months[months.length - 1]
  const periodLabel = months.length
    ? months[0].year === lastMonth.year
      ? `${months[0].label} – ${lastMonth.label} ${lastMonth.year}`
      : `${months[0].label} ${months[0].year} – ${lastMonth.label} ${lastMonth.year}`
    : '-'
  const popular = methods.length ? methods.reduce((a, b) => (a.percentage >= b.percentage ? a : b)) : null

  function exportPdf() {
    downloadPdf({
      filename: 'rigcraft-laporan.pdf',
      title: 'Laporan Penjualan',
      metaLines: [`Periode: ${periodLabel}`, `Total pendapatan ${formatRupiah(revenue)}  •  ${orderCount} pesanan`],
      tables: [
        {
          heading: 'Ringkasan',
          head: ['Ringkasan', 'Nilai'],
          body: [
            ['Total pendapatan', formatRupiah(revenue)],
            ['Total pesanan', String(orderCount)],
            ['Rata-rata per pesanan', formatRupiah(average)],
          ],
          aligns: ['left', 'right'],
        },
        {
          heading: 'Pendapatan per bulan',
          head: ['Bulan', 'Pendapatan (Rp)'],
          body: months.map((month) => [`${month.label} ${month.year}`, formatRupiah(month.value)]),
          aligns: ['left', 'right'],
        },
        {
          heading: 'Metode pembayaran',
          head: ['Metode pembayaran', 'Transaksi', 'Persentase (%)'],
          body: methods.length
            ? methods.map((method) => [method.name, method.count, `${method.percentage}%`])
            : [['Belum ada data', '-', '-']],
          aligns: ['left', 'right', 'right'],
        },
        {
          heading: 'Performa produk',
          head: ['Produk', 'Unit terjual', 'Pendapatan (Rp)'],
          body: performance.length
            ? performance.map((item) => [item.name, `${item.units} unit`, formatRupiah(item.revenue)])
            : [['Belum ada data penjualan', '-', '-']],
          aligns: ['left', 'right', 'right'],
        },
      ],
    })
  }

  if (loading) {
    return (
      <div className="page-stack">
        <section className="card"><p className="intro-copy">Memuat laporan dari database...</p></section>
      </div>
    )
  }

  if (error) {
    return (
      <div className="page-stack">
        <section className="card">
          <p className="intro-copy">{error}</p>
          <button className="btn btn-outline" type="button" onClick={load}>Coba lagi</button>
        </section>
      </div>
    )
  }

  return (
    <div className="page-stack">
      <div className="page-toolbar report-toolbar">
        <p className="eyebrow">PERIODE LAPORAN</p>

        <span className="btn btn-outline">
          <Icon name="calendar" /> {periodLabel}
        </span>

        <button className="btn btn-primary" type="button" onClick={exportPdf}>
          <Icon name="download" /> Unduh PDF
        </button>
      </div>

      <section className="stats-grid report-stats">
        <article className="stat-card">
          <p className="stat-card-label">TOTAL PENDAPATAN</p>
          <p className="stat-card-value">{formatRupiah(revenue)}</p>
        </article>
        <article className="stat-card">
          <p className="stat-card-label">RATA-RATA PER PESANAN</p>
          <p className="stat-card-value">{formatRupiah(average)}</p>
        </article>
      </section>

      <div className="content-grid-equal">
        <section className="card">
          <PanelHeader title="Pertumbuhan pendapatan" note="Pendapatan per bulan (6 bulan terakhir)" />

          <div className="report-chart-legend">
            <span><i /> Pendapatan</span>
            <strong>
              Rp {(lastMonth.value / 1_000_000).toFixed(1).replace('.', ',')} jt
              <small>{lastMonth.label} {lastMonth.year}</small>
            </strong>
          </div>

          {months.some((month) => month.value > 0) ? (
            <div className="bar-chart month-chart report-chart" role="img" aria-label="Grafik pendapatan 6 bulan terakhir">
              {months.map((month, index) => (
                <div className="bar-chart-item" key={month.key}>
                  <span className="bar-chart-value">{Math.round(month.value / 1_000_000)} jt</span>
                  <div
                    className={`bar-chart-bar ${index === months.length - 1 ? 'is-current' : ''}`}
                    style={{ height: `${(month.value / highestMonth) * 100}%` }}
                  />
                  <span className="bar-chart-label">{month.label}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="intro-copy">Belum ada data pendapatan.</p>
          )}
        </section>

        <section className="card">
          <PanelHeader title="Metode pembayaran" note="Distribusi transaksi berdasarkan metode" />

          <div className="payment-list">
            {methods.length ? (
              methods.map((method) => (
                <div className="payment-item" key={method.name}>
                  <div className="payment-item-header">
                    <span className="payment-item-label">{method.name}</span>
                    <span className="payment-item-value">{method.percentage}%</span>
                  </div>
                  <div className="payment-bar">
                    <div className="payment-bar-fill" style={{ width: `${method.percentage}%`, background: method.color }} />
                  </div>
                </div>
              ))
            ) : (
              <p className="intro-copy">Belum ada data pembayaran.</p>
            )}
          </div>

          {popular && (
            <div className="payment-footnote">
              <span>Metode paling populer</span>
              <strong>{popular.name} <b>{popular.percentage}%</b></strong>
            </div>
          )}
        </section>
      </div>

      <section className="card">
        <PanelHeader title="Performa produk" note="Produk dengan kontribusi penjualan tertinggi" />

        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Produk</th>
                <th>Unit terjual</th>
                <th>Pendapatan</th>
              </tr>
            </thead>

            <tbody>
              {performance.length ? (
                performance.map((item) => (
                  <tr key={item.name}>
                    <td><span className="cell-primary">{item.name}</span></td>
                    <td>{item.units} unit</td>
                    <td className="price">{formatRupiah(item.revenue)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td className="empty-state" colSpan={3}>Belum ada data penjualan.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
