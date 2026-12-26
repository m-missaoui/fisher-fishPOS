const Utils = {
  todayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  },

  nowTimeStr(dateObj = new Date()) {
    return dateObj.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  },

  formatDateFR(isoDate) {
    if (!isoDate) return '';
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('fr-FR', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
    });
  },

  formatDA(amount) {
    const num = Math.round(Number(amount) || 0);
    return num.toLocaleString('fr-FR').replace(/\u202f/g, ' ') + ' DA';
  },

  formatKg(qty) {
    const n = Number(qty) || 0;
    return Number.isInteger(n) ? `${n}` : n.toFixed(2).replace(/\.?0+$/, '');
  },

  roundMoney(val) {
    return Math.round(Number(val) || 0);
  },

  escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  },

  toast(message, isError = false) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.toggle('error', isError);
    el.classList.add('show');
    clearTimeout(Utils._toastTimer);
    Utils._toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  },

  downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },

  exportSalesCSV(dateISO, sales) {
    const headers = [
      'N° Vente', 'Date', 'Heure', 'Type', 'Paiement',
      'Produits (Nom x kg @ Prix)', 'Sous-total Produits (DA)',
      'Frais Livraison (DA)', 'Total Général (DA)',
      'Baladiya', 'Téléphone Client'
    ];
    const rows = sales.map((s) => {
      const itemsText = s.items
        .map((i) => `${i.productName} (${Utils.formatKg(i.qty)}kg @ ${i.unitPrice} DA = ${i.subtotal} DA)`)
        .join(' | ');
      return [
        s.saleNumber,
        s.date,
        s.time,
        s.saleType === 'delivery' ? 'Livraison' : 'Boutique',
        s.paymentMethod === 'other' ? 'Autre' : 'Espèces',
        itemsText,
        s.productsSubtotal,
        s.deliveryFee || 0,
        s.grandTotal,
        s.baladiyaName || '',
        s.customerPhone || ''
      ].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',');
    });
    const csv = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    Utils.downloadFile(`fisher-fish-rapport-${dateISO}.csv`, csv, 'text/csv;charset=utf-8;');
  }
};
