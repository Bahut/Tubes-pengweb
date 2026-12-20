    // ==============================================================
    // Warung UMKM Dashboard Controller (jQuery + AJAX ke backend NestJS)
    // Semua data (menu, pesanan, statistik, AI) berasal dari backend lewat js/api.js.
    // ==============================================================
    $(document).ready(function () {
        const sesi = WarungApi.wajibLogin();
        if (!sesi) return;

        // State
        let isStoreOpen = sesi.isOpen !== false;
        let activeOrders = [];
        let completedTransactions = [];
        let menuCache = [];
        let statistik = null;
        let searchDebounceTimer = null;
        let kategoriAktif = '';
        let drafAi = null; // hasil AI terakhir (hanya untuk menampilkan peringatan)

        const IKON_KATEGORI = {
            'Makanan Utama': 'fa-bowl-rice',
            'Minuman': 'fa-mug-hot',
            'Camilan': 'fa-cookie-bite',
            'Bahan Baku': 'fa-wheat-awn'
        };

        // Teks dari server/AI selalu di-escape sebelum masuk ke HTML (cegah XSS).
        function esc(teks) {
            return $('<div>').text(teks == null ? '' : String(teks)).html();
        }

        function gagal(err, pesanDasar) {
            if (err && err.status === 401) {
                showToast('Sesi berakhir, silakan login ulang.', 'warning');
                setTimeout(function () { window.location.href = 'LoginPage.html'; }, 1200);
                return;
            }
            showToast(esc((pesanDasar ? pesanDasar + ' ' : '') + (err && err.message ? err.message : '')), 'warning');
        }

        // ----------------------------------------------------------
        // 1. INISIALISASI: profil, tanggal, data awal
        // ----------------------------------------------------------
        initLiveDate();
        tampilkanProfil(sesi);
        WarungApi.get('/auth/me').done(function (u) {
            isStoreOpen = u.isOpen;
            WarungApi.simpanSesi(Object.assign({}, sesi, { name: u.nama, namaWarung: u.namaWarung, isOpen: u.isOpen }));
            tampilkanProfil({ name: u.nama, namaWarung: u.namaWarung, image: sesi.image });
            renderStatusToko();
        }).fail(function (err) { gagal(err); });

        loadMenu();
        refreshPesanan();
        setInterval(refreshPesanan, 20000);

        function tampilkanProfil(u) {
            const nama = u.namaWarung || u.name;
            if (nama) {
                $('#storeOwnerName').text(u.name || nama);
                $('#navProfileName').text(nama);
            }
            if (u.image) {
                $('#navAvatar').html('<img src="' + esc(u.image) + '" alt="Avatar" class="avatar-img-round" width="36" height="36">');
            }
        }

        function initLiveDate() {
            const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
            $('#liveDateText').text('Hari ini, ' + new Date().toLocaleDateString('id-ID', options));
        }

        $('#dashboardBrand').on('click', function () {
            window.location.href = 'LandingPage.html';
        });

        $('#btnLogout').on('click', function () {
            if (confirm('Apakah Anda yakin ingin keluar dari panel warung?')) {
                WarungApi.hapusSesi();
                window.location.href = 'LoginPage.html';
            }
        });

        // ----------------------------------------------------------
        // 2. TAB SWITCHING
        // ----------------------------------------------------------
        $('#dashboardTabs .tab-link').on('click', function (e) {
            e.preventDefault();
            const tabName = $(this).data('tab');
            $('#dashboardTabs .tab-link').removeClass('active');
            $(this).addClass('active');
            $('.tab-content').hide();
            $('#tabContent-' + tabName).fadeIn(250);
            if (tabName === 'pesanan') renderFullPesananTab();
            if (tabName === 'riwayat') loadRiwayat();
        });

        // ----------------------------------------------------------
        // 3. STATUS BUKA / TUTUP (PATCH /users/me)
        // ----------------------------------------------------------
        function renderStatusToko() {
            if (isStoreOpen) {
                $('#storeStatusBadge').removeClass('badge-closed').addClass('badge-open').html('<span class="dot"></span>BUKA');
                $('#storeStatusTitle').text('Warung Buka — Siap Menerima Pesanan');
                $('#navProfileStatus').text('• Toko Buka').css('color', '#2563eb');
                $('#statusIcon').css('background-color', '#2563eb');
                $('#toggleStatusText').text('Tutup Warung Sementara');
                $('#btnToggleStoreStatus').removeClass('btn-status-open');
            } else {
                $('#storeStatusBadge').removeClass('badge-open').addClass('badge-closed').html('<span class="dot dot-red"></span>TUTUP');
                $('#storeStatusTitle').text('Warung Tutup Sementara — Tidak Menerima Pesanan Baru');
                $('#navProfileStatus').text('• Toko Tutup').css('color', '#ef4444');
                $('#statusIcon').css('background-color', '#6b7280');
                $('#toggleStatusText').text('Buka Kembali Warung');
                $('#btnToggleStoreStatus').addClass('btn-status-open');
            }
        }
        renderStatusToko();

        $('#btnToggleStoreStatus').on('click', function () {
            const baru = !isStoreOpen;
            WarungApi.patch('/users/me', { isOpen: baru }).done(function (u) {
                isStoreOpen = u.isOpen;
                const s = WarungApi.sesi() || {};
                WarungApi.simpanSesi(Object.assign({}, s, { isOpen: u.isOpen }));
                renderStatusToko();
                showToast(isStoreOpen ? 'Status toko diubah: Buka untuk menerima pesanan.' : 'Status toko diubah: Tutup sementara.', isStoreOpen ? 'info' : 'warning');
            }).fail(function (err) { gagal(err, 'Gagal mengubah status toko.'); });
        });

        // ----------------------------------------------------------
        // 4. MENU: GET /menu (filter kategori + pencarian di server)
        // ----------------------------------------------------------
        const CATALOG_PAGE_SIZE = 6;
        let catalogItems = [];
        let catalogShown = 0;

        function loadMenu(cari) {
            $('#catalogLoading').show();
            $('#productsGrid').empty();
            $('#catalogEmpty').hide();
            return WarungApi.get('/menu', { kategori: kategoriAktif, cari: cari }).done(function (data) {
                $('#catalogLoading').hide();
                const items = (data || []).map(function (m) {
                    return { id: m.id, title: m.nama, description: m.deskripsi || 'Belum ada deskripsi.', price: m.harga, stock: m.stok, category: m.kategori };
                });
                if (!cari && !kategoriAktif) menuCache = items;
                renderCatalog(items);
            }).fail(function (err) {
                $('#catalogLoading').hide();
                $('#productsGrid').html('<div class="error-box">' + esc(err.message) + '</div>');
                if (err.status === 401) gagal(err);
            });
        }

        function renderCatalog(items) {
            $('#productsGrid').empty();
            catalogItems = items || [];
            catalogShown = 0;
            if (catalogItems.length === 0) {
                $('#catalogLoadMore').hide();
                $('#catalogEmpty').fadeIn(200);
                return;
            }
            $('#catalogEmpty').hide();
            renderCatalogPage();
        }

        function renderCatalogPage() {
            const $grid = $('#productsGrid');
            const batch = catalogItems.slice(catalogShown, catalogShown + CATALOG_PAGE_SIZE);
            catalogShown += batch.length;

            batch.forEach(function (item) {
                const isOutOfStock = (item.stock || 0) <= 0;
                const ikon = IKON_KATEGORI[item.category] || 'fa-utensils';
                $grid.append(`
                    <div class="product-card" data-id="${item.id}">
                        <div class="product-thumb-wrapper">
                            <div class="product-thumb product-thumb-icon"><i class="fa-solid ${ikon}"></i></div>
                            <span class="product-badge">${esc(item.category)}</span>
                        </div>
                        <div class="product-info">
                            <h4 class="product-title" title="${esc(item.title)}">${esc(item.title)}</h4>
                            <p class="product-desc">${esc(item.description)}</p>
                            <div class="product-footer-row">
                                <div class="product-price">${formatRupiah(item.price)}</div>
                                <span class="stock-status-pill ${isOutOfStock ? 'stock-empty' : ''}" id="stock-badge-${item.id}">
                                    ${isOutOfStock ? 'Stok Habis' : 'Stok: ' + item.stock}
                                </span>
                            </div>
                            <div class="stock-control-group">
                                <button class="btn-stock-adjust btn-stock-minus" data-id="${item.id}" title="Kurangi Stok 1" ${isOutOfStock ? 'disabled' : ''}>
                                    <i class="fa-solid fa-minus"></i>
                                </button>
                                <div class="stock-info-box">
                                    <span class="stock-info-label">Stok Tersedia</span>
                                    <span class="stock-num-display" id="stock-val-${item.id}">${item.stock || 0}</span>
                                </div>
                                <button class="btn-stock-adjust btn-stock-plus" data-id="${item.id}" title="Tambah Stok 1">
                                    <i class="fa-solid fa-plus"></i>
                                </button>
                            </div>
                        </div>
                    </div>
                `);
            });

            const sisa = catalogItems.length - catalogShown;
            $('#catalogLoadMoreInfo').text('Menampilkan ' + catalogShown + ' dari ' + catalogItems.length + ' menu');
            $('#catalogLoadMore').toggle(sisa > 0);
        }

        $('#btnLoadMore').on('click', renderCatalogPage);

        $('#categoryFilterPills .pill').on('click', function () {
            $('#categoryFilterPills .pill').removeClass('active');
            $(this).addClass('active');
            kategoriAktif = $(this).data('category') || '';
            $('#menuSearchInput').val('');
            $('#btnClearSearch').hide();
            loadMenu();
        });

        // ----------------------------------------------------------
        // 5. LIVE SEARCH dengan debounce 400 ms (GET /menu?cari=)
        // ----------------------------------------------------------
        $('#menuSearchInput').on('input', function () {
            const query = $(this).val().trim();
            $('#btnClearSearch').toggle(query.length > 0);
            clearTimeout(searchDebounceTimer);
            searchDebounceTimer = setTimeout(function () { loadMenu(query); }, 400);
        });

        $('#btnClearSearch').on('click', function () {
            $('#menuSearchInput').val('').trigger('input');
            $(this).hide();
        });

        // ----------------------------------------------------------
        // 6. STOK: PATCH /menu/:id/stok  {jumlah: +1 | -1}
        // ----------------------------------------------------------
        $(document).on('click', '.btn-stock-plus', function () { adjustProductStock($(this).data('id'), 1); });
        $(document).on('click', '.btn-stock-minus', function () { adjustProductStock($(this).data('id'), -1); });

        function adjustProductStock(itemId, delta) {
            const item = catalogItems.find(m => String(m.id) === String(itemId));
            if (!item) return;
            if (delta < 0 && item.stock <= 0) {
                showToast('Stok "' + esc(item.title) + '" sudah 0 (habis).', 'warning');
                return;
            }

            WarungApi.patch('/menu/' + itemId + '/stok', { jumlah: delta }).done(function (m) {
                item.stock = m.stok;
                const cache = menuCache.find(x => x.id === item.id);
                if (cache) cache.stock = m.stok;

                const $val = $('#stock-val-' + itemId);
                const $badge = $('#stock-badge-' + itemId);
                const $minus = $('.btn-stock-minus[data-id="' + itemId + '"]');
                $val.text(m.stok).css('transform', 'scale(1.25)');
                setTimeout(() => $val.css('transform', 'scale(1)'), 180);
                if (m.stok <= 0) {
                    $badge.addClass('stock-empty').text('Stok Habis');
                    $minus.prop('disabled', true);
                } else {
                    $badge.removeClass('stock-empty').text('Stok: ' + m.stok);
                    $minus.prop('disabled', false);
                }
                showToast('Stok "' + esc(item.title) + '" ' + (delta > 0 ? 'ditambah (+1)' : 'dikurangi (-1)') + ' &rarr; Sisa: ' + m.stok, delta > 0 ? 'success' : 'info');
            }).fail(function (err) { gagal(err, 'Stok tidak berubah.'); });
        }

        // ----------------------------------------------------------
        // 7. PESANAN DARI BACKEND (GET /pesanan?aktif=true + /pesanan/statistik)
        // ----------------------------------------------------------
        function petakanPesanan(p) {
            return {
                id: p.id,
                kode: p.kode,
                customer: p.namaPelanggan,
                metode: p.metodePembayaran,
                catatan: p.catatan,
                items: p.items.map(i => ({ title: i.namaMenu, price: i.harga, quantity: i.jumlah, keterangan: i.keterangan })),
                total: p.total,
                time: new Date(p.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
                completedAt: p.waktuSelesai ? new Date(p.waktuSelesai).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '',
                status: p.status // Baru | Diproses | Siap | Selesai
            };
        }

        function refreshPesanan() {
            WarungApi.get('/pesanan', { aktif: 'true', limit: 100, urut: 'terlama' }).done(function (res) {
                activeOrders = (res.data || []).map(petakanPesanan);
                renderKitchenOrders();
            }).fail(function (err) { if (err.status === 401) gagal(err); });
            WarungApi.get('/pesanan/statistik').done(function (s) {
                statistik = s;
                updateStatsUI();
            }).fail(function (err) { if (err.status === 401) gagal(err); });
        }

        function updateStatsUI() {
            if (!statistik) return;
            $('#revenueValue').text(formatRupiah(statistik.pendapatan));
            $('#revenueSub').text(statistik.jumlahSelesai > 0 ? statistik.jumlahSelesai + ' transaksi berhasil' : 'Belum ada transaksi hari ini');
            $('#orderCountValue').text(statistik.jumlahPesanan + ' Pesanan');
            $('#orderCountSub').text(statistik.antreanAktif > 0 ? statistik.antreanAktif + ' pesanan aktif dalam proses' : 'Semua pesanan selesai');
        }

        const LABEL_STATUS = {
            Baru: '<span class="order-badge cooking"><i class="fa-solid fa-inbox"></i> Pesanan Baru</span>',
            Diproses: '<span class="order-badge cooking"><i class="fa-solid fa-fire-burner"></i> Sedang Dimasak</span>',
            Siap: '<span class="order-badge ready"><i class="fa-solid fa-check"></i> Siap Saji</span>'
        };
        const TOMBOL_STATUS = {
            Baru: ['btn-ready', 'Diproses', 'fa-fire-burner', 'Mulai Masak'],
            Diproses: ['btn-ready', 'Siap', 'fa-bell', 'Tandai Siap Saji'],
            Siap: ['btn-complete', 'Selesai', 'fa-circle-check', 'Selesaikan &amp; Bayar']
        };

        function renderKitchenOrders() {
            const $list = $('#activeOrdersList');
            const count = activeOrders.length;
            $('#activeOrdersCount').text(count + ' pesanan aktif');
            $('#kitchenQueueText').text(count + ' antrean dapur siap diproses');
            $('#orderCountBadge').text(count).toggle(count > 0);

            if (count === 0) {
                $list.slideUp(200);
                $('#emptyKitchenCard').slideDown(200);
                renderFullPesananTab();
                return;
            }

            $('#emptyKitchenCard').slideUp(200);
            $list.empty().slideDown(200);

            activeOrders.forEach(function (order) {
                const itemsHtml = order.items.map(it => `
                    <div class="order-item-detail">
                        <span>${it.quantity}x ${esc(it.title)}${it.keterangan ? ' <small>(' + esc(it.keterangan) + ')</small>' : ''}</span>
                        <span class="item-subtotal">${formatRupiah(it.quantity * it.price)}</span>
                    </div>`).join('');
                const t = TOMBOL_STATUS[order.status];
                const actionBtn = `<button class="btn-order-action ${t[0]}" data-id="${order.id}" data-next="${t[1]}">
                        <i class="fa-solid ${t[2]}"></i> ${t[3]}</button>`;

                $list.append(`
                    <div class="kitchen-order-card" id="card-${order.id}">
                        <div class="order-card-header">
                            <div>
                                <span class="order-id">${esc(order.kode)}</span>
                                <span class="order-time"><i class="fa-regular fa-clock"></i> ${order.time}</span>
                            </div>
                            ${LABEL_STATUS[order.status] || ''}
                        </div>
                        <div class="order-customer"><i class="fa-solid fa-user"></i> <strong>${esc(order.customer)}</strong> <small>(${esc(order.metode)})</small></div>
                        <div class="order-items-wrapper">${itemsHtml}</div>
                        ${order.catatan ? '<div class="order-item-detail"><small>Catatan: ' + esc(order.catatan) + '</small></div>' : ''}
                        <div class="order-card-footer">
                            <div class="order-total-amount">
                                <span class="total-label">Total:</span>
                                <span class="total-price">${formatRupiah(order.total)}</span>
                            </div>
                            <div class="order-btn-group">
                                ${actionBtn}
                                <button class="btn-order-cancel" data-id="${order.id}" title="Batalkan Pesanan (hanya status Baru)">
                                    <i class="fa-solid fa-xmark"></i>
                                </button>
                            </div>
                        </div>
                    </div>`);
            });
            renderFullPesananTab();
        }

        function renderFullPesananTab() {
            const $container = $('#pesananFullList');
            if (activeOrders.length === 0) {
                $('#pesananFullEmpty').show();
                $container.hide();
                return;
            }
            $('#pesananFullEmpty').hide();
            $container.html($('#activeOrdersList').html()).show();
        }

        // ----------------------------------------------------------
        // 8. UBAH STATUS & BATALKAN (PATCH /pesanan/:id/status, DELETE /pesanan/:id)
        // ----------------------------------------------------------
        $(document).on('click', '.btn-order-action', function () {
            const $btn = $(this);
            const id = $btn.data('id');
            const next = $btn.data('next');
            $btn.prop('disabled', true);
            WarungApi.patch('/pesanan/' + id + '/status', { status: next }).done(function (p) {
                showToast('Pesanan ' + esc(p.kode) + ' &rarr; ' + next + (next === 'Selesai' ? '. Pendapatan +' + formatRupiah(p.total) : ''), next === 'Selesai' ? 'success' : 'info');
                refreshPesanan();
            }).fail(function (err) {
                $btn.prop('disabled', false);
                gagal(err, 'Status tidak berubah.');
            });
        });

        $(document).on('click', '.btn-order-cancel', function () {
            const id = $(this).data('id');
            const order = activeOrders.find(o => o.id === id);
            if (!order) return;
            if (order.status !== 'Baru') {
                showToast('Hanya pesanan berstatus "Baru" yang bisa dibatalkan.', 'warning');
                return;
            }
            if (confirm('Apakah Anda yakin ingin membatalkan pesanan ' + order.kode + '? Stok akan dikembalikan.')) {
                WarungApi.del('/pesanan/' + id).done(function () {
                    showToast('Pesanan ' + esc(order.kode) + ' dibatalkan.', 'warning');
                    refreshPesanan();
                    loadMenu();
                }).fail(function (err) { gagal(err, 'Pesanan tidak dibatalkan.'); });
            }
        });

        // ----------------------------------------------------------
        // 9. RIWAYAT TRANSAKSI (GET /pesanan?status=Selesai)
        // ----------------------------------------------------------
        function loadRiwayat() {
            WarungApi.get('/pesanan', { status: 'Selesai', limit: 100, urut: 'terbaru' }).done(function (res) {
                completedTransactions = (res.data || []).map(petakanPesanan);
                renderTransactionHistory();
            }).fail(function (err) { gagal(err, 'Riwayat gagal dimuat.'); });
        }

        function renderTransactionHistory() {
            const $tbody = $('#transactionsTableBody');
            if (completedTransactions.length === 0) {
                $tbody.html('<tr id="emptyTransactionRow"><td colspan="6" style="text-align: center; color: #9ca3af; padding: 32px;">Belum ada transaksi yang diselesaikan.</td></tr>');
                return;
            }
            $tbody.html(completedTransactions.map(function (t) {
                const ringkas = t.items.map(it => it.quantity + 'x ' + it.title).join(', ');
                return `<tr>
                    <td><strong>${esc(t.kode)}</strong></td>
                    <td>${esc(t.customer)}</td>
                    <td class="table-items-cell" title="${esc(ringkas)}">${esc(ringkas)}</td>
                    <td>${t.completedAt}</td>
                    <td><strong style="color: #16a34a;">${formatRupiah(t.total)}</strong></td>
                    <td><span class="badge-status-paid">Lunas</span></td>
                </tr>`;
            }).join(''));
        }

        $('#btnClearHistory').on('click', function () {
            loadRiwayat();
            showToast('Riwayat dimuat ulang dari server.', 'info');
        });

        // ----------------------------------------------------------
        // 10. TAMBAH MENU (POST /menu)
        // ----------------------------------------------------------
        $('#btnOpenAddModal, #btnQuickAddProduct').on('click', function () {
            $('#addMenuForm')[0].reset();
            $('#addMenuStatusMsg').hide();
            $('#addMenuModal').fadeIn(250);
        });
        $('#btnCloseMenuModal, #btnCancelAddMenu').on('click', function () { $('#addMenuModal').fadeOut(200); });
        $('#addMenuModal').on('click', function (e) { if ($(e.target).hasClass('modal-overlay')) $(this).fadeOut(200); });

        $('#addMenuForm').on('submit', function (e) {
            e.preventDefault();
            const nama = $('#newMenuTitle').val().trim();
            const harga = parseInt($('#newMenuPrice').val(), 10);
            const stok = parseInt($('#newMenuStock').val(), 10);
            if (!nama || isNaN(harga) || isNaN(stok)) return;

            $('.btn-add-text').hide();
            $('.btn-add-spinner').show();
            $('#btnSubmitAddMenu').prop('disabled', true);

            WarungApi.post('/menu', {
                nama: nama,
                harga: harga,
                stok: stok,
                stokAwal: stok,
                kategori: $('#newMenuCategory').val(),
                deskripsi: $('#newMenuDesc').val().trim() || undefined
            }).done(function () {
                showToast('Menu "' + esc(nama) + '" berhasil ditambahkan.', 'success');
                $('#addMenuModal').fadeOut(200);
                loadMenu();
            }).fail(function (err) {
                $('#addMenuStatusMsg').text(err.message).removeClass('msg-success').addClass('msg-error').slideDown(200);
            }).always(function () {
                $('.btn-add-text').show();
                $('.btn-add-spinner').hide();
                $('#btnSubmitAddMenu').prop('disabled', false);
            });
        });

        // ----------------------------------------------------------
        // 11. BUAT PESANAN + DRAF AI (human-in-the-loop)
        // POST /ai/draf-pesanan hanya MENGISI formulir. Pesanan baru tersimpan
        // setelah kasir menekan "Simpan Pesanan" (POST /pesanan).
        // ----------------------------------------------------------
        function opsiMenuHtml(terpilih) {
            return menuCache.map(m =>
                `<option value="${m.id}" ${m.id === terpilih ? 'selected' : ''} ${m.stock <= 0 ? 'disabled' : ''}>${esc(m.title)} (${formatRupiah(m.price)}, stok ${m.stock})</option>`
            ).join('');
        }

        function tambahBarisItem(menuId, jumlah, keterangan) {
            const pertama = menuId || (menuCache.find(m => m.stock > 0) || {}).id;
            const $row = $(`
                <div class="order-item-row">
                    <select class="oi-menu">${opsiMenuHtml(pertama)}</select>
                    <input type="number" class="oi-qty" min="1" max="100" value="${jumlah || 1}" aria-label="Jumlah">
                    <input type="text" class="oi-ket" maxlength="200" placeholder="Keterangan" value="${esc(keterangan || '')}">
                    <button type="button" class="btn-order-cancel oi-remove" title="Hapus item"><i class="fa-solid fa-xmark"></i></button>
                </div>`);
            $('#orderItemsRows').append($row);
            hitungTotalForm();
        }

        function itemsDariForm() {
            const items = [];
            $('#orderItemsRows .order-item-row').each(function () {
                const menuId = parseInt($(this).find('.oi-menu').val(), 10);
                const jumlah = parseInt($(this).find('.oi-qty').val(), 10);
                const ket = $(this).find('.oi-ket').val().trim();
                if (menuId && jumlah > 0) items.push({ menuId: menuId, jumlah: jumlah, keterangan: ket || undefined });
            });
            return items;
        }

        function hitungTotalForm() {
            const baris = itemsDariForm().map(function (i) {
                const m = menuCache.find(x => x.id === i.menuId);
                return { price: m ? m.price : 0, quantity: i.jumlah };
            });
            // Logika total ada di js/utils.js (hitungTotalPesanan) supaya bisa diuji dengan Jest.
            $('#orderFormTotal').text(formatRupiah(WarungUtils.hitungTotalPesanan(baris)));
        }

        function resetFormPesanan() {
            $('#orderForm')[0].reset();
            $('#orderItemsRows').empty();
            $('#aiDraftBanner').hide().empty();
            $('#aiError').hide();
            $('#orderFormMsg').hide();
            drafAi = null;
            tambahBarisItem();
        }

        $('#btnSimulateOrder').on('click', function () {
            if (!isStoreOpen) {
                showToast('Toko sedang TUTUP. Silakan buka warung terlebih dahulu.', 'warning');
                return;
            }
            const buka = function () { resetFormPesanan(); $('#orderModal').fadeIn(250); };
            if (menuCache.length) buka(); else loadMenu().done(buka);
        });
        $('#btnCloseOrderModal, #btnCancelOrder').on('click', function () { $('#orderModal').fadeOut(200); });
        $('#orderModal').on('click', function (e) { if ($(e.target).hasClass('modal-overlay')) $(this).fadeOut(200); });

        $('#btnAddOrderItem').on('click', function () { tambahBarisItem(); });
        $(document).on('click', '.oi-remove', function () { $(this).closest('.order-item-row').remove(); hitungTotalForm(); });
        $(document).on('input change', '.oi-menu, .oi-qty', hitungTotalForm);

        $('#btnBuatDraf').on('click', function () {
            const teks = $('#aiText').val().trim();
            if (!teks) {
                $('#aiError').text('Tulis pesanan pelanggan dulu.').show();
                return;
            }
            const $btn = $(this);
            $('#aiError').hide();
            $btn.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin"></i> Memproses...');

            WarungApi.post('/ai/draf-pesanan', { teks: teks }).done(function (draf) {
                drafAi = draf;
                let banner;
                if (draf.formatTidakValid) {
                    banner = '<strong>AI tidak memberi hasil yang bisa dipakai.</strong> Isi formulir secara manual.';
                } else {
                    // Hanya mengisi formulir. Belum ada yang disimpan.
                    $('#orderCustomer').val(draf.namaPelanggan);
                    $('#orderMethod').val(draf.metodePembayaran);
                    $('#orderNote').val(draf.catatan);
                    $('#orderItemsRows').empty();
                    draf.items.forEach(function (i) { tambahBarisItem(i.menuId, i.jumlah, i.keterangan); });
                    if (!draf.items.length) tambahBarisItem();
                    banner = '<strong>Draf dari AI.</strong> Belum disimpan: periksa isinya, lalu tekan <em>Simpan Pesanan</em>.';
                }
                if (draf.peringatan && draf.peringatan.length) {
                    banner += '<ul>' + draf.peringatan.map(p => '<li>' + esc(p) + '</li>').join('') + '</ul>';
                }
                $('#aiDraftBanner').html(banner).show();
                hitungTotalForm();
            }).fail(function (err) {
                if (err.status === 401) { gagal(err); return; }
                $('#aiError').text(err.message).show();
            }).always(function () {
                $btn.prop('disabled', false).html('<i class="fa-solid fa-wand-magic-sparkles"></i> Buat Draf dengan AI');
            });
        });

        // Satu-satunya tempat pesanan disimpan: aksi sadar dari kasir.
        $('#orderForm').on('submit', function (e) {
            e.preventDefault();
            const items = itemsDariForm();
            if (!items.length) {
                $('#orderFormMsg').text('Pilih minimal satu menu.').show();
                return;
            }
            $('#orderFormMsg').hide();
            const $btn = $('#btnSaveOrder').prop('disabled', true).text('Menyimpan...');
            WarungApi.post('/pesanan', {
                namaPelanggan: $('#orderCustomer').val().trim(),
                metodePembayaran: $('#orderMethod').val(),
                catatan: $('#orderNote').val().trim() || undefined,
                items: items
            }).done(function (p) {
                showToast('Pesanan ' + esc(p.kode) + ' tersimpan.', 'success');
                $('#orderModal').fadeOut(200);
                refreshPesanan();
                loadMenu();
            }).fail(function (err) {
                $('#orderFormMsg').text(err.message).show();
            }).always(function () {
                $btn.prop('disabled', false).text('Simpan Pesanan');
            });
        });

        // ----------------------------------------------------------
        // HELPER: Toast & format rupiah
        // ----------------------------------------------------------
        function showToast(message, type) {
            const icon = type === 'success' ? 'fa-circle-check' : type === 'warning' ? 'fa-triangle-exclamation' : 'fa-circle-info';
            const $toast = $(`<div class="toast-item toast-${type || 'info'}"><i class="fa-solid ${icon}"></i><span>${message}</span></div>`).appendTo('#toastNotification');
            setTimeout(() => $toast.addClass('toast-show'), 10);
            setTimeout(() => { $toast.removeClass('toast-show'); setTimeout(() => $toast.remove(), 300); }, 4000);
        }

        function formatRupiah(number) {
            return WarungUtils.formatRupiah(number);
        }
    });
