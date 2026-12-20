/**
 * normalizeDrafPesanan: lapis pertahanan terakhir antara output model dan aplikasi.
 *
 * Output LLM diperlakukan sebagai input TIDAK TERPERCAYA. Setiap field dicek
 * ulang terhadap data milik pengguna (daftar menu dari database), bukan
 * terhadap apa yang "diklaim" model. Jika format salah, dipakai nilai fallback
 * dan fungsi tidak pernah melempar error.
 */

export const METODE_PEMBAYARAN = ['Tunai', 'QRIS'] as const;
export type MetodeBayar = (typeof METODE_PEMBAYARAN)[number];

export interface MenuRingkas {
  id: number;
  nama: string;
  stok: number;
}

export interface ItemDraf {
  menuId: number;
  namaMenu: string;
  jumlah: number;
  keterangan?: string;
}

export interface DrafPesanan {
  namaPelanggan: string;
  metodePembayaran: MetodeBayar;
  catatan: string;
  items: ItemDraf[];
  /** Peringatan untuk ditampilkan ke pengguna (menu tak dikenal, jumlah dikoreksi, dst.) */
  peringatan: string[];
  /** true bila model gagal memberi format yang bisa dipakai sama sekali */
  formatTidakValid: boolean;
}

const MAKS_ITEM = 30;
const MAKS_JUMLAH = 100;

const teksBersih = (v: unknown, maks: number): string => {
  if (typeof v !== 'string') return '';
  return (
    v
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      .replace(/<[^>]*>/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, maks)
  );
};

/** Ambil objek JSON dari balasan model (boleh dibungkus ```json ... ``` atau teks lain). */
export function ekstrakJson(mentah: unknown): unknown {
  if (typeof mentah !== 'string') return null;
  const awal = mentah.indexOf('{');
  const akhir = mentah.lastIndexOf('}');
  if (awal === -1 || akhir <= awal) return null;
  try {
    return JSON.parse(mentah.slice(awal, akhir + 1));
  } catch {
    return null;
  }
}

export function normalizeDrafPesanan(
  mentah: unknown,
  daftarMenu: MenuRingkas[],
): DrafPesanan {
  const hasil: DrafPesanan = {
    namaPelanggan: '',
    metodePembayaran: 'Tunai',
    catatan: '',
    items: [],
    peringatan: [],
    formatTidakValid: false,
  };

  const obj = typeof mentah === 'string' ? ekstrakJson(mentah) : mentah;
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    hasil.formatTidakValid = true;
    hasil.peringatan.push(
      'AI tidak memberi format yang bisa dibaca. Isi formulir secara manual.',
    );
    return hasil;
  }
  const data = obj as Record<string, unknown>;

  hasil.namaPelanggan = teksBersih(data.namaPelanggan, 100);
  hasil.catatan = teksBersih(data.catatan, 300);

  const metode = METODE_PEMBAYARAN.find((m) => m === data.metodePembayaran);
  if (metode) {
    hasil.metodePembayaran = metode;
  } else if (
    data.metodePembayaran !== undefined &&
    data.metodePembayaran !== null
  ) {
    hasil.peringatan.push('Metode pembayaran tidak dikenali, diatur ke Tunai.');
  }

  if (!Array.isArray(data.items)) {
    hasil.peringatan.push('Tidak ada item menu yang bisa dikenali.');
    return hasil;
  }

  const menuPerId = new Map(daftarMenu.map((m) => [m.id, m]));
  const gabung = new Map<number, ItemDraf>();

  for (const mentahItem of data.items.slice(0, MAKS_ITEM)) {
    if (mentahItem === null || typeof mentahItem !== 'object') continue;
    const item = mentahItem as Record<string, unknown>;

    const menu = menuPerId.get(Number(item.menuId));
    if (!menu) {
      hasil.peringatan.push(
        'Satu item dibuang karena menu tidak ada di daftar menu warung Anda.',
      );
      continue;
    }

    let jumlah = Math.trunc(Number(item.jumlah));
    if (!Number.isFinite(jumlah) || jumlah < 1) jumlah = 1;
    if (jumlah > MAKS_JUMLAH) {
      jumlah = MAKS_JUMLAH;
      hasil.peringatan.push(
        `Jumlah ${menu.nama} dibatasi maksimal ${MAKS_JUMLAH}.`,
      );
    }

    const sudah = gabung.get(menu.id);
    const total = Math.min((sudah?.jumlah ?? 0) + jumlah, MAKS_JUMLAH);
    const keterangan = teksBersih(item.keterangan, 200) || undefined;
    gabung.set(menu.id, {
      menuId: menu.id,
      namaMenu: menu.nama,
      jumlah: total,
      keterangan: keterangan ?? sudah?.keterangan,
    });
  }

  for (const item of gabung.values()) {
    const menu = menuPerId.get(item.menuId)!;
    if (menu.stok < 1) {
      hasil.peringatan.push(`${menu.nama} sedang habis, periksa kembali.`);
    } else if (item.jumlah > menu.stok) {
      hasil.peringatan.push(
        `Jumlah ${menu.nama} (${item.jumlah}) melebihi stok (${menu.stok}).`,
      );
    }
    hasil.items.push(item);
  }

  if (hasil.items.length === 0) {
    hasil.peringatan.push(
      'Tidak ada item menu yang cocok. Pilih menu secara manual.',
    );
  }
  return hasil;
}
