import { useEffect, useState, type FormEvent } from 'react'
import { adminApi, settingsApi } from '../lib/api'
import { Icon, PanelHeader } from '../components/DashboardUI'
import {
  defaultStoreSettings,
  loadStoreSettings,
  normalizeStoreSettings,
  saveStoreSettings,
  type StoreSettings,
} from '../lib/storeSettings'

function splitList(value: string): string[] {
  return value.split(/[\n,]+/).map((item) => item.trim()).filter(Boolean)
}

export default function Settings() {
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [settings, setSettings] = useState<StoreSettings>(() => loadStoreSettings() ?? defaultStoreSettings)
  const [paymentText, setPaymentText] = useState(() => (loadStoreSettings() ?? defaultStoreSettings).paymentMethods.join(', '))
  const [courierText, setCourierText] = useState(() => (loadStoreSettings() ?? defaultStoreSettings).shippingCouriers.join(', '))

  useEffect(() => {
    let active = true
    settingsApi
      .get()
      .then((res) => {
        const data = (res as any)?.data?.data ?? (res as any)?.data
        if (!active || !data || typeof data !== 'object') return
        const next = normalizeStoreSettings(data)
        setSettings(next)
        setPaymentText(next.paymentMethods.join(', '))
        setCourierText(next.shippingCouriers.join(', '))
        saveStoreSettings(next)
      })
      .catch(() => {
        // API gagal: tetap tampilkan cache lokal.
      })
    return () => { active = false }
  }, [])

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')

    const next: StoreSettings = normalizeStoreSettings({
      ...settings,
      paymentMethods: splitList(paymentText),
      shippingCouriers: splitList(courierText),
    })

    setSettings(next)
    setPaymentText(next.paymentMethods.join(', '))
    setCourierText(next.shippingCouriers.join(', '))
    saveStoreSettings(next)

    try {
      const res = await adminApi.updateSettings(next)
      const data = (res as any)?.data?.data ?? (res as any)?.data
      if (data && typeof data === 'object') {
        const synced = normalizeStoreSettings(data)
        setSettings(synced)
        setPaymentText(synced.paymentMethods.join(', '))
        setCourierText(synced.shippingCouriers.join(', '))
        saveStoreSettings(synced)
      }
      setSaved(true)
      window.setTimeout(() => setSaved(false), 2800)
    } catch (err) {
      setError(
        `Gagal menyimpan ke server: ${err instanceof Error ? err.message : 'coba lagi.'} Pengaturan sementara hanya tersimpan di browser ini.`,
      )
    } finally {
      setSaving(false)
    }
  }

  const qrisPreview = settings.qrisImageUrl.trim() || '/qris-toko.png'

  return (
    <form className="page-stack settings-page" onSubmit={saveSettings}>
      <section className="card settings-section">
        <PanelHeader title="Informasi toko" note="Data ini tampil di footer dan halaman Tentang toko." />
        <div className="form-grid settings-grid">
          <label>Nama toko<input value={settings.name} onChange={(event) => setSettings({ ...settings, name: event.target.value })} placeholder="RigCraft" /></label>
          <label>Email operasional<input type="email" value={settings.email} onChange={(event) => setSettings({ ...settings, email: event.target.value })} placeholder="support@rigcraft.co.id" /></label>
          <label>Nomor telepon<input type="tel" value={settings.phone} onChange={(event) => setSettings({ ...settings, phone: event.target.value })} placeholder="+62 812-3456-7890" /></label>
          <label>Zona waktu
            <select value={settings.timezone} onChange={(event) => setSettings({ ...settings, timezone: event.target.value })}>
              <option value="WIB">WIB · Jakarta (UTC+7)</option>
              <option value="WITA">WITA · Makassar (UTC+8)</option>
              <option value="WIT">WIT · Jayapura (UTC+9)</option>
            </select>
          </label>
          <label className="form-full">Tagline / deskripsi singkat<textarea rows={2} value={settings.tagline} onChange={(event) => setSettings({ ...settings, tagline: event.target.value })} /></label>
          <label className="form-full">Alamat toko<textarea rows={3} value={settings.address} onChange={(event) => setSettings({ ...settings, address: event.target.value })} /></label>
          <label className="form-full">Jam operasional<textarea rows={2} value={settings.hours} onChange={(event) => setSettings({ ...settings, hours: event.target.value })} placeholder={'Senin – Sabtu: 10:00 – 20:00 WIB\nMinggu & tanggal merah: Libur'} /></label>
          <label className="form-full">URL Google Maps<input type="url" value={settings.mapsUrl} onChange={(event) => setSettings({ ...settings, mapsUrl: event.target.value })} placeholder="https://maps.google.com/?q=..." /></label>
        </div>
      </section>

      <section className="card settings-section">
        <PanelHeader title="QRIS toko" note="Gambar QR tampil di halaman sukses checkout. Kosongkan untuk memakai QR bawaan /qris-toko.png." />
        <div className="form-grid settings-grid">
          <label className="form-full">URL gambar QRIS (opsional)<input type="url" value={settings.qrisImageUrl} onChange={(event) => setSettings({ ...settings, qrisImageUrl: event.target.value })} placeholder="https://...png" /></label>
        </div>
        <img src={qrisPreview} alt="Pratinjau QRIS toko" style={{ maxWidth: 220, width: '100%', borderRadius: 8, marginTop: 10 }} />
      </section>

      <section className="card settings-section">
        <PanelHeader title="Sosial media" note="Tautan ikon sosial di footer toko." />
        <div className="form-grid settings-grid">
          <label>Instagram<input type="url" value={settings.instagram} onChange={(event) => setSettings({ ...settings, instagram: event.target.value })} placeholder="https://instagram.com/..." /></label>
          <label>YouTube<input type="url" value={settings.youtube} onChange={(event) => setSettings({ ...settings, youtube: event.target.value })} placeholder="https://youtube.com/..." /></label>
          <label>X / Twitter<input type="url" value={settings.x} onChange={(event) => setSettings({ ...settings, x: event.target.value })} placeholder="https://x.com/..." /></label>
        </div>
      </section>

      <section className="card settings-section">
        <PanelHeader title="Pembayaran & pengiriman" note="Daftar ini tampil sebagai label di footer. Pisahkan dengan koma." />
        <div className="form-grid settings-grid">
          <label className="form-full">Metode pembayaran<input value={paymentText} onChange={(event) => setPaymentText(event.target.value)} placeholder="BCA, Mandiri, QRIS, Kredivo" /></label>
          <label className="form-full">Kurir pengiriman<input value={courierText} onChange={(event) => setCourierText(event.target.value)} placeholder="JNE, SiCepat, GoSend, J&T" /></label>
        </div>
      </section>

      <div className="settings-footer">
        <span className={`save-feedback ${saved ? 'is-visible' : ''}`} role="status">Pengaturan berhasil disimpan.</span>
        {error && <span className="settings-error" role="alert">{error}</span>}
        <button className="btn btn-primary" type="submit" disabled={saving}><Icon name="edit" /> {saving ? 'Menyimpan...' : 'Simpan perubahan'}</button>
      </div>
    </form>
  )
}
