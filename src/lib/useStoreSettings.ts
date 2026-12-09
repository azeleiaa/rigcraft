import { useEffect, useState } from 'react'
import { settingsApi } from './api'
import {
  STORE_SETTINGS_EVENT,
  defaultStoreSettings,
  loadStoreSettings,
  normalizeStoreSettings,
  saveStoreSettings,
  type StoreSettings,
} from './storeSettings'

/**
 * Pengaturan toko untuk storefront: langsung pakai cache localStorage,
 * lalu sinkron dari database saat halaman dibuka.
 */
export function useStoreSettings(): StoreSettings {
  const [settings, setSettings] = useState<StoreSettings>(
    () => loadStoreSettings() ?? defaultStoreSettings,
  )

  useEffect(() => {
    let active = true

    settingsApi
      .get()
      .then((res) => {
        const data = (res as any)?.data?.data ?? (res as any)?.data
        if (!active || !data || typeof data !== 'object') return
        const next = normalizeStoreSettings(data)
        saveStoreSettings(next)
        setSettings(next)
      })
      .catch(() => {
        // Offline / API gagal: tetap pakai cache atau default.
      })

    function handleUpdate() {
      setSettings(loadStoreSettings() ?? defaultStoreSettings)
    }
    window.addEventListener(STORE_SETTINGS_EVENT, handleUpdate)

    return () => {
      active = false
      window.removeEventListener(STORE_SETTINGS_EVENT, handleUpdate)
    }
  }, [])

  return settings
}
