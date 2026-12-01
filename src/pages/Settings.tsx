import { useEffect, useState, type FormEvent } from 'react'
import { authApi } from '../lib/api'
import { Icon, PanelHeader } from '../components/DashboardUI'

const STORE_KEY = 'rigcraft-store-settings'

interface StoreSettings {
  name: string
  email: string
  phone: string
  timezone: string
  address: string
  notifications: { orders: boolean; stock: boolean; reports: boolean }
}

const defaultSettings: StoreSettings = {
  name: 'RigCraft',
  email: 'halo@rigcraft.id',
  phone: '+62 21 5550 1945',
  timezone: 'WIB',
  address: 'Jl. Teknologi No. 88, Jakarta Selatan, DKI Jakarta 12190',
  notifications: { orders: true, stock: true, reports: false },
}

function loadSettings(): StoreSettings {
  try {
    const saved = window.localStorage.getItem(STORE_KEY)
    if (!saved) return defaultSettings
    const parsed = JSON.parse(saved)
    return {
      ...defaultSettings,
      ...parsed,
      notifications: { ...defaultSettings.notifications, ...(parsed.notifications ?? {}) },
    }
  } catch {
    return defaultSettings
  }
}

export default function Settings() {
  const [saved, setSaved] = useState(false)
  const [settings, setSettings] = useState<StoreSettings>(loadSettings)
  const [adminName, setAdminName] = useState('')
  const [adminEmail, setAdminEmail] = useState('')

  // Profil admin diambil live dari token login
  useEffect(() => {
    const user: any = authApi.getUser()
    if (user) {
      setAdminName(String(user.name ?? ''))
      setAdminEmail(String(user.email ?? ''))
    }
  }, [])

  function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const next: StoreSettings = {
      name: String(form.get('storeName') ?? settings.name),
      email: String(form.get('storeEmail') ?? settings.email),
      phone: String(form.get('storePhone') ?? settings.phone),
      timezone: String(form.get('timezone') ?? settings.timezone),
      address: String(form.get('address') ?? settings.address),
      notifications: {
        orders: form.get('notifyOrders') === 'on',
        stock: form.get('notifyStock') === 'on',
        reports: form.get('notifyReports') === 'on',
      },
    }
    setSettings(next)
    window.localStorage.setItem(STORE_KEY, JSON.stringify(next))
    setSaved(true)
    window.setTimeout(() => setSaved(false), 2800)
  }

  return (
    <form className="page-stack settings-page" onSubmit={saveSettings}>
      <section className="card settings-section"><PanelHeader title="Informasi toko" note="Tersimpan lokal di browser ini." /><div className="form-grid settings-grid"><label>Nama toko<input name="storeName" defaultValue={settings.name} /></label><label>Email operasional<input name="storeEmail" type="email" defaultValue={settings.email} /></label><label>Nomor telepon<input name="storePhone" type="tel" defaultValue={settings.phone} /></label><label>Zona waktu<select name="timezone" defaultValue={settings.timezone}><option value="WIB">WIB · Jakarta (UTC+7)</option><option value="WITA">WITA · Makassar (UTC+8)</option><option value="WIT">WIT · Jayapura (UTC+9)</option></select></label><label className="form-full">Alamat toko<textarea name="address" defaultValue={settings.address} rows={3} /></label></div></section>
      <section className="card settings-section"><PanelHeader title="Notifikasi" note="Preferensi disimpan lokal di browser ini." /><div className="settings-options">
        {[
          { key: 'notifyOrders' as const, title: 'Pesanan baru', description: 'Saat pesanan baru masuk ke toko.', checked: settings.notifications.orders },
          { key: 'notifyStock' as const, title: 'Peringatan stok', description: 'Saat stok produk mencapai batas minimum.', checked: settings.notifications.stock },
          { key: 'notifyReports' as const, title: 'Ringkasan mingguan', description: 'Laporan performa toko setiap Senin.', checked: settings.notifications.reports },
        ].map((item) => <label className="setting-option" key={item.key}><span><strong>{item.title}</strong><small>{item.description}</small></span><input type="checkbox" name={item.key} defaultChecked={item.checked} /></label>)}
      </div></section>
      <section className="card settings-section"><PanelHeader title="Keamanan akun" note="Data admin yang sedang masuk (dari server)." /><div className="form-grid settings-grid"><label>Nama administrator<input defaultValue={adminName} readOnly /></label><label>Email administrator<input type="email" defaultValue={adminEmail} readOnly /></label></div><div className="security-note"><span className="security-mark">✓</span><span><strong>Login JWT aktif</strong><small>Token tersimpan lokal; ganti password lewat pendaftaran akun baru.</small></span></div></section>
      <div className="settings-footer"><span className={`save-feedback ${saved ? 'is-visible' : ''}`} role="status">Pengaturan berhasil disimpan.</span><button className="btn btn-primary" type="submit"><Icon name="edit" /> Simpan perubahan</button></div>
    </form>
  )
}
