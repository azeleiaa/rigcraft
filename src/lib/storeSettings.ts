// Pengaturan toko disimpan di localStorage (per browser) dan dipakai
// bersama oleh halaman Pengaturan admin dan footer storefront.

export const STORE_SETTINGS_KEY = 'rigcraft-store-settings'

export interface StoreSettings {
  name: string
  email: string
  phone: string
  timezone: string
  address: string
  /** URL gambar QRIS statis toko (dipakai halaman sukses checkout). */
  qrisImageUrl: string
}

export const defaultStoreSettings: StoreSettings = {
  name: 'RigCraft',
  email: 'halo@rigcraft.id',
  phone: '+62 21 5550 1945',
  timezone: 'WIB',
  address: 'Jl. Teknologi No. 88, Jakarta Selatan, DKI Jakarta 12190',
  qrisImageUrl: '',
}

// null = user belum pernah menyimpan pengaturan, biarkan pemanggil pakai fallback-nya.
export function loadStoreSettings(): StoreSettings | null {
  try {
    const saved = window.localStorage.getItem(STORE_SETTINGS_KEY)
    if (!saved) return null
    const parsed: any = JSON.parse(saved)
    if (!parsed || typeof parsed !== 'object') return null
    return {
      name: String(parsed.name ?? defaultStoreSettings.name),
      email: String(parsed.email ?? defaultStoreSettings.email),
      phone: String(parsed.phone ?? defaultStoreSettings.phone),
      timezone: String(parsed.timezone ?? defaultStoreSettings.timezone),
      address: String(parsed.address ?? defaultStoreSettings.address),
      qrisImageUrl: String(parsed.qrisImageUrl ?? ''),
    }
  } catch {
    return null
  }
}

export function saveStoreSettings(settings: StoreSettings) {
  window.localStorage.setItem(STORE_SETTINGS_KEY, JSON.stringify(settings))
}

// Nomor telepon -> link WhatsApp (format internasional 62...).
export function whatsappLink(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '')
  const international = digits.startsWith('0') ? `62${digits.slice(1)}` : digits
  return `https://wa.me/${international}`
}
