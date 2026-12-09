import { useState, type FormEvent } from 'react'
import { Icon, PanelHeader } from '../components/DashboardUI'
import { loadStoreSettings, saveStoreSettings, defaultStoreSettings, type StoreSettings } from '../lib/storeSettings'

export default function Settings() {
  const [saved, setSaved] = useState(false)
  const [settings, setSettings] = useState<StoreSettings>(() => loadStoreSettings() ?? defaultStoreSettings)

  function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const next: StoreSettings = {
      name: String(form.get('storeName') ?? settings.name),
      email: String(form.get('storeEmail') ?? settings.email),
      phone: String(form.get('storePhone') ?? settings.phone),
      timezone: String(form.get('timezone') ?? settings.timezone),
      address: String(form.get('address') ?? settings.address),
      qrisImageUrl: String(form.get('qrisUrl') ?? settings.qrisImageUrl).trim(),
    }
    setSettings(next)
    saveStoreSettings(next)
    // Key lama yang dibaca halaman sukses checkout — tulis juga agar sinkron.
    try {
      window.localStorage.setItem('rigcraft-qris-image-url', next.qrisImageUrl)
    } catch { /* abaikan */ }
    setSaved(true)
    window.setTimeout(() => setSaved(false), 2800)
  }

  return (
    <form className="page-stack settings-page" onSubmit={saveSettings}>
      <section className="card settings-section"><PanelHeader title="Informasi toko" note="Tersimpan di browser ini dan tampil di footer toko." /><div className="form-grid settings-grid"><label>Nama toko<input name="storeName" defaultValue={settings.name} /></label><label>Email operasional<input name="storeEmail" type="email" defaultValue={settings.email} /></label><label>Nomor telepon<input name="storePhone" type="tel" defaultValue={settings.phone} /></label><label>Zona waktu<select name="timezone" defaultValue={settings.timezone}><option value="WIB">WIB · Jakarta (UTC+7)</option><option value="WITA">WITA · Makassar (UTC+8)</option><option value="WIT">WIT · Jayapura (UTC+9)</option></select></label><label className="form-full">Alamat toko<textarea name="address" defaultValue={settings.address} rows={3} /></label></div></section>
      <section className="card settings-section"><PanelHeader title="QRIS toko" note="Gambar QR tampil di halaman sukses checkout. Isi URL gambar (mis. dari postimages/imgbb)." /><div className="form-grid settings-grid"><label className="form-full">URL gambar QRIS<input name="qrisUrl" type="url" defaultValue={settings.qrisImageUrl} placeholder="https://...png" /></label></div>{settings.qrisImageUrl && <img src={settings.qrisImageUrl} alt="Pratinjau QRIS toko" style={{ maxWidth: 220, width: '100%', borderRadius: 8, marginTop: 8 }} />}</section>
      <div className="settings-footer"><span className={`save-feedback ${saved ? 'is-visible' : ''}`} role="status">Pengaturan berhasil disimpan.</span><button className="btn btn-primary" type="submit"><Icon name="edit" /> Simpan perubahan</button></div>
    </form>
  )
}
