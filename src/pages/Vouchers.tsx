import { useEffect, useState, type FormEvent } from 'react'
import { adminApi } from '../lib/api'
import { formatRupiah } from '../storefront/data'
import { Icon, PanelHeader, StatusBadge } from '../components/DashboardUI'

interface VoucherRow {
  id: string
  code: string
  discountAmount: number
  discountPercentage: number
  minPurchase: number
  isActive: boolean
  expiredAt: string
}

function toRow(v: any): VoucherRow {
  return {
    id: String(v._id ?? v.id ?? ''),
    code: String(v.code ?? ''),
    discountAmount: Number(v.discountAmount ?? 0),
    discountPercentage: Number(v.discountPercentage ?? 0),
    isActive: v.isActive !== false,
    minPurchase: Number(v.minPurchase ?? 0),
    expiredAt: String(v.expiredAt ?? ''),
  }
}

const emptyDraft = { code: '', discountPercentage: '', discountAmount: '', minPurchase: '', isActive: true }

export default function Vouchers() {
  const [rows, setRows] = useState<VoucherRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [draft, setDraft] = useState(emptyDraft)

  async function load(silent = false) {
    if (!silent) setLoading(true)
    setError('')
    try {
      const res = await adminApi.getVouchers()
      setRows((res.data ?? []).map(toRow))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat voucher.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice('')
    try {
      await adminApi.createVoucher({
        code: draft.code.trim(),
        discountPercentage: draft.discountPercentage === '' ? 0 : Number(draft.discountPercentage),
        discountAmount: draft.discountAmount === '' ? 0 : Number(draft.discountAmount),
        minPurchase: draft.minPurchase === '' ? 0 : Number(draft.minPurchase),
        isActive: draft.isActive,
      })
      setDraft(emptyDraft)
      await load(true)
      setNotice('Voucher berhasil ditambahkan.')
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal menambah voucher.')
    }
  }

  async function remove(row: VoucherRow) {
    if (!window.confirm(`Hapus voucher ${row.code}?`)) return
    try {
      await adminApi.deleteVoucher(row.id)
      await load(true)
      setNotice(`Voucher ${row.code} dihapus.`)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal menghapus voucher.')
    }
  }

  return (
    <div className="page-stack">
      <section className="card">
        <PanelHeader title="Tambah voucher" note="Kode tersimpan ke database dan langsung bisa dipakai di checkout." />
        <form className="form-grid" onSubmit={create}>
          <label>Kode<input required value={draft.code} onChange={(event) => setDraft({ ...draft, code: event.target.value.toUpperCase() })} placeholder="HEMAT20" /></label>
          <label>Diskon %<input type="number" min="0" max="100" value={draft.discountPercentage} onChange={(event) => setDraft({ ...draft, discountPercentage: event.target.value })} placeholder="10" /></label>
          <label>Diskon nominal (Rp)<input type="number" min="0" value={draft.discountAmount} onChange={(event) => setDraft({ ...draft, discountAmount: event.target.value })} placeholder="500000" /></label>
          <label>Min. belanja (Rp)<input type="number" min="0" value={draft.minPurchase} onChange={(event) => setDraft({ ...draft, minPurchase: event.target.value })} placeholder="2000000" /></label>
          <label>Aktif
            <select value={draft.isActive ? 'ya' : 'tidak'} onChange={(event) => setDraft({ ...draft, isActive: event.target.value === 'ya' })}>
              <option value="ya">Ya</option>
              <option value="tidak">Tidak</option>
            </select>
          </label>
          <div className="form-actions"><button className="btn btn-primary" type="submit"><Icon name="plus" /> Simpan voucher</button></div>
        </form>
        {notice && <p className="intro-copy" role="status">{notice}</p>}
      </section>

      <section className="card table-card">
        <PanelHeader title="Daftar voucher" note={loading ? 'Memuat...' : `${rows.length} voucher di database`} />
        {error ? (
          <p className="intro-copy">{error}</p>
        ) : (
          <div className="table-scroll"><table className="data-table"><thead><tr><th>Kode</th><th>Diskon</th><th>Min. belanja</th><th>Kadaluarsa</th><th>Status</th><th aria-label="Aksi" /></tr></thead><tbody>
            {rows.length ? rows.map((row) => (
              <tr key={row.id}>
                <td><span className="order-id">{row.code}</span></td>
                <td>{row.discountPercentage > 0 ? `${row.discountPercentage}%` : formatRupiah(row.discountAmount)}</td>
                <td className="price">{formatRupiah(row.minPurchase)}</td>
                <td className="text-secondary">{row.expiredAt ? new Date(row.expiredAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '-'}</td>
                <td><StatusBadge status={row.isActive ? 'Aktif' : 'Nonaktif'} /></td>
                <td><button className="btn btn-outline" type="button" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => remove(row)}>Hapus</button></td>
              </tr>
            )) : <tr><td className="empty-state" colSpan={6}>{loading ? 'Memuat...' : 'Belum ada voucher.'}</td></tr>}
          </tbody></table></div>
        )}
      </section>
    </div>
  )
}
