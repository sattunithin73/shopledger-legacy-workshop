const assert = require('node:assert/strict');
const { test } = require('node:test');

const router = require('../routes/orders');
const store = require('../lib/store');

function fixture(t, gheeStock, chilliStock, chilliReserved) {
  const ghee = {
    id: 1,
    sku: 'DRY-001',
    name: 'A2 Gir Cow Ghee',
    hsn: '0405',
    price: 100,
    stock: gheeStock,
    reserved: 0
  };
  const chilli = {
    id: 2,
    sku: 'SPC-001',
    name: 'Byadgi Chilli Powder',
    hsn: '0904',
    price: 50,
    stock: chilliStock,
    reserved: chilliReserved
  };
  const db = { products: [ghee, chilli], orders: [], nextOrderId: 1001 };
  t.mock.method(store, 'read', () => db);
  const write = t.mock.method(store, 'write', (snapshot) => {
    assert.equal(snapshot, db);
  });
  return { db, ghee, chilli, write };
}

function post(url, body) {
  return new Promise((resolve, reject) => {
    const req = { method: 'POST', url, body };
    const res = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        resolve({ status: this.statusCode, body: payload });
      }
    };
    router.handle(req, res, (error) => {
      reject(error || new Error('No route handled POST ' + url));
    });
  });
}

test('REGRESSION: sells the last sellable unit of A2 Gir Cow Ghee (DRY-001)', async (t) => {
  const { db, ghee, write } = fixture(t, 1, 4, 3);

  const response = await post('/orders', { items: [{ id: ghee.id, qty: 1 }] });

  assert.equal(response.status, 201);
  assert.equal(ghee.stock, 0);
  assert.equal(ghee.reserved, 0);
  assert.deepEqual(db.orders, [response.body]);
  assert.equal(write.mock.callCount(), 1);
});

test('REGRESSION: sells the last unreserved unit of Byadgi Chilli Powder (SPC-001)', async (t) => {
  const { db, chilli, write } = fixture(t, 1, 4, 3);

  const response = await post('/orders', { items: [{ id: chilli.id, qty: 1 }] });

  assert.equal(response.status, 201);
  assert.equal(chilli.stock, 3);
  assert.equal(chilli.reserved, 3);
  assert.deepEqual(db.orders, [response.body]);
  assert.equal(write.mock.callCount(), 1);
});

test('CURRENT BEHAVIOUR: rejects quantities above sellable stock even when physical stock is sufficient', async (t) => {
  const { db, chilli, write } = fixture(t, 1, 4, 3);

  const response = await post('/orders', { items: [{ id: chilli.id, qty: 2 }] });

  assert.deepEqual(response, {
    status: 409,
    body: { error: 'Byadgi Chilli Powder is out of stock (1 sellable available)' }
  });
  assert.equal(chilli.stock, 4);
  assert.equal(chilli.reserved, 3);
  assert.deepEqual(db.orders, []);
  assert.equal(write.mock.callCount(), 0);
});

test('REGRESSION: cancelling a pending order restores physical stock and preserves reservations', async (t) => {
  const { db, chilli, write } = fixture(t, 1, 5, 3);

  const placed = await post('/orders', {
    status: 'pending',
    items: [{ id: chilli.id, qty: 1 }]
  });

  assert.equal(placed.status, 201);
  assert.equal(placed.body.status, 'pending');
  assert.equal(chilli.stock, 4);
  assert.equal(chilli.reserved, 3);

  const cancelled = await post('/orders/' + placed.body.id + '/cancel', {
    reason: 'Customer cancelled'
  });

  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.status, 'cancelled');
  assert.equal(cancelled.body.cancelReason, 'Customer cancelled');
  assert.equal(db.orders[0].status, 'cancelled');
  assert.equal(chilli.stock, 5);
  assert.equal(chilli.reserved, 3);
  assert.equal(write.mock.callCount(), 2);
});

test('CURRENT BEHAVIOUR: normal purchases deduct physical stock and preserve reservations', async (t) => {
  const { db, ghee, chilli, write } = fixture(t, 3, 6, 3);

  const response = await post('/orders', {
    items: [{ id: ghee.id, qty: 2 }, { id: chilli.id, qty: 2 }]
  });

  assert.equal(response.status, 201);
  assert.equal(response.body.status, 'completed');
  assert.deepEqual(response.body.items.map(({ sku, qty }) => ({ sku, qty })), [
    { sku: 'DRY-001', qty: 2 },
    { sku: 'SPC-001', qty: 2 }
  ]);
  assert.deepEqual(db.orders, [response.body]);
  assert.equal(ghee.stock, 1);
  assert.equal(ghee.reserved, 0);
  assert.equal(chilli.stock, 4);
  assert.equal(chilli.reserved, 3);
  assert.equal(write.mock.callCount(), 1);
});

test('REGRESSION: rejects repeated product lines whose total exceeds sellable stock', async (t) => {
  const { db, chilli, write } = fixture(t, 1, 5, 3);

  const response = await post('/orders', {
    items: [{ id: chilli.id, qty: 1 }, { id: chilli.id, qty: 2 }]
  });

  assert.equal(response.status, 409);
  assert.equal(chilli.stock, 5);
  assert.equal(chilli.reserved, 3);
  assert.deepEqual(db.orders, []);
  assert.equal(write.mock.callCount(), 0);
});

test('REGRESSION: repeated cancellation does not restore stock twice', async (t) => {
  const { chilli, write } = fixture(t, 1, 5, 3);

  const placed = await post('/orders', {
    status: 'pending',
    items: [{ id: chilli.id, qty: 1 }]
  });
  assert.equal(placed.status, 201);

  const cancelUrl = '/orders/' + placed.body.id + '/cancel';
  const first = await post(cancelUrl, {});
  const second = await post(cancelUrl, {});

  assert.equal(first.status, 200);
  assert.deepEqual(second, {
    status: 400,
    body: { error: 'Order #' + placed.body.id + ' is already cancelled' }
  });
  assert.equal(chilli.stock, 5);
  assert.equal(chilli.reserved, 3);
  assert.equal(write.mock.callCount(), 2);
});
