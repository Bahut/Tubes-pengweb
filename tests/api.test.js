const { pesanError, qs } = require('../js/api.js');

describe('pesanError', () => {
  test('status 0 (server mati) memberi pesan koneksi yang jelas', () => {
    // Arrange + Act
    const pesan = pesanError(0, '');
    // Assert
    expect(pesan).toMatch(/Tidak bisa terhubung ke server/);
  });

  test('mengambil message string dari body error NestJS', () => {
    const body = JSON.stringify({ statusCode: 502, message: 'Layanan AI sedang bermasalah' });
    expect(pesanError(502, body)).toBe('Layanan AI sedang bermasalah');
  });

  test('menggabungkan message berupa array (error validasi)', () => {
    const body = JSON.stringify({ message: ['email tidak valid', 'kata sandi minimal 8 karakter'] });
    expect(pesanError(400, body)).toBe('email tidak valid; kata sandi minimal 8 karakter');
  });

  test('body bukan JSON memakai pesan umum dengan kode status', () => {
    expect(pesanError(500, '<html>oops</html>')).toBe('Terjadi kesalahan pada server (kode 500).');
  });
});

describe('qs', () => {
  test('membuang nilai kosong dan meng-encode nilai', () => {
    expect(qs({ cari: 'es teh', kategori: '', x: undefined, page: 2 })).toBe('?cari=es%20teh&page=2');
  });
  test('tanpa query menghasilkan string kosong', () => {
    expect(qs()).toBe('');
  });
});
