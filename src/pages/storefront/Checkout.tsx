
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { authApi, ordersApi } from '../../lib/api'
import { formatRupiah } from '../../storefront/data'
import { isOrderable, useStoreCart } from '../../storefront/StorefrontLayout'
import { StoreBreadcrumb, StoreIcon } from '../../storefront/StorefrontUI'

const shippingOptions = [
  {
    name: 'JNE Reguler (3–5 Hari Kerja)',
    detail: 'Pengiriman standar dengan asuransi kehilangan komponen penuh.',
    price: 25000,
  },
  {
    name: 'SiCepat Express (1–2 Hari Kerja)',
    detail: 'Prioritas kirim aman sampai ke seluruh Jabodetabek.',
    price: 35000,
  },
  {
    name: 'GoSend Same Day (Hari Ini)',
    detail: 'Instan untuk khusus Jakarta dan sekitarnya (maks. 40km dari HQ).',
    price: 50000,
  },
]

// Midtrans Snap (popup bayar QRIS/VA/e-wallet/kartu). Client key publik, aman di frontend.
const MIDTRANS_CLIENT_KEY = import.meta.env.VITE_MIDTRANS_CLIENT_KEY || ''
const MIDTRANS_IS_PRODUCTION =
  String(import.meta.env.VITE_MIDTRANS_IS_PRODUCTION ?? 'false').toLowerCase() === 'true'

function loadSnapScript(): Promise<void> {
  if (typeof window !== 'undefined' && (window as any).snap) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = MIDTRANS_IS_PRODUCTION
      ? 'https://app.midtrans.com/snap/snap.js'
      : 'https://app.sandbox.midtrans.com/snap/snap.js'
    script.setAttribute('data-client-key', MIDTRANS_CLIENT_KEY)
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Gagal memuat Midtrans Snap.'))
    document.body.appendChild(script)
  })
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
  const [couponInput, setCouponInput] = useState('')
  const [couponMessage, setCouponMessage] = useState('')
  const [applying, setApplying] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const [done, setDone] = useState<{
    orderId: string
    orderNumber: string
    total: number
    snapToken?: string
  } | null>(null)

  const token = authApi.getToken()
  const user: any = authApi.getUser()

  const blocked = items.filter((item) => !isOrderable(item.product))
  const discount = voucher?.discount ?? 0
  const shippingCost =
    subtotal >= 1500000 ? 0 : shippingOptions[shippingIndex].price
  // Total yang dibayar via Midtrans: produk - voucher + ongkir resmi.
  // Backend memvalidasi ulang ongkir (hanya 0/25000/35000/50000).
  const total = subtotal - discount + shippingCost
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
    const province = String(form.get('province') ?? '').trim()
    const city = String(form.get('city') ?? '').trim()
    const postal = String(form.get('postal') ?? '').trim()

    if (!/^08\d{9,12}$/.test(phone)) {
      setError('Nomor telepon tidak valid. Gunakan format Indonesia, contoh: 081234567890.')
      return
    }

    if (!/^\d{5}$/.test(postal)) {
      setError('Kode pos harus terdiri dari 5 digit angka.')
      return
    }

    const address = `${fullName} (${phone}) — ${street}, ${city}, ${province} ${postal}`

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
        },

        // Nilai ini dipertahankan agar kompatibel dengan backend saat ini.
        paymentMethod: 'Midtrans Snap',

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

      // Tanpa client key: JANGAN diam-diam fallback — beri tahu user.
      // (Fallback diam inilah yang membuat kemarin "tidak ada Midtrans"
      // padahal kode sudah benar: env belum terbaca build.)
      if (!MIDTRANS_CLIENT_KEY) {
        throw new Error(
          'VITE_MIDTRANS_CLIENT_KEY belum terisi di deployment ini. Hubungi admin untuk mengisi env lalu redeploy.',
        )
      }

      // Minta Snap token lalu buka popup Midtrans.
      // Hasil akhir ditentukan webhook server (anti-tipu).
      let snap: any
      try {
        snap = await ordersApi.snapToken(orderId)
      } catch (err) {
        throw new Error(
          err instanceof Error
            ? `Gagal membuat sesi pembayaran: ${err.message}`
            : 'Gagal membuat sesi pembayaran.',
        )
      }
      const snapToken: string = String(
        (snap.data as any)?.snapToken ?? '',
      )
      if (!snapToken) throw new Error('Gagal membuat sesi pembayaran.')

      await loadSnapScript().catch(() => {
        throw new Error(
          'Gagal memuat Midtrans Snap. Periksa koneksi lalu coba lagi.',
        )
      })
      ;(window as any).snap.pay(snapToken, {
        onSuccess: () => {
          setDone({ orderId, orderNumber, total: totalAmount, snapToken })
          clearCart()
        },
        onPending: () => {
          setDone({ orderId, orderNumber, total: totalAmount, snapToken })
          clearCart()
        },
        onError: () =>
          setError('Pembayaran gagal. Silakan coba lagi atau pilih metode lain.'),
        onClose: () =>
          setError(
            'Popup pembayaran ditutup. Pesanan tersimpan — buka lagi dari Pesanan Saya untuk membayar.',
          ),
      })
      setDone({ orderId, orderNumber, total: totalAmount, snapToken })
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
    return (
      <div className="sf-container sf-checkout-complete">
        <span className="sf-complete-icon">
          <StoreIcon name="check" />
        </span>

        <span className="sf-eyebrow">PESANAN DITERIMA</span>

        <h1>Terima kasih sudah memilih RigCraft.</h1>

        {done.orderNumber && (
          <p>
            Nomor pesanan kamu: <strong>{done.orderNumber}</strong>
          </p>
        )}

        {done.total > 0 && (
          <p>
            Total tercatat: <strong>{formatRupiah(done.total)}</strong>
          </p>
        )}

        <p>
          Tim kami akan menghubungimu untuk detail pembayaran dan pengiriman.
          Kamu juga dapat memeriksa pesanan melalui halaman Pesanan Saya.
        </p>

        <Link className="sf-button" to="/">
          Kembali ke beranda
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
                  <input
                    name="province"
                    required
                    list="checkout-provinces"
                    autoComplete="address-level1"
                    placeholder="Contoh: DKI Jakarta"
                  />
                  <datalist id="checkout-provinces">
                    <option>DKI Jakarta</option>
                    <option>Jawa Barat</option>
                    <option>Jawa Tengah</option>
                    <option>Jawa Timur</option>
                    <option>Banten</option>
                    <option>Bali</option>
                    <option>Sumatera Utara</option>
                    <option>Sulawesi Selatan</option>
                  </datalist>
                </label>

                <label>
                  Kota / Kabupaten
                  <input
                    name="city"
                    required
                    list="checkout-cities"
                    autoComplete="address-level2"
                    placeholder="Contoh: Jakarta Pusat"
                  />
                  <datalist id="checkout-cities">
                    <option>Jakarta Pusat</option>
                    <option>Jakarta Selatan</option>
                    <option>Jakarta Barat</option>
                    <option>Bandung</option>
                    <option>Surabaya</option>
                    <option>Denpasar</option>
                    <option>Medan</option>
                    <option>Makassar</option>
                  </datalist>
                </label>

                <label>
                  Kode Pos
                  <input
                    name="postal"
                    required
                    inputMode="numeric"
                    pattern="[0-9]{5}"
                    maxLength={5}
                    autoComplete="postal-code"
                    title="Kode pos 5 digit angka"
                    placeholder="Contoh: 10110"
                  />
                </label>
              </div>
            </section>

            <section className="sf-form-panel">
              <div className="sf-form-panel-heading">
                <h2>Metode Pengiriman</h2>
                <span>02</span>
              </div>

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
                      {subtotal >= 1500000
                        ? 'GRATIS'
                        : formatRupiah(option.price)}
                    </b>
                  </label>
                ))}
              </div>
            </section>
          </div>

          <aside className="sf-order-summary sf-checkout-summary">
            <h2>Ringkasan Pesanan</h2>

            <div className="sf-checkout-items">
              {items.map((item) => (
                <div className="sf-checkout-item" key={item.product.slug}>
                  <img src={item.product.image} alt="" />

                  <span>
                    <strong>
                      {item.product.name}
                      <small>Qty {item.quantity}</small>
                    </strong>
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
