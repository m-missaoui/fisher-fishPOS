const Receipt = {
  buildHTML(sale, settings) {
    const wClass = settings.paperWidth === '58' ? 'w58' : 'w80';
    const shopName = Utils.escapeHtml(settings.shopName || 'Fisher Fish');
    const shopPhone = settings.shopPhone ? `<div>Tél : ${Utils.escapeHtml(settings.shopPhone)}</div>` : '';
    const typeLabel = sale.saleType === 'delivery' ? 'Livraison' : 'Boutique';

    const deliveryBlock = sale.saleType === 'delivery' ? `
      <div class="r-sep"></div>
      <div><span class="r-bold">Baladiya :</span> ${Utils.escapeHtml(sale.baladiyaName || '')}</div>
      <div><span class="r-bold">Tél client :</span> ${Utils.escapeHtml(sale.customerPhone || '')}</div>
    ` : '';

    const rows = sale.items.map((item) => `
      <tr>
        <td>${Utils.escapeHtml(item.productName)}</td>
        <td>${Utils.formatKg(item.qty)}</td>
        <td>${Utils.roundMoney(item.unitPrice)}</td>
        <td>${Utils.roundMoney(item.subtotal)}</td>
      </tr>
    `).join('');

    const feeLine = sale.saleType === 'delivery' ? `
      <div class="r-row"><span>Livraison</span><span>${Utils.formatDA(sale.deliveryFee)}</span></div>
    ` : '';

    return `
      <div class="thermal-receipt ${wClass}">
        <div class="r-center">
          <div class="r-title">${shopName.toUpperCase()}</div>
          ${shopPhone}
        </div>
        <div class="r-sep"></div>
        <div><span class="r-bold">Reçu :</span> ${Utils.escapeHtml(sale.saleNumber)}</div>
        <div><span class="r-bold">Date :</span> ${Utils.escapeHtml(sale.date)} ${Utils.escapeHtml(sale.time)}</div>
        <div><span class="r-bold">Type :</span> ${typeLabel} (${sale.paymentMethod === 'other' ? 'Autre' : 'Espèces'})</div>
        ${deliveryBlock}
        <div class="r-sep"></div>
        <table class="r-table">
          <thead>
            <tr>
              <th>Produit</th>
              <th>Kg</th>
              <th>PU</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
        <div class="r-sep"></div>
        <div class="r-row"><span>Total produits</span><span>${Utils.formatDA(sale.productsSubtotal)}</span></div>
        ${feeLine}
        <div class="r-row r-grand"><span>TOTAL</span><span>${Utils.formatDA(sale.grandTotal)}</span></div>
        <div class="r-sep"></div>
        <div class="r-center">Merci pour votre visite !</div>
      </div>
    `;
  },

  buildPlainText(sale, settings) {
    const width = settings.paperWidth === '58' ? 32 : 42;
    const sep = '-'.repeat(width);
    const center = (s) => {
      const pad = Math.max(0, Math.floor((width - s.length) / 2));
      return ' '.repeat(pad) + s;
    };
    const row = (left, right) => {
      const space = Math.max(1, width - left.length - right.length);
      return left + ' '.repeat(space) + right;
    };

    const lines = [
      center((settings.shopName || 'Fisher Fish').toUpperCase()),
      settings.shopPhone ? center('Tel: ' + settings.shopPhone) : '',
      sep,
      `Recu: ${sale.saleNumber}`,
      `Date: ${sale.date} ${sale.time}`,
      `Type: ${sale.saleType === 'delivery' ? 'Livraison' : 'Boutique'}`
    ];

    if (sale.saleType === 'delivery') {
      lines.push(`Baladiya: ${sale.baladiyaName}`);
      lines.push(`Tel client: ${sale.customerPhone}`);
    }

    lines.push(sep);
    for (const item of sale.items) {
      lines.push(item.productName);
      lines.push(row(`  ${Utils.formatKg(item.qty)} kg x ${Utils.roundMoney(item.unitPrice)} DA`, `${Utils.roundMoney(item.subtotal)} DA`));
    }
    lines.push(sep);
    lines.push(row('Total produits:', `${Utils.roundMoney(sale.productsSubtotal)} DA`));
    if (sale.saleType === 'delivery') {
      lines.push(row('Frais livraison:', `${Utils.roundMoney(sale.deliveryFee)} DA`));
    }
    lines.push(row('GRAND TOTAL:', `${Utils.roundMoney(sale.grandTotal)} DA`));
    lines.push(sep);
    lines.push(center('Merci pour votre visite !'));
    lines.push('\n\n\n');
    return lines.filter(Boolean).join('\n');
  },

  printBrowser(sale, settings) {
    const printArea = document.getElementById('printArea');
    printArea.innerHTML = this.buildHTML(sale, settings);
    window.print();
  },

  printRawBT(sale, settings) {
    const text = this.buildPlainText(sale, settings);
    const base64 = btoa(unescape(encodeURIComponent(text)));
    window.location.href = `intent:${base64}#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;`;
  },

  printDailyReport(dateISO, sales, settings) {
    const printArea = document.getElementById('printArea');
    const total = sales.reduce((s, x) => s + x.grandTotal, 0);
    const rows = sales.map((s) => `
      <tr>
        <td>${Utils.escapeHtml(s.saleNumber)}</td>
        <td>${Utils.escapeHtml(s.time)}</td>
        <td>${s.saleType === 'delivery' ? 'Livraison (' + Utils.escapeHtml(s.baladiyaName) + ')' : 'Boutique'}</td>
        <td>${s.items.map((i) => `${Utils.escapeHtml(i.productName)} ${Utils.formatKg(i.qty)}kg`).join(', ')}</td>
        <td>${Utils.formatDA(s.grandTotal)}</td>
      </tr>
    `).join('');

    printArea.innerHTML = `
      <div class="report-print">
        <h1>${Utils.escapeHtml(settings.shopName || 'Fisher Fish')} - Rapport du ${dateISO}</h1>
        <p>Nombre de ventes : ${sales.length} | Total : <strong>${Utils.formatDA(total)}</strong></p>
        <table>
          <thead>
            <tr><th>N°</th><th>Heure</th><th>Type</th><th>Produits</th><th>Total</th></tr>
          </thead>
          <tbody>${rows || '<tr><td colspan="5">Aucune vente</td></tr>'}</tbody>
        </table>
      </div>
    `;
    window.print();
  }
};
