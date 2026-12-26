const DB_NAME = 'FisherFishPOS_DB';
const DB_VERSION = 1;

const DB = {
  db: null,

  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;

        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('products')) {
          const ps = db.createObjectStore('products', { keyPath: 'id', autoIncrement: true });
          ps.createIndex('name', 'name', { unique: false });
        }
        if (!db.objectStoreNames.contains('arrivals')) {
          // key: `${date}_${productId}`
          const as = db.createObjectStore('arrivals', { keyPath: 'key' });
          as.createIndex('date', 'date', { unique: false });
        }
        if (!db.objectStoreNames.contains('baladiyas')) {
          db.createObjectStore('baladiyas', { keyPath: 'id', autoIncrement: true });
        }
        if (!db.objectStoreNames.contains('sales')) {
          const ss = db.createObjectStore('sales', { keyPath: 'id', autoIncrement: true });
          ss.createIndex('date', 'date', { unique: false });
          ss.createIndex('saleNumber', 'saleNumber', { unique: true });
        }
      };
      req.onsuccess = (e) => {
        this.db = e.target.result;
        resolve(this.db);
      };
      req.onerror = () => reject(req.error);
    });
  },

  async tx(storeNames, mode, fn) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeNames, mode);
      let result;
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error || new Error('Transaction annulée'));
      Promise.resolve(fn(transaction)).then((res) => { result = res; }).catch((err) => {
        try { transaction.abort(); } catch (_) {}
        reject(err);
      });
    });
  },

  reqToPromise(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  },

  // Settings
  async getSettings() {
    const db = await this.open();
    const t = db.transaction('settings', 'readonly');
    const row = await this.reqToPromise(t.objectStore('settings').get('shop'));
    return row ? row.value : {
      shopName: 'Fisher Fish',
      shopPhone: '',
      paperWidth: '80'
    };
  },

  async saveSettings(value) {
    return this.tx(['settings'], 'readwrite', (t) =>
      this.reqToPromise(t.objectStore('settings').put({ key: 'shop', value }))
    );
  },

  // Products
  async getAllProducts() {
    const db = await this.open();
    const t = db.transaction('products', 'readonly');
    const rows = await this.reqToPromise(t.objectStore('products').getAll());
    return rows.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  },

  async saveProduct(prod) {
    return this.tx(['products'], 'readwrite', (t) => {
      const store = t.objectStore('products');
      if (prod.id) return this.reqToPromise(store.put(prod));
      delete prod.id;
      return this.reqToPromise(store.add(prod));
    });
  },

  async deleteProduct(id) {
    return this.tx(['products'], 'readwrite', (t) =>
      this.reqToPromise(t.objectStore('products').delete(Number(id)))
    );
  },

  // Arrivals (separate from catalog default price)
  async getArrivalsByDate(dateISO) {
    const db = await this.open();
    const t = db.transaction('arrivals', 'readonly');
    const idx = t.objectStore('arrivals').index('date');
    return this.reqToPromise(idx.getAll(dateISO));
  },

  async saveArrival(entry) {
    entry.key = `${entry.date}_${entry.productId}`;
    return this.tx(['arrivals'], 'readwrite', (t) =>
      this.reqToPromise(t.objectStore('arrivals').put(entry))
    );
  },

  // Baladiyas
  async getAllBaladiyas() {
    const db = await this.open();
    const t = db.transaction('baladiyas', 'readonly');
    const rows = await this.reqToPromise(t.objectStore('baladiyas').getAll());
    return rows.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  },

  async saveBaladiya(bal) {
    return this.tx(['baladiyas'], 'readwrite', (t) => {
      const store = t.objectStore('baladiyas');
      if (bal.id) return this.reqToPromise(store.put(bal));
      delete bal.id;
      return this.reqToPromise(store.add(bal));
    });
  },

  async deleteBaladiya(id) {
    return this.tx(['baladiyas'], 'readwrite', (t) =>
      this.reqToPromise(t.objectStore('baladiyas').delete(Number(id)))
    );
  },

  // Sales (atomic creation with unique sequential daily sale number)
  async addSaleAtomic(saleData) {
    return this.tx(['sales'], 'readwrite', async (t) => {
      const store = t.objectStore('sales');
      const idx = store.index('date');
      const todays = await this.reqToPromise(idx.getAll(saleData.date));
      const seq = todays.length + 1;
      const dateCompact = saleData.date.replace(/-/g, '');
      const saleNumber = `FF-${dateCompact}-${String(seq).padStart(4, '0')}-${Math.floor(10 + Math.random() * 89)}`;
      const record = {
        ...saleData,
        saleNumber,
        createdAt: new Date().toISOString()
      };
      const id = await this.reqToPromise(store.add(record));
      return { ...record, id };
    });
  },

  async getSalesByDate(dateISO) {
    const db = await this.open();
    const t = db.transaction('sales', 'readonly');
    const idx = t.objectStore('sales').index('date');
    const rows = await this.reqToPromise(idx.getAll(dateISO));
    return rows.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  },

  async getSaleById(id) {
    const db = await this.open();
    const t = db.transaction('sales', 'readonly');
    return this.reqToPromise(t.objectStore('sales').get(Number(id)));
  },

  // Backup / Restore / Clear
  async exportBackup() {
    const db = await this.open();
    const stores = ['settings', 'products', 'arrivals', 'baladiyas', 'sales'];
    const data = {};
    for (const s of stores) {
      const t = db.transaction(s, 'readonly');
      data[s] = await this.reqToPromise(t.objectStore(s).getAll());
    }
    return {
      app: 'FisherFishPOS',
      version: DB_VERSION,
      exportedAt: new Date().toISOString(),
      data
    };
  },

  async restoreBackup(payload) {
    if (!payload || payload.app !== 'FisherFishPOS' || !payload.data) {
      throw new Error('Fichier de sauvegarde invalide.');
    }
    const stores = ['settings', 'products', 'arrivals', 'baladiyas', 'sales'];
    return this.tx(stores, 'readwrite', async (t) => {
      for (const s of stores) {
        const store = t.objectStore(s);
        await this.reqToPromise(store.clear());
        const items = Array.isArray(payload.data[s]) ? payload.data[s] : [];
        for (const item of items) {
          await this.reqToPromise(store.put(item));
        }
      }
    });
  },

  async clearAllData() {
    const stores = ['settings', 'products', 'arrivals', 'baladiyas', 'sales'];
    return this.tx(stores, 'readwrite', async (t) => {
      for (const s of stores) {
        await this.reqToPromise(t.objectStore(s).clear());
      }
    });
  },

  // Seed initial catalog only on very first launch (no fake sales)
  async seedIfEmpty() {
    const products = await this.getAllProducts();
    if (products.length === 0) {
      const defaults = [
        { name: 'Dorade', category: 'Poissons', defaultPrice: 1800, description: '', active: true },
        { name: 'Loup de mer', category: 'Poissons', defaultPrice: 2200, description: '', active: true },
        { name: 'Crevettes', category: 'Crustacés', defaultPrice: 2400, description: '', active: true },
        { name: 'Calamar', category: 'Céphalopodes', defaultPrice: 1600, description: '', active: true },
        { name: 'Rouget', category: 'Poissons', defaultPrice: 1900, description: '', active: true },
        { name: 'Sardine', category: 'Poissons', defaultPrice: 600, description: '', active: true },
        { name: 'Merlan', category: 'Poissons', defaultPrice: 1200, description: '', active: true }
      ];
      for (const p of defaults) {
        const id = await this.saveProduct(p);
        await this.saveArrival({
          date: Utils.todayISO(),
          productId: id,
          available: true,
          price: p.defaultPrice,
          note: ''
        });
      }
    }

    const baladiyas = await this.getAllBaladiyas();
    if (baladiyas.length === 0) {
      const defaultZones = [
        { name: 'Alger Centre', price: 300, active: true },
        { name: 'Sidi M\'Hamed', price: 300, active: true },
        { name: 'El Biar', price: 350, active: true },
        { name: 'Hydra', price: 400, active: true },
        { name: 'Kouba', price: 400, active: true },
        { name: 'Bab El Oued', price: 350, active: true },
        { name: 'Bir Mourad Raïs', price: 350, active: true }
      ];
      for (const b of defaultZones) {
        await this.saveBaladiya(b);
      }
    }
  }
};
