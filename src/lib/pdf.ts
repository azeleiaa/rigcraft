import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { defaultStoreSettings, loadStoreSettings } from './storeSettings'

export interface PdfTable {
  /** Judul seksi di atas tabel, mis. "Pendapatan per bulan". */
  heading?: string
  head: string[]
  body: Array<Array<string | number>>
  /** Per-kolom: 'left' | 'center' | 'right'. Default 'left'. */
  aligns?: Array<'left' | 'center' | 'right'>
}

export interface PdfOptions {
  filename: string
  /** Judul besar dokumen, mis. "Laporan Penjualan". */
  title: string
  /** Baris meta di bawah judul, mis. periode + tanggal cetak. */
  metaLines?: string[]
  tables: PdfTable[]
  orientation?: 'portrait' | 'landscape'
}

function storeIdentity() {
  try {
    return loadStoreSettings() ?? defaultStoreSettings
  } catch {
    return defaultStoreSettings
  }
}

function printedAt(): string {
  return new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

/**
 * Util pusat untuk seluruh pencetakan PDF admin.
 * Kop RigCraft + judul + tabel (autoTable) + nomor halaman.
 */
export function downloadPdf(options: PdfOptions) {
  const store = storeIdentity()
  const orientation = options.orientation ?? 'portrait'
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' })

  const pageWidth = doc.internal.pageSize.getWidth()
  const margin = 14
  const contentWidth = pageWidth - margin * 2

  // ---- Kop ----
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(17)
  doc.setTextColor(17, 24, 39)
  doc.text(store.name || 'RigCraft', margin, 15)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(100, 116, 139)
  const kopLines = doc.splitTextToSize(
    `${store.address}  •  ${store.phone}  •  ${store.email}`,
    contentWidth,
  ) as string[]
  doc.text(kopLines, margin, 21)

  doc.setDrawColor(0, 229, 255)
  doc.setLineWidth(0.9)
  doc.line(margin, 21 + kopLines.length * 4 + 3, pageWidth - margin, 21 + kopLines.length * 4 + 3)

  let cursorY = 21 + kopLines.length * 4 + 11

  // ---- Judul ----
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.setTextColor(17, 24, 39)
  doc.text(options.title, pageWidth / 2, cursorY, { align: 'center' })
  cursorY += 7

  const meta = [...(options.metaLines ?? []), `Dicetak pada ${printedAt()}`]
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  doc.setTextColor(100, 116, 139)
  for (const line of meta) {
    const wrapped = doc.splitTextToSize(line, contentWidth) as string[]
    doc.text(wrapped, pageWidth / 2, cursorY, { align: 'center' })
    cursorY += wrapped.length * 4.5
  }
  cursorY += 3

  // ---- Tabel ----
  options.tables.forEach((table, tableIndex) => {
    if (table.heading) {
      if (cursorY > doc.internal.pageSize.getHeight() - 30) {
        doc.addPage()
        cursorY = 20
      }
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(11)
      doc.setTextColor(17, 24, 39)
      doc.text(table.heading, margin, cursorY)
      cursorY += 6
    }

    const columnStyles: Record<number, { halign?: 'left' | 'center' | 'right' }> = {}
    ;(table.aligns ?? []).forEach((align, index) => {
      columnStyles[index] = { halign: align }
    })

    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin },
      head: [table.head],
      body: table.body.map((row) => row.map((cell) => String(cell))),
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        cellPadding: 2.4,
        overflow: 'linebreak',
        textColor: [30, 41, 59],
      },
      headStyles: {
        fillColor: [17, 24, 39],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 9,
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles,
      didDrawPage: () => {
        // Footer nomor halaman di setiap halaman.
        const pageCount = doc.getNumberOfPages()
        const current = (doc as unknown as { getCurrentPageInfo?: () => { pageNumber: number } }).getCurrentPageInfo?.().pageNumber ?? pageCount
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(8)
        doc.setTextColor(148, 163, 184)
        doc.text(
          `Halaman ${current} dari ${pageCount}  •  ${store.name || 'RigCraft'}`,
          pageWidth / 2,
          doc.internal.pageSize.getHeight() - 10,
          { align: 'center' },
        )
      },
    })

    const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY
    cursorY = (finalY ?? cursorY + 10) + (tableIndex < options.tables.length - 1 ? 8 : 0)
  })

  doc.save(options.filename.endsWith('.pdf') ? options.filename : `${options.filename}.pdf`)
}
