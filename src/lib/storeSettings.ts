// Pengaturan toko: cache di localStorage + sinkron dari database lewat API.
// Halaman Pengaturan admin menulis ke database, storefront membacanya.

export const STORE_SETTINGS_KEY = 'rigcraft-store-settings'
export const STORE_SETTINGS_EVENT = 'rigcraft-store-settings-updated'

export interface StoreSettings {
  name: string
  tagline: string
  email: string
  phone: string
  timezone: string
  address: string
  hours: string
  mapsUrl: string
  /** URL gambar QRIS statis toko (dipakai halaman sukses checkout). */
  qrisImageUrl: string
  instagram: string
  youtube: string
  x: string
  paymentMethods: string[]
  shippingCouriers: string[]
}

export const defaultStoreSettings: StoreSettings = {
  name: 'RigCraft',
  tagline: 'Premium gaming rigs dan hardware komputer yang dirakit di Jakarta, Indonesia. Built by gamers for ultimate gamers.',
  email: 'support@rigcraft.co.id',
  phone: '+62 812-3456-7890',
  timezone: 'WIB',
  address: 'RigCraft HQ, Ruko Mangga Dua Mall No. 42, Mangga Dua Selatan, Kecamatan Sawah Besar, Jakarta Pusat, DKI Jakarta 10730',
  hours: 'Senin – Sabtu: 10:00 – 20:00 WIB\nMinggu & tanggal merah: Libur',
  mapsUrl: 'https://maps.google.com/?q=Mangga+Dua+Mall+Jakarta',
  qrisImageUrl: '',
  instagram: 'https://instagram.com',
  youtube: 'https://youtube.com',
  x: 'https://x.com',
  paymentMethods: ['BCA', 'Mandiri', 'QRIS', 'Kredivo', 'GoPay', 'ShopeePay'],
  shippingCouriers: ['JNE', 'SiCepat', 'GoSend', 'J&T'],
}

function stringList(value: unknown, fallback: string[]): string[] {
  if (Array.isArray(value)) {
    const items = value.map((item) => String(item ?? '').trim()).filter(Boolean)
    return items.length ? items : fallback
  }
  if (typeof value === 'string') {
    const items = value.split(/[\n,]+/).map((item) => item.trim()).filter(Boolean)
    return items.length ? items : fallback
  }
  return fallback
}

export function normalizeStoreSettings(input: any): StoreSettings {
  const source = input && typeof input === 'object' ? input : {}
  return {
    name: String(source.name ?? defaultStoreSettings.name),
    tagline: String(source.tagline ?? defaultStoreSettings.tagline),
    email: String(source.email ?? defaultStoreSettings.email),
    phone: String(source.phone ?? defaultStoreSettings.phone),
    timezone: String(source.timezone ?? defaultStoreSettings.timezone),
    address: String(source.address ?? defaultStoreSettings.address),
    hours: String(source.hours ?? defaultStoreSettings.hours),
    mapsUrl: String(source.mapsUrl ?? defaultStoreSettings.mapsUrl),
    qrisImageUrl: String(source.qrisImageUrl ?? ''),
    instagram: String(source.instagram ?? defaultStoreSettings.instagram),
    youtube: String(source.youtube ?? defaultStoreSettings.youtube),
    x: String(source.x ?? defaultStoreSettings.x),
    paymentMethods: stringList(source.paymentMethods, defaultStoreSettings.paymentMethods),
    shippingCouriers: stringList(source.shippingCouriers, defaultStoreSettings.shippingCouriers),
  }
}

// null = user belum pernah menyimpan pengaturan, biarkan pemanggil pakai fallback-nya.
export function loadStoreSettings(): StoreSettings | null {
  try {
    const saved = window.localStorage.getItem(STORE_SETTINGS_KEY)
    if (!saved) return null
    const parsed: any = JSON.parse(saved)
    if (!parsed || typeof parsed !== 'object') return null
    return normalizeStoreSettings(parsed)
  } catch {
    return null
  }
}

export function saveStoreSettings(settings: StoreSettings) {
  try {
    window.localStorage.setItem(STORE_SETTINGS_KEY, JSON.stringify(settings))
    // Sinkronkan key lama yang dibaca halaman sukses checkout.
    window.localStorage.setItem('rigcraft-qris-image-url', settings.qrisImageUrl)
    window.dispatchEvent(new Event(STORE_SETTINGS_EVENT))
  } catch {
    // Storage can be unavailable in restricted browser modes.
  }
}

// Nomor telepon -> link WhatsApp (format internasional 62...).
export function whatsappLink(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '')
  const international = digits.startsWith('0') ? `62${digits.slice(1)}` : digits
  return `https://wa.me/${international}`
}
