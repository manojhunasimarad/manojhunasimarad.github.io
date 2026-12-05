// SQL practice for the focus session: a tiny e-commerce database and tasks you solve by writing the query.
// Your query runs in the browser (SQLite's own WebAssembly build, already in LLM From Zero), and is checked
// by comparing its rows with the rows of a reference query: column names do not matter, row order matters
// only when the task says "ordered". Hints come one at a time; the solution only after two tries.

export const SCHEMA = `
CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT, city TEXT, signup DATE);
CREATE TABLE products  (id INTEGER PRIMARY KEY, name TEXT, category TEXT, price REAL);
CREATE TABLE orders    (id INTEGER PRIMARY KEY, customer_id INTEGER REFERENCES customers(id), order_date DATE, status TEXT);
CREATE TABLE order_items (order_id INTEGER REFERENCES orders(id), product_id INTEGER REFERENCES products(id), qty INTEGER);
INSERT INTO customers VALUES (1,'Asha','Bengaluru','2026-01-04'),(2,'Ravi','Mumbai','2026-02-11'),(3,'Meera','Bengaluru','2026-02-20'),
  (4,'Kiran','Hubballi','2026-03-02'),(5,'Zoya','Mumbai','2026-03-15'),(6,'Arjun','Chennai','2026-04-01');
INSERT INTO products VALUES (1,'Kettle','Kitchen',1200),(2,'Tawa','Kitchen',800),(3,'Pressure cooker','Kitchen',2500),
  (4,'Earbuds','Audio',1800),(5,'Speaker','Audio',3200),(6,'Novel','Books',350),(7,'SQL book','Books',900);
INSERT INTO orders VALUES (101,1,'2026-05-01','delivered'),(102,1,'2026-05-09','delivered'),(103,2,'2026-05-03','cancelled'),
  (104,3,'2026-05-04','delivered'),(105,3,'2026-05-20','delivered'),(106,3,'2026-06-02','delivered'),(107,4,'2026-05-06','delivered'),
  (108,5,'2026-05-07','returned'),(109,5,'2026-05-30','delivered'),(110,1,'2026-06-10','delivered');
INSERT INTO order_items VALUES (101,1,1),(101,6,2),(102,4,1),(103,5,1),(104,3,1),(104,2,2),(105,7,1),(106,5,1),(106,6,1),
  (107,2,1),(107,1,1),(108,4,1),(109,5,1),(109,7,2),(110,3,1);
`;
export const TABLES = [
  ['customers', 'id, name, city, signup'], ['products', 'id, name, category, price'],
  ['orders', 'id, customer_id, order_date, status'], ['order_items', 'order_id, product_id, qty']
];

export const TASKS = [
  { id: 'q-city-rev', c: ['x-sql-basics', 's6-ten'], title: 'Revenue per city', ordered: true,
    ask: 'Revenue (price × qty) per customer city, delivered orders only, highest first. Columns: city, revenue.',
    hints: ['You need four tables joined: customers → orders → order_items → products.', 'Filter status = \'delivered\' in WHERE, then GROUP BY city.', 'ORDER BY revenue DESC at the end.'],
    sql: `SELECT c.city, SUM(p.price * i.qty) AS revenue FROM customers c JOIN orders o ON o.customer_id = c.id JOIN order_items i ON i.order_id = o.id JOIN products p ON p.id = i.product_id WHERE o.status = 'delivered' GROUP BY c.city ORDER BY revenue DESC` },
  { id: 'q-having', c: ['x-sql-basics'], title: 'Repeat customers',
    ask: 'Customers with more than 2 orders of any status. Columns: name, orders.',
    hints: ['Count orders per customer: GROUP BY the customer.', 'A condition on a COUNT goes in HAVING, not WHERE.'],
    sql: `SELECT c.name, COUNT(*) AS orders FROM customers c JOIN orders o ON o.customer_id = c.id GROUP BY c.id, c.name HAVING COUNT(*) > 2` },
  { id: 'q-never', c: ['x-sql-basics', 's2-constraints'], title: 'Never ordered (anti-join)',
    ask: 'Customers who have never placed an order. Columns: name.',
    hints: ['LEFT JOIN orders and keep the rows where no order matched.', 'No match means o.id IS NULL. NOT EXISTS works too.'],
    sql: `SELECT c.name FROM customers c LEFT JOIN orders o ON o.customer_id = c.id WHERE o.id IS NULL` },
  { id: 'q-rank', c: ['s6-window'], title: 'Rank inside each category',
    ask: 'Delivered revenue per product, ranked within its category (1 = highest; RANK). Columns: category, product, revenue, rnk.',
    hints: ['First aggregate revenue per product in a CTE (WITH rev AS (...)).', 'Then RANK() OVER (PARTITION BY category ORDER BY revenue DESC).'],
    sql: `WITH rev AS (SELECT p.category, p.name AS product, SUM(p.price * i.qty) AS revenue FROM products p JOIN order_items i ON i.product_id = p.id JOIN orders o ON o.id = i.order_id WHERE o.status = 'delivered' GROUP BY p.id) SELECT category, product, revenue, RANK() OVER (PARTITION BY category ORDER BY revenue DESC) AS rnk FROM rev` },
  { id: 'q-topn', c: ['x-topn', 's6-window'], title: 'Top 1 product per category',
    ask: 'The best-selling product (delivered revenue) in each category. Columns: category, product, revenue.',
    hints: ['Same CTE as ranking; number rows with ROW_NUMBER() OVER (PARTITION BY category ORDER BY revenue DESC).', 'You cannot filter a window in WHERE of the same SELECT: wrap it and keep rn = 1.'],
    sql: `WITH rev AS (SELECT p.category, p.name AS product, SUM(p.price * i.qty) AS revenue FROM products p JOIN order_items i ON i.product_id = p.id JOIN orders o ON o.id = i.order_id WHERE o.status = 'delivered' GROUP BY p.id), r AS (SELECT *, ROW_NUMBER() OVER (PARTITION BY category ORDER BY revenue DESC) AS rn FROM rev) SELECT category, product, revenue FROM r WHERE rn = 1` },
  { id: 'q-gap', c: ['s6-window'], title: 'Days between orders (LAG)',
    ask: 'For every order, the days since that customer’s previous order (NULL for their first). Columns: customer_id, order_id, days_since.',
    hints: ['LAG(order_date) OVER (PARTITION BY customer_id ORDER BY order_date) gives the previous date.', 'In SQLite, julianday(a) - julianday(b) is the gap in days.'],
    sql: `SELECT customer_id, id AS order_id, julianday(order_date) - julianday(LAG(order_date) OVER (PARTITION BY customer_id ORDER BY order_date)) AS days_since FROM orders` },
  { id: 'q-latest', c: ['x-topn', 's3-silver-a'], title: 'Latest order per customer (dedupe)',
    ask: 'Keep only each customer’s most recent order. Columns: customer_id, order_id, order_date.',
    hints: ['This is the deduplication pattern: ROW_NUMBER() per customer, newest first.', 'Keep rn = 1 in an outer query.'],
    sql: `SELECT customer_id, id, order_date FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY order_date DESC) AS rn FROM orders) WHERE rn = 1` },
  { id: 'q-running', c: ['s6-window', 's6-metrics'], title: 'Running revenue', ordered: true,
    ask: 'Delivered revenue per day and its running total, oldest day first. Columns: order_date, revenue, running.',
    hints: ['Aggregate per day first (CTE).', 'SUM(revenue) OVER (ORDER BY order_date) is a running total.'],
    sql: `WITH d AS (SELECT o.order_date, SUM(p.price * i.qty) AS revenue FROM orders o JOIN order_items i ON i.order_id = o.id JOIN products p ON p.id = i.product_id WHERE o.status = 'delivered' GROUP BY o.order_date) SELECT order_date, revenue, SUM(revenue) OVER (ORDER BY order_date) AS running FROM d ORDER BY order_date` },
  { id: 'q-fanout', c: ['s4-grain', 's1-grain', 'x-snowflake-schema'], title: 'Fan-out trap (grain)',
    ask: 'Number of orders per customer name, joining order_items too (one row per item!). Get the order count right. Columns: name, orders.',
    hints: ['Joining items makes one row per item, so COUNT(*) counts items, not orders.', 'COUNT(DISTINCT o.id) counts orders at the right grain.'],
    sql: `SELECT c.name, COUNT(DISTINCT o.id) AS orders FROM customers c JOIN orders o ON o.customer_id = c.id JOIN order_items i ON i.order_id = o.id GROUP BY c.id, c.name` }
];
export const TASK_BY_ID = new Map(TASKS.map(t => [t.id, t]));
export const tasksFor = conceptId => TASKS.filter(t => t.c.includes(conceptId));

/* ------------------------------------------------------------------ running and checking */
let sqlite = null;
export async function openDb(load = () => import('/llm-from-zero/vendor/sqlite/sqlite3.mjs')) {
  if (!sqlite) {
    globalThis.sqlite3ApiConfig = { disable: { vfs: { opfs: true, 'opfs-vfs': true, 'opfs-wl': true, 'opfs-sahpool': true } } };
    const { default: init } = await load();
    sqlite = await init({ print: () => {}, printErr: () => {} });
  }
  const db = new sqlite.oo1.DB(':memory:');
  db.exec(SCHEMA);
  return db;
}
/** { cols, rows } for one SELECT, at most 200 rows. Throws SQLite's own message on an error. */
export function run(db, sql) {
  const q = String(sql || '').trim().replace(/;\s*$/, '');
  if (!q) throw new Error('Write a query first.');
  if (!/^\s*(with|select)\b/i.test(q)) throw new Error('Practice queries start with SELECT or WITH; the data stays as it is.');
  const cols = [], rows = [];
  db.exec({ sql: q, rowMode: 'array', columnNames: cols, callback: r => { if (rows.length < 200) rows.push(r); } });
  return { cols, rows };
}
const cell = v => v == null ? 'NULL' : typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : String(v);
/** Same rows as the reference? Returns { ok, why }. */
export function compare(got, want, ordered = false) {
  if (got.cols.length !== want.cols.length) return { ok: false, why: `Your result has ${got.cols.length} column${got.cols.length === 1 ? '' : 's'}; the task wants ${want.cols.length}.` };
  if (got.rows.length !== want.rows.length) return { ok: false, why: `Your result has ${got.rows.length} row${got.rows.length === 1 ? '' : 's'}; the right answer has ${want.rows.length}.` };
  const key = r => r.map(cell).join('␟');
  const a = got.rows.map(key), b = want.rows.map(key);
  if (ordered) { const i = a.findIndex((x, k) => x !== b[k]); return i < 0 ? { ok: true, why: '' } : { ok: false, why: `Row ${i + 1} differs (or the order is wrong: this task wants a specific order).` }; }
  const sa = [...a].sort(), sb = [...b].sort(), i = sa.findIndex((x, k) => x !== sb[k]);
  return i < 0 ? { ok: true, why: '' } : { ok: false, why: 'Same number of rows, but some values differ. Check the filter and the join.' };
}
