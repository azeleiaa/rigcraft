
import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { authApi, ordersApi } from '../../lib/api'
import { formatRupiah } from '../../storefront/data'
import { isOrderable, useStoreCart } from '../../storefront/StorefrontLayout'
import { StoreBreadcrumb, StoreIcon } from '../../storefront/StorefrontUI'
import indonesiaRegions from '../../lib/indonesiaRegions.json'

const shippingOptions = [
  {
    name: 'JNE Reguler (3–5 Hari Kerja)',
    detail: 'Pengiriman standar ke seluruh Indonesia dengan asuransi kehilangan komponen.',
    price: 25000,
  },
  {
    name: 'SiCepat Express (1–2 Hari Kerja)',
    detail: 'Prioritas kirim aman untuk area Bali dan sekitarnya.',
    price: 35000,
  },
  {
    name: 'GoSend Same Day (Hari Ini)',
    detail: 'Instan khusus Kota Denpasar dan sekitarnya (maks. 40km dari toko).',
    price: 50000,
  },
]

// Biaya jasa rakit + instalasi OS. Harus sama dengan ASSEMBLY_FEE di OrderController.php.
const ASSEMBLY_FEE = 250000

// QR statis toko (keputusan + dosen; ganti Midtrans Snap).
// Prioritas: Pengaturan admin (localStorage) -> VITE_QRIS_IMAGE_URL (build).
// Midtrans dipertahankan nonaktif — lihat catatan di PaymentController BE.
function qrisImageUrl(): string {
  try {
    const saved = window.localStorage.getItem('rigcraft-qris-image-url')
    if (saved) return saved
  } catch { /* abaikan */ }
  return import.meta.env.VITE_QRIS_IMAGE_URL || '/qris-toko.png'
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.size > 2 * 1024 * 1024) {
      reject(new Error('Ukuran gambar maksimal 2MB.'))
      return
    }
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('Gagal membaca gambar.'))
    reader.readAsDataURL(file)
  })
}

function QrPayPanel({ orderId, orderNumber, total, onUploaded }: { orderId: string; orderNumber: string; total: number; onUploaded: () => void }) {
  const [fileName, setFileName] = useState('')
  const [preview, setPreview] = useState('')
  const [notice, setNotice] = useState('')
  const [sending, setSending] = useState(false)
  const qris = qrisImageUrl()

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setNotice('')
    try {
      const dataUrl = await readFileAsDataUrl(file)
      setPreview(dataUrl)
      setFileName(file.name)
      ;(window as any).__proofDataUrl = dataUrl
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal membaca gambar.')
    }
  }

  async function sendProof() {
    const dataUrl: string = (window as any).__proofDataUrl || ''
    if (!dataUrl) {
      setNotice('Pilih foto bukti transfer dulu.')
      return
    }
    setSending(true)
    setNotice('')
    try {
      await ordersApi.uploadProof(orderId, dataUrl)
      ;(window as any).__proofDataUrl = ''
      onUploaded()
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Gagal mengirim bukti.')
    } finally {
      setSending(false)
    }
  }

  return (
    <section className="sf-payment-card">
      <div className="sf-payment-head">
        <span className="sf-eyebrow">PEMBAYARAN QRIS</span>
        <h2>Scan QR, lalu unggah bukti</h2>
        <p>Bayar dengan nominal pas sesuai total di bawah, kemudian unggah foto bukti transfer agar pesanan bisa diproses admin.</p>
      </div>

      <div className="sf-payment-body">
        <div className="sf-payment-qr">
          {qris ? (
            <img src={qris} alt="QRIS toko RigCraft" />
          ) : (
            <p>QRIS toko belum dipasang admin. Hubungi admin untuk nomor QRIS.</p>
          )}
          <small>QRIS resmi RigCraft</small>
        </div>

        <div className="sf-payment-info">
          <div className="sf-payment-line">
            <span>Nomor pesanan</span>
            <strong>{orderNumber}</strong>
          </div>
          <div className="sf-payment-line">
            <span>Total dibayar (pas)</span>
            <strong className="sf-payment-total">{formatRupiah(total)}</strong>
          </div>
          <p className="sf-payment-hint">Cantumkan nomor pesanan di berita transfer bila memungkinkan.</p>

          <label className="sf-proof-upload">
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={onFile} />
            <span>{fileName ? 'Ganti foto bukti' : 'Pilih foto bukti transfer'}</span>
          </label>
          {fileName && <small className="sf-proof-filename">{fileName}</small>}

          {preview && <img className="sf-proof-preview" src={preview} alt="Pratinjau bukti transfer" />}
          {notice && <p className="sf-form-notice" role="status">{notice}</p>}

          <button className="sf-button" type="button" onClick={sendProof} disabled={sending || !preview}>
            {sending ? 'Mengirim...' : 'Kirim bukti pembayaran'}
          </button>
          <small className="sf-payment-hint">Pesanan baru diproses setelah bukti pembayaran diverifikasi admin.</small>
        </div>
      </div>
    </section>
  )
}

export default function Checkout() {
  const {
    items,
    subtotal,
    voucher,
    clearCart,
    removeFromCart,
    applyVoucher,
    removeVoucher,
  } = useStoreCart()

  const [shippingIndex, setShippingIndex] = useState(0)
  const [assemblyChoice, setAssemblyChoice] = useState<boolean | null>(null)
  const [province, setProvince] = useState('')
  const [city, setCity] = useState('')
  const [postal, setPostal] = useState('')
  const [couponInput, setCouponInput] = useState('')
  const [couponMessage, setCouponMessage] = useState('')
  const [applying, setApplying] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const [done, setDone] = useState<{
    orderId: string
    orderNumber: string
    total: number
  } | null>(null)
  const [proofUploaded, setProofUploaded] = useState(false)

  const token = authApi.getToken()
  const user: any = authApi.getUser()

  const blocked = items.filter((item) => !isOrderable(item.product))
  const hasComponents = items.some(
    (item) => (item.product as { type?: string }).type !== 'prebuilt_pc',
  )
  const hasPrebuilt = items.some(
    (item) => (item.product as { type?: string }).type === 'prebuilt_pc',
  )
  // Prebuilt default "langsung dirakit"; komponen default belum termasuk jasa rakit.
  const assemblyService = assemblyChoice ?? (hasPrebuilt && !hasComponents)
  const assemblyFee = hasComponents && assemblyService ? ASSEMBLY_FEE : 0

  const provinceData = useMemo(
    () => indonesiaRegions.find((item) => item.id === province),
    [province],
  )
  const cityOptions = provinceData?.cities ?? []
  const cityData = cityOptions.find((item) => item.name === city)
  const postalOptions = cityData?.postalCodes ?? []

  const discount = voucher?.discount ?? 0
  const isDenpasar = /denpasar/i.test(city)
  const shippingCost = isDenpasar ? 0 : shippingOptions[shippingIndex].price
  // Total yang dibayar via QR statis: produk - voucher + ongkir + jasa rakit opsional.
  // Ongkir gratis hanya untuk Kota Denpasar; backend memvalidasi ulang.
  const total = subtotal - discount + shippingCost + assemblyFee
  const shippingLabel = shippingOptions[shippingIndex].name

  async function applyCoupon() {
    const code = couponInput.trim()

    if (!code) {
      setCouponMessage('Masukkan kode promo dulu.')
      return
    }

    setApplying(true)

    try {
      setCouponMessage(await applyVoucher(code))
    } catch (err) {
      setCouponMessage(
        err instanceof Error ? err.message : 'Kode promo tidak valid.',
      )
    } finally {
      setApplying(false)
    }
  }

  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')

    if (!token) {
      setError('Silakan masuk dulu sebelum membuat pesanan.')
      return
    }

    if (blocked.length > 0) {
      setError(
        'Hapus item yang belum bisa diproses dari keranjang terlebih dahulu.',
      )
      return
    }

    const form = new FormData(event.currentTarget)

    const fullName = String(form.get('fullName') ?? '').trim()
    const phone = String(form.get('phone') ?? '').trim()
    const street = String(form.get('address') ?? '').trim()
    const provinceName = (provinceData?.name ?? '')
      .replace(/^Dki /, 'DKI ')
      .replace(/^Di /, 'DI ')
    const city = String(form.get('city') ?? '').trim()
    const postal = String(form.get('postal') ?? '').trim()

    if (!provinceName) {
      setError('Pilih provinsi pengiriman dulu.')
      return
    }

    if (!city) {
      setError('Pilih kota/kabupaten pengiriman dulu.')
      return
    }

    if (!/^08\d{9,12}$/.test(phone)) {
      setError('Nomor telepon tidak valid. Gunakan format Indonesia, contoh: 081234567890.')
      return
    }

    if (!/^\d{5}$/.test(postal)) {
      setError('Kode pos harus terdiri dari 5 digit angka.')
      return
    }

    const address = `${fullName} (${phone}) — ${street}, ${city}, ${provinceName} ${postal}`

    setSubmitting(true)

    try {
      const res = await ordersApi.checkout({
        items: items.map(({ product, quantity }) => ({
          productId: product.slug,
          quantity,
        })),
        shippingDetails: {
          courier: shippingOptions[shippingIndex].name,
          address,
          shippingCost,
          city,
          province: provinceName,
          postal,
        },

        // QR statis (bukan Midtrans): user bayar manual lalu upload bukti.
        paymentMethod: 'QR Statis',

        // Jasa rakit opsional; backend menghitung ulang biayanya.
        assemblyService: items.length > 0 && assemblyService,

        voucherCode: voucher?.code,
        customerName: fullName,
        customerEmail: user?.email,
      })

      const data: any = res.data ?? {}
      const orderId: string = String(data.id ?? data._id ?? '')
      const orderNumber: string = String(
        data.orderNumber ??
          data.order_number ??
          (res as any).orderNumber ??
          '',
      )
      const totalAmount: number = Number(
        data.totalAmount ?? data.total_amount ?? total,
      )

      // QR statis: tidak ada popup — order tercatat Menunggu Pembayaran,
      // user bayar manual ke QR toko lalu upload bukti (di halaman sukses).
      setDone({ orderId, orderNumber, total: totalAmount })
      setProofUploaded(false)
      clearCart()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Pesanan gagal diproses. Coba lagi.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  if (done) {
    if (!proofUploaded) {
      return (
        <div className="sf-container sf-checkout-complete">
          <span className="sf-eyebrow">PEMBAYARAN PESANAN</span>
          <h1>Selesaikan pembayaranmu.</h1>
          <p className="sf-complete-lead">
            Pesanan <strong>{done.orderNumber}</strong> sudah dibuat. Scan QRIS, bayar sesuai nominal,
            lalu unggah bukti transfer agar pesanan dapat diproses.
          </p>

          <QrPayPanel
            orderId={done.orderId}
            orderNumber={done.orderNumber}
            total={done.total}
            onUploaded={() => setProofUploaded(true)}
          />

          <p><Link className="sf-text-link" to="/pesanan-saya">Lihat pesanan saya</Link></p>
        </div>
      )
    }

    return (
      <div className="sf-container sf-checkout-complete sf-checkout-thanks">
        <span className="sf-complete-icon">
          <StoreIcon name="check" />
        </span>

        <span className="sf-eyebrow">BUKTI PEMBAYARAN TERKIRIM</span>

        <h1>Terima kasih sudah memilih RigCraft.</h1>
        <p className="sf-complete-lead">
          Pesanan <strong>{done.orderNumber}</strong> sudah kami terima beserta bukti pembayarannya.
          Admin akan memverifikasi pembayaranmu. Pantau status pesanan di halaman Pesanan Saya.
        </p>

        <Link className="sf-button" to="/pesanan-saya">
          Lihat Pesanan Saya
        </Link>
      </div>
    )
  }

  return (
    <div className="sf-container sf-flow-page">
      <StoreBreadcrumb
        items={[
          { label: 'Beranda', to: '/' },
          { label: 'Keranjang', to: '/keranjang' },
          { label: 'Pembayaran' },
        ]}
      />

      <div className="sf-flow-heading">
        <div>
          <span className="sf-eyebrow">LANGKAH 02 DARI 03</span>
          <h1>Checkout Pesanan</h1>
        </div>

        <div className="sf-checkout-progress">
          <span className="is-done">
            <i>✓</i> Keranjang Belanja
          </span>
          <b />
          <span className="is-current">
            <i>2</i> Proses Pesanan
          </span>
          <b />
          <span>
            <i>3</i> Konfirmasi Pesanan
          </span>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="sf-empty-cart">
          <h2>Belum ada item untuk diproses</h2>
          <p>Isi keranjang dulu, lalu lanjut ke checkout.</p>
          <Link className="sf-button" to="/katalog">
            Kembali ke katalog
          </Link>
        </div>
      ) : (
        <form className="sf-checkout-layout" onSubmit={submitOrder}>
          <div className="sf-checkout-forms">
            {!token && (
              <div className="sf-cart-note">
                Kamu belum masuk.{' '}
                <Link to="/masuk" state={{ from: '/checkout' }}>
                  <strong>Masuk di sini</strong>
                </Link>{' '}
                untuk melanjutkan pesanan.
              </div>
            )}

            {blocked.length > 0 && (
              <div className="sf-cart-note">
                <strong>
                  Item berikut belum bisa diproses lewat checkout:
                </strong>

                {blocked.map((item) => (
                  <div key={item.product.slug}>
                    {item.product.name}{' '}
                    <button
                      className="sf-text-link"
                      type="button"
                      onClick={() => removeFromCart(item.product.slug)}
                    >
                      Hapus
                    </button>
                  </div>
                ))}
              </div>
            )}

            <section className="sf-form-panel">
              <div className="sf-form-panel-heading">
                <h2>Alamat Pengiriman</h2>
                <span>01</span>
              </div>

              <div className="sf-checkout-fields">
                <label>
                  Nama Lengkap
                  <input
                    name="fullName"
                    required
                    autoComplete="name"
                    defaultValue={user?.name ?? ''}
                    placeholder="Masukkan nama lengkap penerima"
                  />
                </label>

                <label>
                  Nomor Telepon
                  <input
                    name="phone"
                    required
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    pattern="08[0-9]{9,12}"
                    maxLength={14}
                    title="Format Indonesia: 08 diikuti 9–12 digit angka"
                    placeholder="08..."
                  />
                </label>

                <label className="sf-field-full">
                  Alamat Lengkap
                  <textarea
                    name="address"
                    required
                    rows={3}
                    autoComplete="street-address"
                    placeholder="Nama jalan, nomor rumah, RT/RW, kelurahan, kecamatan"
                  />
                </label>

                <label>
                  Provinsi
                  <select
                    name="province"
                    required
                    autoComplete="address-level1"
                    value={province}
                    onChange={(event) => {
                      setProvince(event.target.value)
                      setCity('')
                      setPostal('')
                    }}
                  >
                    <option value="">Pilih provinsi</option>
                    {indonesiaRegions.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name.replace(/^Dki /, 'DKI ').replace(/^Di /, 'DI ')}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Kota / Kabupaten
                  <select
                    name="city"
                    required
                    autoComplete="address-level2"
                    value={city}
                    disabled={!province}
                    onChange={(event) => {
                      setCity(event.target.value)
                      setPostal('')
                    }}
                  >
                    <option value="">{province ? 'Pilih kota/kabupaten' : 'Pilih provinsi dulu'}</option>
                    {cityOptions.map((item) => (
                      <option key={item.id} value={item.name}>{item.name}</option>
                    ))}
                  </select>
                </label>

                <label>
                  Kode Pos
                  {postalOptions.length > 0 ? (
                    <select
                      name="postal"
                      required
                      autoComplete="postal-code"
                      value={postal}
                      disabled={!city}
                      onChange={(event) => setPostal(event.target.value)}
                    >
                      <option value="">{city ? 'Pilih kode pos' : 'Pilih kota dulu'}</option>
                      {postalOptions.map((code) => (
                        <option key={code} value={code}>{code}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      name="postal"
                      required
                      inputMode="numeric"
                      pattern="[0-9]{5}"
                      maxLength={5}
                      autoComplete="postal-code"
                      title="Kode pos 5 digit angka"
                      value={postal}
                      disabled={!city}
                      onChange={(event) => setPostal(event.target.value)}
                      placeholder={city ? 'Masukkan kode pos' : 'Pilih kota dulu'}
                    />
                  )}
                </label>
              </div>
            </section>

            <section className="sf-form-panel">
              <div className="sf-form-panel-heading">
                <h2>Metode Pengiriman</h2>
                <span>02</span>
              </div>

              <p className="sf-shipping-note">
                {isDenpasar
                  ? 'Kota Denpasar: gratis ongkir untuk semua kurir di atas.'
                  : 'Gratis ongkir hanya untuk Kota Denpasar. Wilayah lain dikenakan ongkir sesuai kurir.'}
              </p>

              <div className="sf-choice-list">
                {shippingOptions.map((option, index) => (
                  <label
                    className={`sf-choice-row ${
                      shippingIndex === index ? 'is-selected' : ''
                    }`}
                    key={option.name}
                  >
                    <input
                      type="radio"
                      name="shipping"
                      checked={shippingIndex === index}
                      onChange={() => setShippingIndex(index)}
                    />

                    <span className="sf-choice-copy">
                      <strong>{option.name}</strong>
                      <small>{option.detail}</small>
                    </span>

                    <b>
                      {isDenpasar
                        ? 'GRATIS'
                        : formatRupiah(option.price)}
                    </b>
                  </label>
                ))}
              </div>
            </section>

            {items.length > 0 && (
              <section className="sf-form-panel">
                <div className="sf-form-panel-heading">
                  <h2>Jasa Perakitan</h2>
                  <span>03</span>
                </div>

                <div className="sf-choice-list">
                  {hasComponents ? (
                    <>
                      <label
                        className={`sf-choice-row ${
                          assemblyService ? 'is-selected' : ''
                        }`}
                      >
                        <input
                          type="radio"
                          name="assembly"
                          checked={assemblyService}
                          onChange={() => setAssemblyChoice(true)}
                        />

                        <span className="sf-choice-copy">
                          <strong>Ya, rakitkan PC saya</strong>
                          <small>
                            Dirakit teknisi RigCraft + instalasi OS + stress test
                            24 jam sebelum dikirim.
                          </small>
                        </span>

                        <b>{formatRupiah(ASSEMBLY_FEE)}</b>
                      </label>

                      <label
                        className={`sf-choice-row ${
                          !assemblyService ? 'is-selected' : ''
                        }`}
                      >
                        <input
                          type="radio"
                          name="assembly"
                          checked={!assemblyService}
                          onChange={() => setAssemblyChoice(false)}
                        />

                        <span className="sf-choice-copy">
                          <strong>Tidak, saya rakit sendiri</strong>
                          <small>
                            Komponen dikirim terpisah tanpa biaya jasa rakit.
                          </small>
                        </span>

                        <b>Rp 0</b>
                      </label>
                    </>
                  ) : (
                    <>
                      <label
                        className={`sf-choice-row ${
                          assemblyService ? 'is-selected' : ''
                        }`}
                      >
                        <input
                          type="radio"
                          name="assembly"
                          checked={assemblyService}
                          onChange={() => setAssemblyChoice(true)}
                        />

                        <span className="sf-choice-copy">
                          <strong>Ya, langsung dirakit &amp; dites</strong>
                          <small>
                            PC dikirim siap pakai — sudah termasuk perakitan,
                            instalasi OS, dan stress test.
                          </small>
                        </span>

                        <b>Termasuk</b>
                      </label>

                      <label
                        className={`sf-choice-row ${
                          !assemblyService ? 'is-selected' : ''
                        }`}
                      >
                        <input
                          type="radio"
                          name="assembly"
                          checked={!assemblyService}
                          onChange={() => setAssemblyChoice(false)}
                        />

                        <span className="sf-choice-copy">
                          <strong>Tidak, kirim komponen terpisah</strong>
                          <small>
                            PC dikirim belum dirakit untuk Anda rakit sendiri.
                          </small>
                        </span>

                        <b>Rp 0</b>
                      </label>
                    </>
                  )}
                </div>
              </section>
            )}
          </div>

          <aside className="sf-order-summary sf-checkout-summary">
            <h2>Ringkasan Pesanan</h2>

            <div className="sf-checkout-items">
              {items.map((item) => (
                <div className="sf-checkout-item" key={item.product.slug}>
                  <img src={item.product.image} alt="" />

                  <span>
                    <strong>{item.product.name}</strong>
                    <small>× {item.quantity}</small>
                  </span>

                  <b>
                    {formatRupiah(item.product.price * item.quantity)}
                  </b>
                </div>
              ))}
            </div>

            <p>
              <span>Subtotal Produk</span>
              <strong>{formatRupiah(subtotal)}</strong>
            </p>

            <p>
              <span>Estimasi Ongkir ({shippingLabel.split(' ')[0]})</span>
              <strong>
                {shippingCost === 0 ? 'GRATIS' : formatRupiah(shippingCost)}
              </strong>
            </p>

            {items.length > 0 && (
              <p>
                <span>{hasComponents ? 'Jasa Rakit & Instalasi OS' : 'Perakitan Prebuilt'}</span>
                <strong>
                  {hasComponents
                    ? (assemblyService ? formatRupiah(assemblyFee) : 'Tidak dipilih')
                    : (assemblyService ? 'Termasuk' : 'Tidak dirakit')}
                </strong>
              </p>
            )}

            <div className="sf-summary-divider" />

            <label className="sf-coupon-label" htmlFor="checkout-coupon">
              Kode Voucher / Promo
            </label>

            <div className="sf-coupon">
              <input
                id="checkout-coupon"
                value={couponInput}
                onChange={(event) => setCouponInput(event.target.value)}
                placeholder="Masukkan kode promo"
              />

              <button
                type="button"
                onClick={applyCoupon}
                disabled={applying}
              >
                {applying ? '...' : 'Terapkan'}
              </button>
            </div>

            {couponMessage && (
              <p className={`sf-coupon-message ${voucher ? 'is-success' : ''}`}>
                {couponMessage}
              </p>
            )}

            {voucher && (
              <button
                className="sf-text-link"
                type="button"
                onClick={() => {
                  removeVoucher()
                  setCouponMessage('')
                }}
              >
                Hapus voucher {voucher.code}
              </button>
            )}

            {discount > 0 && (
              <p>
                <span>Diskon Promo</span>
                <strong className="sf-discount">
                  -{formatRupiah(discount)}
                </strong>
              </p>
            )}

            <p className="sf-total-row">
              <span>Total Pembayaran</span>
              <strong>{formatRupiah(total)}</strong>
            </p>

            {error && (
              <p className="sf-form-notice" role="alert">
                {error}
              </p>
            )}

            <button
              className="sf-button sf-summary-button"
              type="submit"
              disabled={submitting || !token || blocked.length > 0}
            >
              {submitting ? 'Memproses...' : 'Buat Pesanan'}
              <StoreIcon name="arrow" />
            </button>

            <small className="sf-secure-note">
              <StoreIcon name="shield" /> Dengan melanjutkan, kamu menyetujui
              Syarat &amp; Ketentuan RigCraft.
            </small>
          </aside>
        </form>
      )}
    </div>
  )
}
