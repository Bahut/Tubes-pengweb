const { formatRupiah, hitungTotalPesanan, hitungKekuatanPassword } = require('../js/utils');

describe('formatRupiah', () => {
  test('memformat angka dengan pemisah ribuan titik (happy path)', () => {
    // Arrange
    const angka = 15000;
    // Act
    const hasil = formatRupiah(angka);
    // Assert
    expect(hasil).toBe('Rp 15.000');
  });

  test('angka 0 menjadi "Rp 0" (edge case)', () => {
    expect(formatRupiah(0)).toBe('Rp 0');
  });

  test('angka jutaan diformat dengan benar', () => {
    expect(formatRupiah(1250000)).toBe('Rp 1.250.000');
  });

  test('nilai tidak valid dianggap 0 dan tidak menghasilkan NaN', () => {
    expect(formatRupiah(undefined)).toBe('Rp 0');
    expect(formatRupiah(null)).toBe('Rp 0');
    expect(formatRupiah('abc')).toBe('Rp 0');
  });

  test('menerima angka berbentuk string', () => {
    expect(formatRupiah('20000')).toBe('Rp 20.000');
  });
});

describe('hitungTotalPesanan', () => {
  test('menjumlahkan price x quantity semua item (happy path)', () => {
    // Arrange
    const items = [
      { price: 25000, quantity: 2 },
      { price: 5000, quantity: 3 },
    ];
    // Act
    const total = hitungTotalPesanan(items);
    // Assert
    expect(total).toBe(65000);
  });

  test('quantity kosong dianggap 1', () => {
    expect(hitungTotalPesanan([{ price: 20000 }])).toBe(20000);
  });

  test('array kosong atau bukan array menghasilkan 0 (edge case)', () => {
    expect(hitungTotalPesanan([])).toBe(0);
    expect(hitungTotalPesanan(undefined)).toBe(0);
    expect(hitungTotalPesanan('abc')).toBe(0);
  });

  test('mengabaikan item dengan harga/quantity tidak valid tanpa menghasilkan NaN', () => {
    const items = [
      { price: 10000, quantity: 1 },
      { price: 'abc', quantity: 2 },
      { price: 8000, quantity: -1 },
      { price: -500, quantity: 2 },
      { price: 7000, quantity: 0 },
      null,
    ];
    expect(hitungTotalPesanan(items)).toBe(10000);
  });
});

describe('hitungKekuatanPassword', () => {
  test('kata sandi kuat mendapat skor maksimal 4 (happy path)', () => {
    // Arrange
    const password = 'Warung#Sehat2026';
    // Act
    const skor = hitungKekuatanPassword(password);
    // Assert
    expect(skor).toBe(4);
  });

  test('kata sandi kosong atau bukan string bernilai 0 (edge case)', () => {
    expect(hitungKekuatanPassword('')).toBe(0);
    expect(hitungKekuatanPassword(undefined)).toBe(0);
    expect(hitungKekuatanPassword(12345678)).toBe(0);
  });

  test('batas panjang 8 karakter menambah skor', () => {
    expect(hitungKekuatanPassword('abcdefg')).toBe(0);
    expect(hitungKekuatanPassword('abcdefgh')).toBe(1);
  });

  test('huruf besar+kecil, angka, dan simbol masing-masing menambah skor', () => {
    expect(hitungKekuatanPassword('abc')).toBe(0);
    expect(hitungKekuatanPassword('abc1')).toBe(1);
    expect(hitungKekuatanPassword('aBc1')).toBe(2);
    expect(hitungKekuatanPassword('aBc1!')).toBe(3);
  });

  test('skor tidak pernah melebihi 4', () => {
    expect(hitungKekuatanPassword('SangatPanjang&Rumit123!!')).toBeLessThanOrEqual(4);
  });
});
