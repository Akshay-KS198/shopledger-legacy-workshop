'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');

var pricing = require('../lib/pricing');
var tax = require('../lib/tax');
var invoice = require('../lib/invoice');
var reports = require('../lib/reports');

test('REGRESSION: invoice GST and total match billed pricing for an HSN and coupon order', function () {
  var items = [{ id: 1, name: 'Rice', sku: 'RICE', hsn: '1006', price: 2000, qty: 1 }];
  var billed = pricing.computeTotals(items, 'SAVE10');
  var printed = invoice.computeInvoiceFigures({ items: items, coupon: 'SAVE10' });

  assert.equal(printed.rows[0].gstPercent, billed.lines[0].gstPercent);
  assert.equal(printed.rows[0].lineTax, billed.lines[0].tax);
  assert.equal(printed.tax, billed.tax);
  assert.equal(printed.cgst, billed.cgst);
  assert.equal(printed.sgst, billed.sgst);
  assert.equal(printed.total, billed.total);
});

test('invoice uses the same HSN GST and total as billed pricing', function () {
  var items = [{ id: 1, name: 'Rice', sku: 'RICE', hsn: '1006', price: 100, qty: 1 }];
  var billed = pricing.computeTotals(items, '');
  var printed = invoice.computeInvoiceFigures({ items: items, coupon: '' });

  assert.equal(billed.tax, 5);
  assert.equal(billed.total, 105);
  assert.equal(printed.tax, 5);
  assert.equal(printed.total, 105);
  assert.equal(printed.rows[0].gstPercent, 5);
});

test('invoice uses the same coupon discount cap, GST and total as billed pricing', function () {
  var items = [{ id: 1, name: 'Rice', sku: 'RICE', hsn: '1006', price: 2000, qty: 1 }];
  var billed = pricing.computeTotals(items, 'SAVE10');
  var printed = invoice.computeInvoiceFigures({ items: items, coupon: 'SAVE10' });

  assert.deepEqual(
    { discount: billed.discount, tax: billed.tax, total: billed.total },
    { discount: 150, tax: 92.5, total: 1942.5 }
  );
  assert.deepEqual(
    { discount: printed.discount, tax: printed.tax, total: printed.total },
    { discount: billed.discount, tax: billed.tax, total: billed.total }
  );
});

test('invoice applies coupon minimum subtotal rules before its flat discount', function () {
  var printed = invoice.computeInvoiceFigures({
    items: [{ name: 'Small item', price: 20, qty: 1, gstRate: 5 }],
    coupon: 'FLAT50'
  });

  assert.equal(printed.subtotal, 20);
  assert.equal(printed.discount, 0);
  assert.equal(printed.total, 21);
});

test('GST reconciliation matches active in-memory orders when invoice figures match billed pricing', function () {
  var result = reports.getGstReconciliation({
    products: [],
    customers: [],
    orders: [
      {
        id: 77,
        date: '29/11/2026',
        customer: 'Walk-in',
        coupon: '',
        status: 'completed',
        items: [{ name: 'Rice', price: 100, qty: 1, hsn: '1006' }],
        subtotal: 100,
        discount: 0,
        tax: 5,
        total: 105
      },
      {
        id: 78,
        status: 'cancelled',
        items: [{ name: 'Rice', price: 100, qty: 1, hsn: '1006' }],
        subtotal: 100,
        discount: 0,
        tax: 5,
        total: 105
      }
    ]
  });

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.totalDelta, 0);
  assert.deepEqual(
    {
      ledgerTax: result.rows[0].ledgerTax,
      invoiceTax: result.rows[0].invoiceTax,
      ledgerTotal: result.rows[0].ledgerTotal,
      invoiceTotal: result.rows[0].invoiceTotal,
      delta: result.rows[0].delta,
      matched: result.rows[0].matched
    },
    { ledgerTax: 5, invoiceTax: 5, ledgerTotal: 105, invoiceTotal: 105, delta: 0, matched: true }
  );
});

test('invoice HTML displays billed GST and omits the mismatch notice when figures agree', function () {
  var html = invoice.render({
    id: 77,
    date: '29/11/2026',
    customer: 'Walk-in',
    paymentMode: 'cash',
    status: 'completed',
    coupon: '',
    subtotal: 100,
    tax: 5,
    total: 105,
    items: [{ name: 'Rice', sku: 'RICE', hsn: '1006', price: 100, qty: 1 }]
  });

  assert.match(html, /5%/);
  assert.doesNotMatch(html, /Invoice computed total/);
  assert.doesNotMatch(html, /differs from Order Ledger recorded total/);
  assert.match(html, /105\.00/);
});

test('CURRENT BEHAVIOUR: tax split rounds CGST first and assigns the remainder to SGST', function () {
  assert.deepEqual(tax.splitCgstSgst(1.01), { cgst: 0.51, sgst: 0.5 });
});
