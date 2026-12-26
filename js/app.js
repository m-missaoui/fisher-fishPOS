const App = {
  state: {
    settings: { shopName: 'Fisher Fish', shopPhone: '', paperWidth: '80' },
    products: [],
    arrivals: [],
    baladiyas: [],
    saleType: 'store',
    cart: [],
    currentReceiptSale: null,
    submittingSale: false
  },

  async init() {
    await DB.open();
    await DB.seedIfEmpty();
    await this.loadCoreData();

    document.getElementById('arrivalsDate').value = Utils.todayISO();
    document.getElementById('reportDate').value = Utils.todayISO();

    this.bindEvents();
    this.updateHeader();
    this.navigate('dashboard');

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  },

  async loadCoreData() {
    this.state.settings = await DB.getSettings();
    this.state.products = await DB.getAllProducts();
    this.state.baladiyas = await DB.getAllBaladiyas();
    this.state.arrivals = await DB.getArrivalsByDate(Utils.todayISO());
    this.updateHeader();
  },

  updateHeader() {
    document.getElementById('headerShopName').textContent = this.state.settings.shopName || 'Fisher Fish';
    const todayText = Utils.formatDateFR(Utils.todayISO());
    document.getElementById('headerDate').textContent = todayText;
    const dl = document.getElementById('dashDateLabel');
    if (dl) dl.textContent = todayText;
  },

  bindEvents() {
    // Navigation
    document.querySelectorAll('[data-nav]').forEach((el) => {
      el.addEventListener('click', () => this.navigate(el.dataset.nav));
    });

    // Modal close buttons
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => this.closeModal(btn.dataset.close));
    });

    // POS controls
    document.querySelectorAll('[data-sale-type]').forEach((btn) => {
      btn.addEventListener('click', () => this.setSaleType(btn.dataset.saleType));
    });
    document.getElementById('posSearch').addEventListener('input', () => this.renderPOSProducts());
    document.getElementById('posBaladiya').addEventListener('change', () => this.renderCart());
    document.getElementById('btnClearCart').addEventListener('click', () => {
      this.state.cart = [];
      this.renderCart();
    });
    document.getElementById('btnCompleteSale').addEventListener('click', () => this.completeSale());

    // Cart item modal
    document.getElementById('ciQty').addEventListener('input', () => this.updateCartItemPreview());
    document.getElementById('ciPrice').addEventListener('input', () => this.updateCartItemPreview());
    document.querySelectorAll('.chip-btn[data-qty]').forEach((chip) => {
      chip.addEventListener('click', () => {
        document.getElementById('ciQty').value = chip.dataset.qty;
        this.updateCartItemPreview();
      });
    });
    document.getElementById('cartItemForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.confirmCartItem();
    });

    // Arrivals
    document.getElementById('arrivalsDate').addEventListener('change', () => this.renderArrivals());
    document.getElementById('btnAddQuickProduct').addEventListener('click', () => this.openProductModal(null, true));

    // Products
    document.getElementById('btnOpenProductModal').addEventListener('click', () => this.openProductModal(null, false));
    document.getElementById('productForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.saveProductFromModal();
    });

    // Reports
    document.getElementById('reportDate').addEventListener('change', () => this.renderReports());
    document.getElementById('btnExportCsv').addEventListener('click', async () => {
      const date = document.getElementById('reportDate').value || Utils.todayISO();
      const sales = await DB.getSalesByDate(date);
      Utils.exportSalesCSV(date, sales);
      Utils.toast('Rapport CSV exporté');
    });
    document.getElementById('btnPrintReport').addEventListener('click', async () => {
      const date = document.getElementById('reportDate').value || Utils.todayISO();
      const sales = await DB.getSalesByDate(date);
      Receipt.printDailyReport(date, sales, this.state.settings);
    });

    // Settings
    document.getElementById('shopSettingsForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.saveShopSettings();
    });
    document.getElementById('btnAddBaladiya').addEventListener('click', () => this.openBaladiyaModal(null));
    document.getElementById('baladiyaForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.saveBaladiyaFromModal();
    });

    // Backup & Restore
    document.getElementById('btnExportBackup').addEventListener('click', async () => {
      const backup = await DB.exportBackup();
      Utils.downloadFile(
        `fisher-fish-backup-${Utils.todayISO()}.json`,
        JSON.stringify(backup, null, 2),
        'application/json'
      );
      Utils.toast('Sauvegarde JSON exportée');
    });

    document.getElementById('inputImportBackup').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      if (!confirm('Restaurer cette sauvegarde remplacera les données actuelles. Continuer ?')) {
        e.target.value = '';
        return;
      }
      try {
        const text = await file.text();
        await DB.restoreBackup(JSON.parse(text));
        await this.loadCoreData();
        this.renderCurrentView();
        Utils.toast('Sauvegarde restaurée avec succès');
      } catch (err) {
        Utils.toast(err.message || 'Erreur lors de la restauration', true);
      }
      e.target.value = '';
    });

    document.getElementById('btnResetAll').addEventListener('click', async () => {
      const confirmWord = prompt('Tapez EFFACER pour supprimer définitivement toutes les données :');
      if (confirmWord !== 'EFFACER') return;
      await DB.clearAllData();
      this.state.cart = [];
      await this.loadCoreData();
      this.renderCurrentView();
      Utils.toast('Toutes les données ont été effacées');
    });

    // Receipt print buttons
    document.getElementById('btnPrintBrowser').addEventListener('click', () => {
      if (this.state.currentReceiptSale) {
        Receipt.printBrowser(this.state.currentReceiptSale, this.state.settings);
      }
    });
    document.getElementById('btnPrintRawBT').addEventListener('click', () => {
      if (this.state.currentReceiptSale) {
        Receipt.printRawBT(this.state.currentReceiptSale, this.state.settings);
      }
    });
  },

  navigate(viewId) {
    this.currentView = viewId;
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    document.getElementById(`view-${viewId}`).classList.add('active');
    document.querySelectorAll('.nav-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.nav === viewId);
    });
    this.renderCurrentView();
  },

  async renderCurrentView() {
    if (this.currentView === 'dashboard') await this.renderDashboard();
    if (this.currentView === 'pos') await this.renderPOS();
    if (this.currentView === 'arrivals') await this.renderArrivals();
    if (this.currentView === 'products') this.renderProducts();
    if (this.currentView === 'reports') await this.renderReports();
    if (this.currentView === 'settings') this.renderSettings();
  },

  // 1. DASHBOARD
  async renderDashboard() {
    const sales = await DB.getSalesByDate(Utils.todayISO());
    let total = 0, store = 0, delivery = 0;
    for (const s of sales) {
      total += s.grandTotal;
      if (s.saleType === 'delivery') delivery += s.grandTotal;
      else store += s.grandTotal;
    }
    document.getElementById('kpiTotalSales').textContent = Utils.formatDA(total);
    document.getElementById('kpiTxCount').textContent = sales.length;
    document.getElementById('kpiStoreSales').textContent = Utils.formatDA(store);
    document.getElementById('kpiDeliverySales').textContent = Utils.formatDA(delivery);
  },

  // 2. POS
  async renderPOS() {
    this.state.arrivals = await DB.getArrivalsByDate(Utils.todayISO());
    this.renderBaladiyaSelect();
    this.renderPOSProducts();
    this.renderCart();
  },

  setSaleType(type) {
    this.state.saleType = type;
    document.getElementById('btnSaleStore').classList.toggle('active', type === 'store');
    document.getElementById('btnSaleDelivery').classList.toggle('active', type === 'delivery');
    document.getElementById('posDeliveryBox').classList.toggle('hidden', type !== 'delivery');
    this.renderCart();
  },

  renderBaladiyaSelect() {
    const sel = document.getElementById('posBaladiya');
    const prev = sel.value;
    const active = this.state.baladiyas.filter((b) => b.active);
    sel.innerHTML = `<option value="">-- Choisir une Baladiya --</option>` +
      active.map((b) => `<option value="${b.id}">${Utils.escapeHtml(b.name)} (${Utils.formatDA(b.price)})</option>`).join('');
    if (prev) sel.value = prev;
  },

  getSelectedBaladiya() {
    const id = Number(document.getElementById('posBaladiya').value);
    if (!id) return null;
    return this.state.baladiyas.find((b) => b.id === id && b.active) || null;
  },

  renderPOSProducts() {
    const q = (document.getElementById('posSearch').value || '').toLowerCase();
    const grid = document.getElementById('posProductGrid');
    const arrMap = new Map(this.state.arrivals.map((a) => [a.productId, a]));

    const list = this.state.products.filter((p) => {
      const a = arrMap.get(p.id);
      if (!a || !a.available) return false;
      return p.name.toLowerCase().includes(q);
    });

    if (list.length === 0) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">Aucun arrivage disponible aujourd'hui. Ajoutez des produits dans <strong>Arrivages</strong>.</div>`;
      return;
    }

    grid.innerHTML = list.map((p) => {
      const a = arrMap.get(p.id);
      const price = a ? a.price : p.defaultPrice;
      const note = a && a.note ? `<div class="prod-card-note">${Utils.escapeHtml(a.note)}</div>` : '';
      return `
        <button type="button" class="prod-card" data-pid="${p.id}">
          <div class="prod-card-name">${Utils.escapeHtml(p.name)}</div>
          ${note}
          <div class="prod-card-price">${Utils.formatDA(price)} / kg</div>
        </button>
      `;
    }).join('');

    grid.querySelectorAll('[data-pid]').forEach((card) => {
      card.addEventListener('click', () => this.openCartItemModal(Number(card.dataset.pid), -1));
    });
  },

  openCartItemModal(productId, editIndex) {
    const prod = this.state.products.find((p) => p.id === productId);
    if (!prod) return;
    const arr = this.state.arrivals.find((a) => a.productId === productId);
    document.getElementById('ciProductId').value = productId;
    document.getElementById('ciEditIndex').value = editIndex;

    if (editIndex >= 0) {
      const item = this.state.cart[editIndex];
      document.getElementById('cartItemModalTitle').textContent = `Modifier : ${item.productName}`;
      document.getElementById('ciQty').value = item.qty;
      document.getElementById('ciPrice').value = item.unitPrice;
    } else {
      document.getElementById('cartItemModalTitle').textContent = prod.name;
      document.getElementById('ciQty').value = 1;
      document.getElementById('ciPrice').value = arr ? arr.price : prod.defaultPrice;
    }
    this.updateCartItemPreview();
    this.openModal('modalCartItem');
  },

  updateCartItemPreview() {
    const qty = parseFloat(document.getElementById('ciQty').value) || 0;
    const price = parseFloat(document.getElementById('ciPrice').value) || 0;
    document.getElementById('ciSubtotalPreview').textContent = Utils.formatDA(qty * price);
  },

  confirmCartItem() {
    const productId = Number(document.getElementById('ciProductId').value);
    const editIndex = Number(document.getElementById('ciEditIndex').value);
    const qty = parseFloat(document.getElementById('ciQty').value);
    const unitPrice = parseFloat(document.getElementById('ciPrice').value);

    if (!qty || qty <= 0 || isNaN(unitPrice) || unitPrice < 0) {
      Utils.toast('Quantité ou prix invalide', true);
      return;
    }
    const prod = this.state.products.find((p) => p.id === productId);
    const entry = {
      productId,
      productName: prod.name,
      qty,
      unitPrice: Utils.roundMoney(unitPrice),
      subtotal: Utils.roundMoney(qty * unitPrice)
    };

    if (editIndex >= 0) this.state.cart[editIndex] = entry;
    else this.state.cart.push(entry);

    this.closeModal('modalCartItem');
    this.renderCart();
  },

  renderCart() {
    const container = document.getElementById('posCartItems');
    if (this.state.cart.length === 0) {
      container.innerHTML = `<div class="empty-state">Appuyez sur un poisson pour l'ajouter</div>`;
    } else {
      container.innerHTML = this.state.cart.map((item, idx) => `
        <div class="cart-item">
          <div class="ci-info">
            <div class="ci-name">${Utils.escapeHtml(item.productName)}</div>
            <div class="ci-meta">${Utils.formatKg(item.qty)} kg × ${Utils.formatDA(item.unitPrice)}</div>
          </div>
          <div class="ci-subtotal">${Utils.formatDA(item.subtotal)}</div>
          <div class="ci-actions">
            <button type="button" class="btn btn-ghost btn-sm" data-edit-ci="${idx}">✎</button>
            <button type="button" class="btn btn-danger btn-sm" data-del-ci="${idx}">×</button>
          </div>
        </div>
      `).join('');

      container.querySelectorAll('[data-edit-ci]').forEach((b) => {
        b.addEventListener('click', () => {
          const i = Number(b.dataset.editCi);
          this.openCartItemModal(this.state.cart[i].productId, i);
        });
      });
      container.querySelectorAll('[data-del-ci]').forEach((b) => {
        b.addEventListener('click', () => {
          this.state.cart.splice(Number(b.dataset.delCi), 1);
          this.renderCart();
        });
      });
    }

    const subtotal = this.state.cart.reduce((sum, i) => sum + i.subtotal, 0);
    const bal = this.state.saleType === 'delivery' ? this.getSelectedBaladiya() : null;
    const deliveryFee = bal ? bal.price : 0;

    document.getElementById('posDeliveryFeeDisplay').textContent = Utils.formatDA(deliveryFee);
    document.getElementById('posSubtotal').textContent = Utils.formatDA(subtotal);
    document.getElementById('posDeliveryLine').style.display = this.state.saleType === 'delivery' ? 'flex' : 'none';
    document.getElementById('posDeliveryFeeLine').textContent = Utils.formatDA(deliveryFee);
    document.getElementById('posGrandTotal').textContent = Utils.formatDA(subtotal + deliveryFee);
  },

  async completeSale() {
    if (this.state.submittingSale) return;
    if (this.state.cart.length === 0) {
      Utils.toast('Le panier est vide', true);
      return;
    }

    let baladiyaName = '';
    let customerPhone = '';
    let deliveryFee = 0;

    if (this.state.saleType === 'delivery') {
      const bal = this.getSelectedBaladiya();
      if (!bal) {
        Utils.toast('Veuillez choisir une Baladiya (Alger)', true);
        return;
      }
      customerPhone = document.getElementById('posCustomerPhone').value.trim();
      if (!customerPhone) {
        Utils.toast('Numéro de téléphone client obligatoire', true);
        return;
      }
      baladiyaName = bal.name;
      deliveryFee = bal.price;
    }

    const paymentMethod = document.querySelector('input[name="paymentMethod"]:checked')?.value || 'cash';
    const productsSubtotal = this.state.cart.reduce((s, i) => s + i.subtotal, 0);
    const grandTotal = productsSubtotal + deliveryFee;

    const btn = document.getElementById('btnCompleteSale');
    this.state.submittingSale = true;
    btn.disabled = true;

    try {
      const saved = await DB.addSaleAtomic({
        date: Utils.todayISO(),
        time: Utils.nowTimeStr(),
        saleType: this.state.saleType,
        paymentMethod,
        items: this.state.cart.map((i) => ({ ...i })),
        productsSubtotal,
        deliveryFee,
        grandTotal,
        baladiyaName,
        customerPhone
      });

      this.state.cart = [];
      document.getElementById('posCustomerPhone').value = '';
      this.renderCart();
      Utils.toast(`Vente ${saved.saleNumber} enregistrée !`);
      this.showReceipt(saved);
    } catch (err) {
      Utils.toast('Erreur lors de l\'enregistrement : ' + err.message, true);
    } finally {
      this.state.submittingSale = false;
      btn.disabled = false;
    }
  },

  // 3. ARRIVALS
  async renderArrivals() {
    const date = document.getElementById('arrivalsDate').value || Utils.todayISO();
    const arrivals = await DB.getArrivalsByDate(date);
    const arrMap = new Map(arrivals.map((a) => [a.productId, a]));
    const tbody = document.getElementById('arrivalsBody');

    tbody.innerHTML = this.state.products.map((p) => {
      const a = arrMap.get(p.id);
      const checked = a ? a.available : false;
      const price = a ? a.price : p.defaultPrice;
      const note = a ? (a.note || '') : '';
      return `
        <tr data-arr-pid="${p.id}">
          <td><input type="checkbox" class="arr-chk" style="width:22px;height:22px;" ${checked ? 'checked' : ''} /></td>
          <td><strong>${Utils.escapeHtml(p.name)}</strong></td>
          <td>${Utils.formatDA(p.defaultPrice)}</td>
          <td><input type="number" class="input input-sm arr-price" value="${price}" min="0" step="10" style="width:120px;" /></td>
          <td><input type="text" class="input input-sm arr-note" value="${Utils.escapeHtml(note)}" placeholder="Optionnel" style="min-width:130px;" /></td>
          <td><button type="button" class="btn btn-primary btn-sm arr-save">Sauver</button></td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.arr-save').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const tr = btn.closest('tr');
        const productId = Number(tr.dataset.arrPid);
        const available = tr.querySelector('.arr-chk').checked;
        const price = Utils.roundMoney(tr.querySelector('.arr-price').value);
        const note = tr.querySelector('.arr-note').value.trim();

        await DB.saveArrival({ date, productId, available, price, note });
        if (date === Utils.todayISO()) {
          this.state.arrivals = await DB.getArrivalsByDate(Utils.todayISO());
        }
        Utils.toast('Arrivage enregistré');
      });
    });
  },

  // 4. PRODUCTS
  renderProducts() {
    const tbody = document.getElementById('productsBody');
    tbody.innerHTML = this.state.products.map((p) => `
      <tr>
        <td><strong>${Utils.escapeHtml(p.name)}</strong></td>
        <td>${Utils.escapeHtml(p.category || '-')}</td>
        <td>${Utils.formatDA(p.defaultPrice)}</td>
        <td><span class="badge ${p.active ? 'badge-on' : 'badge-off'}">${p.active ? 'Actif' : 'Inactif'}</span></td>
        <td>
          <button type="button" class="btn btn-ghost btn-sm" data-edit-prod="${p.id}">Modifier</button>
          <button type="button" class="btn btn-danger btn-sm" data-del-prod="${p.id}">Supprimer</button>
        </td>
      </tr>
    `).join('');

    tbody.querySelectorAll('[data-edit-prod]').forEach((b) => {
      b.addEventListener('click', () => {
        const prod = this.state.products.find((p) => p.id === Number(b.dataset.editProd));
        this.openProductModal(prod, false);
      });
    });
    tbody.querySelectorAll('[data-del-prod]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!confirm('Supprimer ce produit du catalogue ? Les anciennes ventes ne seront pas modifiées.')) return;
        await DB.deleteProduct(Number(b.dataset.delProd));
        this.state.products = await DB.getAllProducts();
        this.renderProducts();
        Utils.toast('Produit supprimé');
      });
    });
  },

  openProductModal(prod, addToToday) {
    document.getElementById('modalProductTitle').textContent = prod ? 'Modifier le produit' : 'Nouveau produit';
    document.getElementById('prodId').value = prod ? prod.id : '';
    document.getElementById('prodAddToToday').value = addToToday ? '1' : '0';
    document.getElementById('prodName').value = prod ? prod.name : '';
    document.getElementById('prodCategory').value = prod ? (prod.category || '') : '';
    document.getElementById('prodDefaultPrice').value = prod ? prod.defaultPrice : '';
    document.getElementById('prodDesc').value = prod ? (prod.description || '') : '';
    document.getElementById('prodActive').checked = prod ? Boolean(prod.active) : true;
    this.openModal('modalProduct');
  },

  async saveProductFromModal() {
    const idVal = document.getElementById('prodId').value;
    const addToToday = document.getElementById('prodAddToToday').value === '1';
    const prod = {
      name: document.getElementById('prodName').value.trim(),
      category: document.getElementById('prodCategory').value.trim(),
      defaultPrice: Utils.roundMoney(document.getElementById('prodDefaultPrice').value),
      description: document.getElementById('prodDesc').value.trim(),
      active: document.getElementById('prodActive').checked
    };
    if (idVal) prod.id = Number(idVal);

    const savedId = await DB.saveProduct(prod);
    if (addToToday && !idVal) {
      const date = document.getElementById('arrivalsDate').value || Utils.todayISO();
      await DB.saveArrival({ date, productId: savedId, available: true, price: prod.defaultPrice, note: '' });
    }
    this.state.products = await DB.getAllProducts();
    this.state.arrivals = await DB.getArrivalsByDate(Utils.todayISO());
    this.closeModal('modalProduct');
    this.renderCurrentView();
    Utils.toast('Produit enregistré');
  },

  // 5. REPORTS
  async renderReports() {
    const date = document.getElementById('reportDate').value || Utils.todayISO();
    const sales = await DB.getSalesByDate(date);

    let total = 0, store = 0, delivery = 0, fees = 0;
    const byProduct = new Map();

    for (const s of sales) {
      total += s.grandTotal;
      if (s.saleType === 'delivery') {
        delivery += s.grandTotal;
        fees += s.deliveryFee || 0;
      } else {
        store += s.grandTotal;
      }
      for (const i of s.items) {
        const cur = byProduct.get(i.productName) || { qty: 0, revenue: 0 };
        cur.qty += i.qty;
        cur.revenue += i.subtotal;
        byProduct.set(i.productName, cur);
      }
    }

    document.getElementById('repTotalSales').textContent = Utils.formatDA(total);
    document.getElementById('repTxCount').textContent = sales.length;
    document.getElementById('repStoreSales').textContent = Utils.formatDA(store);
    document.getElementById('repDeliverySales').textContent = Utils.formatDA(delivery);
    document.getElementById('repDeliveryFees').textContent = Utils.formatDA(fees);

    const pBody = document.getElementById('repProductsBody');
    const pEntries = [...byProduct.entries()].sort((a, b) => b[1].revenue - a[1].revenue);
    pBody.innerHTML = pEntries.length
      ? pEntries.map(([name, d]) => `
          <tr>
            <td><strong>${Utils.escapeHtml(name)}</strong></td>
            <td>${Utils.formatKg(d.qty)} kg</td>
            <td>${Utils.formatDA(d.revenue)}</td>
          </tr>`).join('')
      : `<tr><td colspan="3" class="empty-state">Aucune vente pour cette date</td></tr>`;

    const sBody = document.getElementById('repSalesBody');
    sBody.innerHTML = sales.length
      ? sales.map((s) => `
          <tr>
            <td>${Utils.escapeHtml(s.saleNumber)}</td>
            <td>${Utils.escapeHtml(s.time)}</td>
            <td><span class="badge ${s.saleType === 'delivery' ? 'badge-delivery' : 'badge-store'}">${s.saleType === 'delivery' ? 'Livraison' : 'Boutique'}</span></td>
            <td><strong>${Utils.formatDA(s.grandTotal)}</strong></td>
            <td><button type="button" class="btn btn-ghost btn-sm" data-view-sale="${s.id}">Reçu</button></td>
          </tr>`).join('')
      : `<tr><td colspan="5" class="empty-state">Aucune transaction</td></tr>`;

    sBody.querySelectorAll('[data-view-sale]').forEach((b) => {
      b.addEventListener('click', async () => {
        const sale = await DB.getSaleById(Number(b.dataset.viewSale));
        if (sale) this.showReceipt(sale);
      });
    });
  },

  // 6. SETTINGS
  renderSettings() {
    document.getElementById('setShopName').value = this.state.settings.shopName || 'Fisher Fish';
    document.getElementById('setShopPhone').value = this.state.settings.shopPhone || '';
    document.getElementById('setPaperWidth').value = this.state.settings.paperWidth || '80';

    const tbody = document.getElementById('baladiyaBody');
    tbody.innerHTML = this.state.baladiyas.map((b) => `
      <tr>
        <td><strong>${Utils.escapeHtml(b.name)}</strong></td>
        <td>${Utils.formatDA(b.price)}</td>
        <td><span class="badge ${b.active ? 'badge-on' : 'badge-off'}">${b.active ? 'Active' : 'Inactive'}</span></td>
        <td>
          <button type="button" class="btn btn-ghost btn-sm" data-edit-bal="${b.id}">Modifier</button>
          <button type="button" class="btn btn-danger btn-sm" data-del-bal="${b.id}">Supprimer</button>
        </td>
      </tr>
    `).join('');

    tbody.querySelectorAll('[data-edit-bal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bal = this.state.baladiyas.find((x) => x.id === Number(btn.dataset.editBal));
        this.openBaladiyaModal(bal);
      });
    });
    tbody.querySelectorAll('[data-del-bal]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Supprimer cette Baladiya ?')) return;
        await DB.deleteBaladiya(Number(btn.dataset.delBal));
        this.state.baladiyas = await DB.getAllBaladiyas();
        this.renderSettings();
        Utils.toast('Baladiya supprimée');
      });
    });
  },

  async saveShopSettings() {
    const settings = {
      shopName: document.getElementById('setShopName').value.trim() || 'Fisher Fish',
      shopPhone: document.getElementById('setShopPhone').value.trim(),
      paperWidth: document.getElementById('setPaperWidth').value
    };
    await DB.saveSettings(settings);
    this.state.settings = settings;
    this.updateHeader();
    Utils.toast('Paramètres enregistrés');
  },

  openBaladiyaModal(bal) {
    document.getElementById('modalBaladiyaTitle').textContent = bal ? 'Modifier la Baladiya' : 'Ajouter une Baladiya';
    document.getElementById('balId').value = bal ? bal.id : '';
    document.getElementById('balName').value = bal ? bal.name : '';
    document.getElementById('balPrice').value = bal ? bal.price : '';
    document.getElementById('balActive').checked = bal ? Boolean(bal.active) : true;
    this.openModal('modalBaladiya');
  },

  async saveBaladiyaFromModal() {
    const idVal = document.getElementById('balId').value;
    const bal = {
      name: document.getElementById('balName').value.trim(),
      price: Utils.roundMoney(document.getElementById('balPrice').value),
      active: document.getElementById('balActive').checked
    };
    if (idVal) bal.id = Number(idVal);
    await DB.saveBaladiya(bal);
    this.state.baladiyas = await DB.getAllBaladiyas();
    this.closeModal('modalBaladiya');
    this.renderSettings();
    Utils.toast('Baladiya enregistrée');
  },

  // Receipt Modal
  showReceipt(sale) {
    this.state.currentReceiptSale = sale;
    document.getElementById('receiptPreviewArea').innerHTML = Receipt.buildHTML(sale, this.state.settings);
    this.openModal('modalReceipt');
  },

  openModal(id) { document.getElementById(id).classList.remove('hidden'); },
  closeModal(id) { document.getElementById(id).classList.add('hidden'); }
};

document.addEventListener('DOMContentLoaded', () => App.init());
