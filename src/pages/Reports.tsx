import { useState } from 'react'
import { monthlySalesData, paymentMethods, reportStats, salesPerformance } from '../data/dummyData'
import { formatRupiah } from '../storefront/data'
import { Icon, PanelHeader } from '../components/DashboardUI'

async function downloadReportPdf() {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const margin = 42
  let y = 48

  function ensureSpace(height: number) {
    if (y + height <= pageHeight - margin) return
    doc.addPage()
    y = 48
  }

  function row(label: string, value: string) {
    ensureSpace(20)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(10)
    doc.setTextColor(60, 60, 60)
    doc.text(label, margin, y)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(20, 20, 20)
    doc.text(value, pageWidth - margin, y, { align: 'right' })
    y += 17
  }

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(19)
  doc.setTextColor(20, 20, 20)
  doc.text('Laporan Penjualan RigCraft', margin, y)
  y += 22

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(100, 100, 100)
  doc.text('Periode April - September 2026 · Dibuat ' + new Date().toLocaleDateString('id-ID'), margin, y)
  y += 16

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.setTextColor(180, 90, 20)
  doc.text('DATA CONTOH - bukan data transaksi sebenarnya', margin, y)
  y += 26

  doc.setDrawColor(220, 220, 220)
  doc.line(margin, y, pageWidth - margin, y)
  y += 22

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.setTextColor(20, 20, 20)
  doc.text('Ringkasan', margin, y)
  y += 20
  reportStats.forEach((stat) => row(stat.label, stat.value))
  y += 14

  ensureSpace(40)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.text('Pendapatan bulanan', margin, y)
  y += 20
  monthlySalesData.forEach((month) => row(month.month, formatRupiah(month.value)))
  y += 14

  ensureSpace(40)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.text('Metode pembayaran', margin, y)
  y += 20
  paymentMethods.forEach((method) => row(method.name, `${method.percentage}%`))
  y += 14

  ensureSpace(40)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.text('Performa produk', margin, y)
  y += 20
  salesPerformance.forEach((item, index) => row(`${index + 1}. ${item.product} (${item.sold} unit)`, item.revenue))
  y += 22

  ensureSpace(30)
  doc.setDrawColor(220, 220, 220)
  doc.line(margin, y, pageWidth - margin, y)
  y += 16
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(110, 110, 110)
  doc.text('Dokumen ini menggunakan data contoh untuk keperluan demonstrasi aplikasi RigCraft.', margin, y)

  doc.save('rigcraft-laporan.pdf')
}

export default function Reports() {
  const [downloading, setDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState('')
  const highestMonth = Math.max(...monthlySalesData.map((month) => month.value))

  async function handleDownload() {
    setDownloading(true)
    setDownloadError('')
    try {
      await downloadReportPdf()
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Gagal membuat PDF.')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="page-stack">
      <div className="page-toolbar report-toolbar">
        <p className="eyebrow">PERIODE LAPORAN</p>
        <span className="badge badge-warning">Data contoh</span>
        <button className="btn btn-outline" type="button"><Icon name="calendar" /> Apr – Sep 2026</button>
        <button className="btn btn-primary" type="button" onClick={handleDownload} disabled={downloading}>
          <Icon name="download" /> {downloading ? 'Membuat PDF...' : 'Unduh PDF'}
        </button>
      </div>
      {downloadError && <section className="card" role="alert"><p className="intro-copy">{downloadError}</p></section>}
      <section className="stats-grid report-stats">{reportStats.map((stat) => <article className="stat-card" key={stat.label}><p className="stat-card-label">{stat.label}</p><p className="stat-card-value">{stat.value}</p><p className={`stat-card-change ${stat.changeType}`}><Icon name="trend" /> {stat.change}<span>{stat.changeLabel}</span></p></article>)}</section>
      <div className="content-grid-equal">
        <section className="card"><PanelHeader title="Pertumbuhan pendapatan" note="Perbandingan pendapatan bulanan" /><div className="report-chart-legend"><span><i /> Pendapatan</span><strong>Rp 487,5 jt <small>September</small></strong></div><div className="bar-chart month-chart report-chart" role="img" aria-label="Grafik pendapatan April sampai September 2026">{monthlySalesData.map((month, index) => <div className="bar-chart-item" key={month.month}><span className="bar-chart-value">{Math.round(month.value / 1_000_000)} jt</span><div className={`bar-chart-bar ${index === monthlySalesData.length - 1 ? 'is-current' : ''}`} style={{ height: `${(month.value / highestMonth) * 100}%` }} /><span className="bar-chart-label">{month.month}</span></div>)}</div></section>
        <section className="card"><PanelHeader title="Metode pembayaran" note="Distribusi transaksi berdasarkan metode" /><div className="payment-list">{paymentMethods.map((method) => <div className="payment-item" key={method.name}><div className="payment-item-header"><span className="payment-item-label">{method.name}</span><span className="payment-item-value">{method.percentage}%</span></div><div className="payment-bar"><div className="payment-bar-fill" style={{ width: `${method.percentage}%`, background: method.color }} /></div></div>)}</div><div className="payment-footnote"><span>Metode paling populer</span><strong>Transfer Bank <b>45%</b></strong></div></section>
      </div>
      <section className="card"><PanelHeader title="Performa produk" note="Produk dengan kontribusi penjualan tertinggi" /><div className="table-scroll"><table className="data-table"><thead><tr><th>Produk</th><th>Unit terjual</th><th>Pendapatan</th><th>Tren</th></tr></thead><tbody>{salesPerformance.map((item, index) => <tr key={item.product}><td><div className="product-table-name"><span className="product-rank">0{index + 1}</span><span className="cell-primary">{item.product}</span></div></td><td>{item.sold} unit</td><td className="price">{item.revenue}</td><td><span className={`trend-label ${item.trend}`}>{item.trend === 'up' ? '↗ Naik' : item.trend === 'down' ? '↘ Turun' : '— Stabil'}</span></td></tr>)}</tbody></table></div></section>
    </div>
  )
}
