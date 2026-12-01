import { useEffect, useState } from 'react'
import { adminApi } from '../lib/api'
import { formatDate } from '../lib/adminMapper'
import { PanelHeader } from '../components/DashboardUI'

interface ReviewRow {
  id: string
  userName: string
  productId: string
  rating: number
  comment: string
  date: string
}

export default function Reviews() {
  const [rows, setRows] = useState<ReviewRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      try {
        const res = await adminApi.getReviews()
        if (cancelled) return
        setRows((res.data ?? []).map((r: any) => ({
          id: String(r._id ?? r.id ?? ''),
          userName: String(r.userName ?? r.user?.name ?? '-'),
          productId: String(r.productId ?? '-'),
          rating: Number(r.rating ?? 0),
          comment: String(r.comment ?? ''),
          date: formatDate(r.created_at ?? r.createdAt ?? r.date),
        })))
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Gagal memuat ulasan.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  return (
    <div className="page-stack">
      <section className="card table-card">
        <PanelHeader title="Ulasan pelanggan" note={loading ? 'Memuat...' : `${rows.length} ulasan dari database`} />
        {error ? (
          <p className="intro-copy">{error}</p>
        ) : (
          <div className="table-scroll"><table className="data-table"><thead><tr><th>Pelanggan</th><th>Rating</th><th>Ulasan</th><th>Tanggal</th></tr></thead><tbody>
            {rows.length ? rows.map((row) => (
              <tr key={row.id}>
                <td><span className="cell-primary">{row.userName}</span><br /><span className="cell-secondary">{row.productId}</span></td>
                <td>{'★'.repeat(Math.max(0, Math.min(5, row.rating)))}{'☆'.repeat(5 - Math.max(0, Math.min(5, row.rating)))}</td>
                <td className="text-secondary">{row.comment}</td>
                <td className="text-secondary">{row.date}</td>
              </tr>
            )) : <tr><td className="empty-state" colSpan={4}>{loading ? 'Memuat...' : 'Belum ada ulasan.'}</td></tr>}
          </tbody></table></div>
        )}
      </section>
    </div>
  )
}
