CREATE TABLE units (id TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE products (id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, price INTEGER NOT NULL CHECK(price >= 0));
CREATE TABLE inventory (unit_id TEXT REFERENCES units(id), product_id TEXT REFERENCES products(id), quantity INTEGER NOT NULL CHECK(quantity >= 0), PRIMARY KEY(unit_id, product_id));
CREATE TABLE customers (id INTEGER PRIMARY KEY, consent INTEGER NOT NULL, points INTEGER NOT NULL DEFAULT 0, consent_at TEXT);
CREATE TABLE orders (id INTEGER PRIMARY KEY, unit_id TEXT NOT NULL REFERENCES units(id), customer_id INTEGER REFERENCES customers(id), channel TEXT NOT NULL, status TEXT NOT NULL, payment TEXT NOT NULL, subtotal INTEGER NOT NULL, discount INTEGER NOT NULL, total INTEGER NOT NULL, points_used INTEGER NOT NULL, points_earned INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE order_items (order_id INTEGER REFERENCES orders(id), product_id TEXT REFERENCES products(id), quantity INTEGER NOT NULL, price INTEGER NOT NULL, PRIMARY KEY(order_id, product_id));
CREATE TABLE movements (id INTEGER PRIMARY KEY, unit_id TEXT REFERENCES units(id), product_id TEXT REFERENCES products(id), delta INTEGER NOT NULL, reason TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE audit (id INTEGER PRIMARY KEY, order_id INTEGER REFERENCES orders(id), action TEXT NOT NULL, value TEXT NOT NULL, created_at TEXT NOT NULL);
