import { useEffect, useMemo, useState } from 'react'
import { adminApi } from '../lib/api'
import { moneyToNumber } from '../lib/adminMapper'
import { formatRupiah } from '../storefront/data'
import { Icon, PanelHeader } from '../components/DashboardUI'
import { downloadPdf } from '../lib/pdf'

interface MonthPoint {
  key: string
  label: string
  year: number
  value: number
}

interface ProductPerformance {
  name: string
  units: number
  revenue: number
}

function monthValue(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function currentMonthValue(offset = 0): string {
  const now = new Date()
  return monthValue(new Date(now.getFullYear(), now.getMonth() + offset, 1))
}

function monthLabel(date: Date, withYear = false): string {
  const month = date.toLocaleDateString('id-ID', { month: 'short' })
  return withYear ? `${month} ${String(date.getFullYear()).slice(-2)}` : month
}

// Daftar bulan dalam rentang terpilih, urut dari paling lama.
function buildMonths(start: string, end: string): MonthPoint[] {
  const [startYear, startMonth] = start.split('-').map(Number)
  const [endYear, endMonth] = end.split('-').map(Number)
  if (!startYear || !endYear) return []
  const cursor = new Date(startYear, startMonth - 1, 1)
  const last = new Date(endYear, endMonth - 1, 1)
  const spansYears = startYear !== endYear
  const months: MonthPoint[] = []
  while (cursor <= last && months.length < 36) {
    months.push({
      key: monthValue(cursor),
      label: monthLabel(cursor, spansYears),
      year: cursor.getFullYear(),
      value: 0,
    })
    cursor.setMonth(cursor.getMonth() + 1)
  }
  return months
}

function isCancelled(order: any) {
  return /dibatalkan/i.test(String(order?.status ?? ''))
}

function orderMonthKey(order: any): string | null {
  const rawDate = order.created_at ?? order.createdAt ?? order.date
  if (!rawDate) return null
  const date = new Date(String(rawDate))
  if (Number.isNaN(date.getTime())) return null
  return monthValue(date)
}

function normalizeName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

export default function Reports() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [orders, setOrders] = useState<any[]>([])
  const [products, setProducts] = useState<any[]>([])
  const [startMonth, setStartMonth] = useState(currentMonthValue(-5))
  const [endMonth, setEndMonth] = useState(currentMonthValue())

  async function load() {
    setLoading(true)
    setError('')
    try {
      const [ordersRes, productsRes] = await Promise.all([
        adminApi.getOrders(),
        adminApi.getProducts(),
      ])
      setOrders(Array.isArray(ordersRes?.data) ? ordersRes.data : [])
      setProducts(Array.isArray(productsRes?.data) ? productsRes.data : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat laporan.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const months = useMemo(() => buildMonths(startMonth, endMonth), [startMonth, endMonth])

  const rangeOrders = useMemo(() => {
    const start = months[0]?.key ?? startMonth
    const end = months[months.length - 1]?.key ?? endMonth
    return orders.filter((order) => {
      if (isCancelled(order)) return false
      const key = orderMonthKey(order)
      return key !== null && key >= start && key <= end
    })
  }, [orders, months, startMonth, endMonth])

  const revenue = useMemo(
    () => rangeOrders.reduce((sum, order) => sum + moneyToNumber(order.totalAmount ?? order.total_amount ?? order.total ?? 0), 0),
    [rangeOrders],
  )
  const orderCount = rangeOrders.length
  const average = orderCount > 0 ? Math.round(revenue / orderCount) : 0

  const chartMonths = useMemo(() => {
    const chart = months.map((month) => ({ ...month }))
    const byKey = new Map(chart.map((month) => [month.key, month]))
    for (const order of rangeOrders) {
      const key = orderMonthKey(order)
      const month = key ? byKey.get(key) : null
      if (month) month.value += moneyToNumber(order.totalAmount ?? order.total_amount ?? order.total ?? 0)
    }
    return chart
  }, [months, rangeOrders])

  // Produk hanya dihitung bila masih ada di katalog/prebuilt saat ini.
  const { performance, skippedItems } = useMemo(() => {
    const byId = new Map<string, string>()
    const byName = new Map<string, string>()
    for (const product of products) {
      const id = String(product._id ?? product.id ?? '')
      const name = String(product.name ?? '').trim()
      if (!name) continue
      if (id) byId.set(id, name)
      byName.set(normalizeName(name), name)
    }

    const map = new Map<string, ProductPerformance>()
    let skipped = 0
    for (const order of rangeOrders) {
      const items: any[] = Array.isArray(order.items) ? order.items : []
      for (const item of items) {
        const id = String(item?.productId ?? item?.product_id ?? '')
        const rawName = String(item?.name ?? item?.productName ?? item?.product?.name ?? '')
        const currentName = (id && byId.get(id)) || (rawName && byName.get(normalizeName(rawName))) || ''
        if (!currentName) {
          skipped += 1
          continue
        }
        const quantity = Number(item?.quantity ?? 1) || 1
        const price = moneyToNumber(item?.priceAtPurchase ?? item?.price_at_purchase ?? item?.price ?? item?.product?.price ?? 0)
        const entry = map.get(currentName) ?? { name: currentName, units: 0, revenue: 0 }
        entry.units += quantity
        entry.revenue += price * quantity
        map.set(currentName, entry)
      }
    }
    return {
      performance: [...map.values()].sort((a, b) => b.revenue - a.revenue),
      skippedItems: skipped,
    }
  }, [rangeOrders, products])

  const highestMonth = Math.max(1, ...chartMonths.map((month) => month.value))
  const lastMonth = chartMonths[chartMonths.length - 1]
  const firstMonth = chartMonths[0]
  const periodLabel = firstMonth && lastMonth
    ? firstMonth.key === lastMonth.key
      ? `${firstMonth.label} ${firstMonth.year}`
      : firstMonth.year === lastMonth.year
        ? `${firstMonth.label} – ${lastMonth.label} ${lastMonth.year}`
        : `${firstMonth.label} ${firstMonth.year} – ${lastMonth.label} ${lastMonth.year}`
    : '-'

  function changeStart(value: string) {
    if (!value) return
    setStartMonth(value)
    if (value > endMonth) setEndMonth(value)
  }

  function changeEnd(value: string) {
    if (!value) return
    setEndMonth(value)
    if (value < startMonth) setStartMonth(value)
  }

  function exportPdf() {
    downloadPdf({
      filename: `rigcraft-laporan-${startMonth}-${endMonth}.pdf`,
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
          body: chartMonths.map((month) => [`${month.label} ${month.year}`, formatRupiah(month.value)]),
          aligns: ['left', 'right'],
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

        <div className="report-range">
          <label>
            <span>Dari</span>
            <input type="month" value={startMonth} max={endMonth} onChange={(event) => changeStart(event.target.value)} />
          </label>
          <span className="report-range-dash">–</span>
          <label>
            <span>Sampai</span>
            <input type="month" value={endMonth} min={startMonth} onChange={(event) => changeEnd(event.target.value)} />
          </label>
        </div>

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
          <p className="stat-card-label">TOTAL PESANAN</p>
          <p className="stat-card-value">{orderCount}</p>
        </article>
        <article className="stat-card">
          <p className="stat-card-label">RATA-RATA PER PESANAN</p>
          <p className="stat-card-value">{formatRupiah(average)}</p>
        </article>
      </section>

      <section className="card">
        <PanelHeader title="Pertumbuhan pendapatan" note={`Pendapatan per bulan (${periodLabel})`} />

        <div className="report-chart-legend">
          <span><i /> Pendapatan</span>
          <strong>
            {lastMonth ? `Rp ${(lastMonth.value / 1_000_000).toFixed(1).replace('.', ',')} jt` : '-'}
            {lastMonth && <small>{lastMonth.label} {lastMonth.year}</small>}
          </strong>
        </div>

        {chartMonths.some((month) => month.value > 0) ? (
          <div className="table-scroll">
            <div
              className="bar-chart month-chart report-chart"
              role="img"
              aria-label={`Grafik pendapatan ${periodLabel}`}
              style={{ minWidth: Math.max(chartMonths.length * 64, 320) }}
            >
              {chartMonths.map((month, index) => (
                <div className="bar-chart-item" key={month.key}>
                  <span className="bar-chart-value">{Math.round(month.value / 1_000_000)} jt</span>
                  <div
                    className={`bar-chart-bar ${index === chartMonths.length - 1 ? 'is-current' : ''}`}
                    style={{ height: `${(month.value / highestMonth) * 100}%` }}
                  />
                  <span className="bar-chart-label">{month.label}</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="intro-copy">Belum ada data pendapatan pada periode ini.</p>
        )}
      </section>

      <section className="card">
        <PanelHeader title="Performa produk" note="Produk katalog & prebuilt dengan kontribusi penjualan tertinggi" />

        {skippedItems > 0 && (
          <p className="intro-copy">{skippedItems} item lama tidak lagi ada di katalog/prebuilt sehingga tidak dihitung.</p>
        )}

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
                  <td className="empty-state" colSpan={3}>Belum ada penjualan produk katalog/prebuilt pada periode ini.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
