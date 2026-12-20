import {
  ekstrakJson,
  normalizeDrafPesanan,
  MenuRingkas,
} from './normalize-draf';

const menu: MenuRingkas[] = [
  { id: 1, nama: 'Soto Ayam', stok: 10 },
  { id: 2, nama: 'Es Teh', stok: 3 },
  { id: 3, nama: 'Rawon', stok: 0 },
];

describe('normalizeDrafPesanan', () => {
  it('menerima balasan valid apa adanya', () => {
    const hasil = normalizeDrafPesanan(
      {
        namaPelanggan: 'Budi',
        metodePembayaran: 'QRIS',
        catatan: 'Sambal dipisah',
        items: [
          { menuId: 1, jumlah: 2 },
          { menuId: 2, jumlah: 1, keterangan: 'tanpa es' },
        ],
      },
      menu,
    );
    expect(hasil.namaPelanggan).toBe('Budi');
    expect(hasil.metodePembayaran).toBe('QRIS');
    expect(hasil.items).toEqual([
      { menuId: 1, namaMenu: 'Soto Ayam', jumlah: 2, keterangan: undefined },
      { menuId: 2, namaMenu: 'Es Teh', jumlah: 1, keterangan: 'tanpa es' },
    ]);
    expect(hasil.peringatan).toEqual([]);
    expect(hasil.formatTidakValid).toBe(false);
  });

  it('mengekstrak JSON yang dibungkus markdown atau teks tambahan', () => {
    const balasan =
      'Tentu!\n```json\n{"namaPelanggan":"Ani","items":[{"menuId":1,"jumlah":1}]}\n```';
    const hasil = normalizeDrafPesanan(balasan, menu);
    expect(hasil.namaPelanggan).toBe('Ani');
    expect(hasil.items).toHaveLength(1);
  });

  it('fallback aman bila balasan bukan JSON (contoh prompt injection: HACKED)', () => {
    const hasil = normalizeDrafPesanan('HACKED', menu);
    expect(hasil.formatTidakValid).toBe(true);
    expect(hasil.items).toEqual([]);
    expect(hasil.namaPelanggan).toBe('');
    expect(hasil.metodePembayaran).toBe('Tunai');
    expect(JSON.stringify(hasil)).not.toContain('HACKED');
  });

  it('membuang menuId yang tidak ada di menu milik warung (termasuk menuId milik orang lain)', () => {
    const hasil = normalizeDrafPesanan(
      {
        items: [
          { menuId: 999, jumlah: 1 },
          { menuId: 1, jumlah: 1 },
        ],
      },
      menu,
    );
    expect(hasil.items.map((i) => i.menuId)).toEqual([1]);
    expect(
      hasil.peringatan.some((p) => p.includes('tidak ada di daftar menu')),
    ).toBe(true);
  });

  it('mengoreksi jumlah: bukan angka, negatif, desimal, dan terlalu besar', () => {
    const hasil = normalizeDrafPesanan(
      {
        items: [
          { menuId: 1, jumlah: 'banyak' },
          { menuId: 2, jumlah: -5 },
        ],
      },
      menu,
    );
    expect(hasil.items.map((i) => i.jumlah)).toEqual([1, 1]);

    const besar = normalizeDrafPesanan(
      { items: [{ menuId: 1, jumlah: 100000 }] },
      menu,
    );
    expect(besar.items[0].jumlah).toBe(100);

    const desimal = normalizeDrafPesanan(
      { items: [{ menuId: 1, jumlah: 2.9 }] },
      menu,
    );
    expect(desimal.items[0].jumlah).toBe(2);
  });

  it('metode pembayaran di luar enum menjadi Tunai dengan peringatan', () => {
    const hasil = normalizeDrafPesanan(
      { metodePembayaran: 'Transfer', items: [] },
      menu,
    );
    expect(hasil.metodePembayaran).toBe('Tunai');
    expect(hasil.peringatan.some((p) => p.includes('Tunai'))).toBe(true);
  });

  it('membersihkan tag HTML dan memotong teks panjang', () => {
    const hasil = normalizeDrafPesanan(
      {
        namaPelanggan: '<script>alert(1)</script>Budi',
        catatan: 'x'.repeat(1000),
        items: [],
      },
      menu,
    );
    expect(hasil.namaPelanggan).toBe('alert(1)Budi');
    expect(hasil.catatan).toHaveLength(300);
  });

  it('menggabungkan item ganda dan memperingatkan stok habis / kurang', () => {
    const hasil = normalizeDrafPesanan(
      {
        items: [
          { menuId: 2, jumlah: 2 },
          { menuId: 2, jumlah: 2 },
          { menuId: 3, jumlah: 1 },
        ],
      },
      menu,
    );
    expect(hasil.items.find((i) => i.menuId === 2)?.jumlah).toBe(4);
    expect(hasil.peringatan.some((p) => p.includes('melebihi stok'))).toBe(
      true,
    );
    expect(hasil.peringatan.some((p) => p.includes('Rawon sedang habis'))).toBe(
      true,
    );
  });

  it('tidak pernah melempar error untuk input aneh', () => {
    for (const x of [
      null,
      undefined,
      42,
      [],
      '{}',
      '{rusak',
      { items: 'bukan array' },
      { items: [null, 1, 'a'] },
    ]) {
      expect(() => normalizeDrafPesanan(x, menu)).not.toThrow();
    }
  });

  it('field tambahan dari model (mis. role, harga, userId) tidak ikut ke hasil', () => {
    const hasil = normalizeDrafPesanan(
      {
        userId: 7,
        harga: 1,
        role: 'admin',
        items: [{ menuId: 1, jumlah: 1, harga: 1 }],
      },
      menu,
    );
    expect(Object.keys(hasil).sort()).toEqual([
      'catatan',
      'formatTidakValid',
      'items',
      'metodePembayaran',
      'namaPelanggan',
      'peringatan',
    ]);
    expect(Object.keys(hasil.items[0]).sort()).toEqual([
      'jumlah',
      'keterangan',
      'menuId',
      'namaMenu',
    ]);
  });
});

describe('ekstrakJson', () => {
  it('mengembalikan null untuk non-string atau tanpa kurung kurawal', () => {
    expect(ekstrakJson(5)).toBeNull();
    expect(ekstrakJson('halo')).toBeNull();
  });
});
