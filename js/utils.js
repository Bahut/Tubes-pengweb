/**
 * Fungsi-fungsi murni (tanpa DOM / jQuery / AJAX) yang dipakai halaman Warung UMKM.
 * Ditulis dengan pola UMD supaya bisa dipakai lewat <script> di browser
 * (window.WarungUtils) maupun lewat require() di Jest.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.WarungUtils = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  /**
   * Format angka menjadi rupiah, contoh 15000 -> "Rp 15.000".
   * Kontrak: angka valid diformat dengan pemisah ribuan titik; nilai bukan angka
   * (undefined, null, teks) dianggap 0 dan tidak boleh menghasilkan "NaN".
   */
  function formatRupiah(angka) {
    var nilai = Number(angka);
    if (!isFinite(nilai)) nilai = 0;
    return 'Rp ' + nilai.toLocaleString('id-ID');
  }

  /**
   * Total harga pesanan = jumlah (harga x quantity) tiap item.
   * Kontrak: quantity kosong dianggap 1; array kosong / bukan array menghasilkan 0;
   * item dengan harga atau quantity tidak valid (bukan angka, negatif, quantity 0)
   * diabaikan supaya total tidak pernah NaN atau negatif.
   */
  function hitungTotalPesanan(items) {
    if (!Array.isArray(items)) return 0;
    return items.reduce(function (total, item) {
      if (!item) return total;
      var harga = Number(item.price);
      var qty = item.quantity === undefined || item.quantity === null ? 1 : Number(item.quantity);
      if (!isFinite(harga) || !isFinite(qty) || harga < 0 || qty <= 0) return total;
      return total + harga * qty;
    }, 0);
  }

  /**
   * Skor kekuatan kata sandi 0-4 untuk indikator di form pendaftaran.
   * Kontrak: +1 untuk panjang >= 8, +1 untuk panjang >= 12, +1 untuk campuran huruf
   * besar dan kecil, +1 untuk angka, +1 untuk simbol; skor maksimal 4.
   * Kata sandi kosong atau bukan string bernilai 0.
   */
  function hitungKekuatanPassword(password) {
    if (typeof password !== 'string') return 0;
    var skor = 0;
    if (password.length >= 8) skor++;
    if (password.length >= 12) skor++;
    if (/[A-Z]/.test(password) && /[a-z]/.test(password)) skor++;
    if (/\d/.test(password)) skor++;
    if (/[^A-Za-z0-9]/.test(password)) skor++;
    return Math.min(skor, 4);
  }

  return {
    formatRupiah: formatRupiah,
    hitungTotalPesanan: hitungTotalPesanan,
    hitungKekuatanPassword: hitungKekuatanPassword
  };
});
