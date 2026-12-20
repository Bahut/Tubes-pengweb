/**
 * Klien API Warung UMKM (jQuery + AJAX) untuk backend NestJS.
 * - Alamat backend: window.WARUNG_API_URL, atau localStorage "warung_api_url", atau http://localhost:3000
 * - Token JWT disimpan di sessionStorage (kunci "warung_user"), dikirim lewat header Authorization.
 * - Dimuat sebagai UMD supaya fungsi murninya bisa diuji dengan Jest.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(root);
  } else {
    root.WarungApi = factory(root);
  }
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  var KEY = 'warung_user';

  function baseUrl() {
    var dariStorage = null;
    try { dariStorage = root.localStorage && root.localStorage.getItem('warung_api_url'); } catch (e) { /* abaikan */ }
    return String(root.WARUNG_API_URL || dariStorage || 'http://localhost:3000').replace(/\/+$/, '');
  }

  /** Ubah respons error backend menjadi satu pesan yang bisa ditampilkan ke pengguna. */
  function pesanError(status, teksBody) {
    if (!status) {
      return 'Tidak bisa terhubung ke server. Pastikan backend berjalan di ' + baseUrl() + '.';
    }
    var body = null;
    try { body = JSON.parse(teksBody); } catch (e) { /* bukan JSON */ }
    var pesan = body && body.message;
    if (Array.isArray(pesan)) pesan = pesan.join('; ');
    if (typeof pesan === 'string' && pesan) return pesan;
    return 'Terjadi kesalahan pada server (kode ' + status + ').';
  }

  function qs(query) {
    var bagian = [];
    Object.keys(query || {}).forEach(function (k) {
      var v = query[k];
      if (v !== undefined && v !== null && v !== '') {
        bagian.push(encodeURIComponent(k) + '=' + encodeURIComponent(v));
      }
    });
    return bagian.length ? '?' + bagian.join('&') : '';
  }

  function sesi() {
    try { return JSON.parse(root.sessionStorage.getItem(KEY)); } catch (e) { return null; }
  }
  function simpanSesi(data) { root.sessionStorage.setItem(KEY, JSON.stringify(data)); }
  function hapusSesi() { root.sessionStorage.removeItem(KEY); }

  function request(method, path, body, query) {
    var $ = root.$;
    var d = $.Deferred();
    var s = sesi();
    $.ajax({
      url: baseUrl() + path + qs(query),
      method: method,
      contentType: 'application/json',
      dataType: 'text',
      timeout: 40000,
      headers: s && s.token ? { Authorization: 'Bearer ' + s.token } : {},
      data: body !== undefined ? JSON.stringify(body) : undefined
    }).done(function (teks) {
      var hasil = null;
      try { hasil = teks ? JSON.parse(teks) : null; } catch (e) { hasil = null; }
      d.resolve(hasil);
    }).fail(function (xhr) {
      var status = xhr.status || 0;
      if (status === 401 && s && s.token) hapusSesi();
      d.reject({ status: status, message: pesanError(status, xhr.responseText) });
    });
    return d.promise();
  }

  /** Halaman yang butuh login: kembali ke LoginPage bila token tidak ada. */
  function wajibLogin() {
    var s = sesi();
    if (!s || !s.token) {
      root.location.href = 'LoginPage.html';
      return null;
    }
    return s;
  }

  return {
    baseUrl: baseUrl,
    pesanError: pesanError,
    qs: qs,
    sesi: sesi,
    simpanSesi: simpanSesi,
    hapusSesi: hapusSesi,
    wajibLogin: wajibLogin,
    get: function (p, q) { return request('GET', p, undefined, q); },
    post: function (p, b) { return request('POST', p, b); },
    patch: function (p, b) { return request('PATCH', p, b); },
    del: function (p) { return request('DELETE', p); }
  };
});
