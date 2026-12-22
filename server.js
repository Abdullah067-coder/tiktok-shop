const express = require("express"),
  sqlite3 = require("sqlite3").verbose(),
  bcrypt = require("bcryptjs"),
  jwt = require("jsonwebtoken"),
  multer = require("multer"),
  cors = require("cors"),
  path = require("path"),
  fs = require("fs");
const app = express();
const SECRET = "tiktok-secret-123";
app.use(cors());
app.use(express.json());
app.use(express.static("public"));
app.use("/uploads", express.static("uploads"));
if (!fs.existsSync("uploads")) fs.mkdirSync("uploads");
const upload = multer({ dest: "uploads/" });
const db = new sqlite3.Database("shop.db");
db.serialize(() => {
  db.run(
    `CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, email TEXT UNIQUE, password TEXT, role TEXT DEFAULT 'user', approved INTEGER DEFAULT 0, level INTEGER DEFAULT 1, balance REAL DEFAULT 0, sales REAL DEFAULT 0, profit REAL DEFAULT 0, investment REAL DEFAULT 0, id_front TEXT, id_back TEXT)`,
  );
  db.run(
    `CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, description TEXT, price REAL, profit REAL, image TEXT, status TEXT DEFAULT 'pending', created_by INTEGER)`,
  );
  db.run(
    `CREATE TABLE IF NOT EXISTS distributed(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, product_id INTEGER, status TEXT DEFAULT 'active', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`,
  );
  db.run(
    `CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, product_id INTEGER, status TEXT DEFAULT 'pending', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`,
  );
  db.run(
    `CREATE TABLE IF NOT EXISTS transactions(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, type TEXT, amount REAL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`,
  );
  db.run(
    `CREATE TABLE IF NOT EXISTS withdrawals(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, amount REAL, method TEXT, status TEXT DEFAULT 'pending', created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`,
  );
  db.run(
    `CREATE TABLE IF NOT EXISTS savings(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, amount REAL, months INTEGER, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`,
  );
  db.run(
    `CREATE TABLE IF NOT EXISTS notifications(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, message TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`,
  );
  db.run(
    `CREATE TABLE IF NOT EXISTS reviews(id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER, user_id INTEGER, rating INTEGER, comment TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)`,
  );
});
const auth = (req, res, next) => {
  let t = req.headers.authorization?.split(" ")[1];
  if (!t) return res.status(401).json({ error: "No token" });
  jwt.verify(t, SECRET, (e, d) => {
    if (e) return res.status(401).json({ error: "Invalid" });
    req.user = d;
    next();
  });
};
const admin = (req, res, next) => {
  if (req.user.role !== "admin")
    return res.status(403).json({ error: "Admin only" });
  next();
};
app.post(
  "/api/register",
  upload.fields([{ name: "id_front" }, { name: "id_back" }]),
  async (req, res) => {
    try {
      let h = await bcrypt.hash(req.body.password, 10);
      db.run(
        `INSERT INTO users(username,email,password,id_front,id_back) VALUES(?,?,?,?,?)`,
        [
          req.body.username,
          req.body.email,
          h,
          req.files?.id_front?.[0]?.filename || "",
          req.files?.id_back?.[0]?.filename || "",
        ],
        function (e) {
          if (e) return res.json({ error: "User exists" });
          res.json({ success: true, message: "Wait for approval" });
        },
      );
    } catch (e) {
      res.json({ error: e.message });
    }
  },
);
app.post("/api/login", (req, res) => {
  db.get(
    `SELECT * FROM users WHERE email=?`,
    [req.body.email],
    async (e, u) => {
      if (!u) return res.json({ error: "User not found" });
      if (!(await bcrypt.compare(req.body.password, u.password)))
        return res.json({ error: "Wrong password" });
      if (!u.approved) return res.json({ error: "Wait for approval" });
      let token = jwt.sign(
        { id: u.id, role: u.role, username: u.username },
        SECRET,
      );
      res.json({ token, role: u.role, username: u.username, id: u.id });
    },
  );
});
app.get("/api/products", (req, res) => {
  db.all(`SELECT * FROM products WHERE status='approved'`, (e, r) =>
    res.json(r || []),
  );
});
app.get("/api/my-products", auth, (req, res) => {
  db.all(
    `SELECT d.*, p.title,p.price,p.profit,p.image FROM distributed d JOIN products p ON d.product_id=p.id WHERE d.user_id=?`,
    [req.user.id],
    (e, r) => res.json(r || []),
  );
});
app.post("/api/distribute/:id", auth, (req, res) => {
  db.run(
    `INSERT INTO distributed(user_id,product_id) VALUES(?,?)`,
    [req.user.id, req.params.id],
    () => {
      db.run(`INSERT INTO notifications(user_id,message) VALUES(?,?)`, [
        req.user.id,
        "Product Distributed Successfully",
      ]);
      res.json({ success: true });
    },
  );
});
app.get("/api/orders", auth, (req, res) => {
  let q =
    req.user.role === "admin"
      ? `SELECT * FROM orders`
      : `SELECT * FROM orders WHERE user_id=${req.user.id}`;
  db.all(q, (e, r) => res.json(r || []));
});
app.get("/api/wallet", auth, (req, res) => {
  db.get(`SELECT * FROM users WHERE id=?`, [req.user.id], (e, u) => {
    db.all(
      `SELECT * FROM transactions WHERE user_id=? ORDER BY id DESC`,
      [req.user.id],
      (e2, t) =>
        res.json({
          balance: u.balance,
          sales: u.sales,
          profit: u.profit,
          investment: u.investment,
          transactions: t || [],
        }),
    );
  });
});
app.post("/api/withdraw", auth, (req, res) => {
  db.run(
    `INSERT INTO withdrawals(user_id,amount,method) VALUES(?,?,?)`,
    [req.user.id, req.body.amount, req.body.method],
    () => {
      db.run(`INSERT INTO transactions(user_id,type,amount) VALUES(?,?,?)`, [
        req.user.id,
        "Withdrawal",
        req.body.amount,
      ]);
      res.json({ success: true });
    },
  );
});
app.post("/api/savings", auth, (req, res) => {
  db.run(
    `INSERT INTO savings(user_id,amount,months) VALUES(?,?,?)`,
    [req.user.id, req.body.amount, req.body.months],
    () => res.json({ success: true }),
  );
});
app.get("/api/notifications", auth, (req, res) => {
  db.all(
    `SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 20`,
    [req.user.id],
    (e, r) => res.json(r || []),
  );
});
app.post("/api/reviews", auth, (req, res) => {
  db.run(
    `INSERT INTO reviews(product_id,user_id,rating,comment) VALUES(?,?,?,?)`,
    [req.body.product_id, req.user.id, req.body.rating, req.body.comment],
    () => res.json({ success: true }),
  );
});
app.get("/api/reviews/:pid", (req, res) => {
  db.all(`SELECT * FROM reviews WHERE product_id=?`, [req.params.pid], (e, r) =>
    res.json(r || []),
  );
});
// ADMIN
app.get("/api/admin/users", auth, admin, (req, res) => {
  db.all(
    `SELECT id,username,email,approved,level,balance,sales,profit,investment,id_front,id_back FROM users`,
    (e, r) => res.json(r || []),
  );
});
app.post("/api/admin/approve/:id", auth, admin, (req, res) => {
  db.run(`UPDATE users SET approved=1 WHERE id=?`, [req.params.id], () =>
    res.json({ success: true }),
  );
});
app.post("/api/admin/reject/:id", auth, admin, (req, res) => {
  db.run(`DELETE FROM users WHERE id=?`, [req.params.id], () =>
    res.json({ success: true }),
  );
});
app.post("/api/admin/product", auth, admin, (req, res) => {
  db.run(
    `INSERT INTO products(title,description,price,profit,image,status) VALUES(?,?,?,?,?,'approved')`,
    [
      req.body.title,
      req.body.description,
      req.body.price,
      req.body.profit,
      req.body.image,
    ],
    () => res.json({ success: true }),
  );
});
app.put("/api/admin/product/:id", auth, admin, (req, res) => {
  db.run(
    `UPDATE products SET title=?,price=?,profit=? WHERE id=?`,
    [req.body.title, req.body.price, req.body.profit, req.params.id],
    () => res.json({ success: true }),
  );
});
app.delete("/api/admin/product/:id", auth, admin, (req, res) => {
  db.run(`DELETE FROM products WHERE id=?`, [req.params.id], () =>
    res.json({ success: true }),
  );
});
app.post("/api/admin/order", auth, admin, (req, res) => {
  db.run(
    `INSERT INTO orders(user_id,product_id) VALUES(?,?)`,
    [req.body.user_id, req.body.product_id],
    () => res.json({ success: true }),
  );
});
app.post("/api/admin/order-status", auth, admin, (req, res) => {
  db.run(
    `UPDATE orders SET status=? WHERE id=?`,
    [req.body.status, req.body.id],
    () => res.json({ success: true }),
  );
});
app.post("/api/admin/wallet", auth, admin, (req, res) => {
  db.run(
    `UPDATE users SET balance=?,sales=?,profit=?,investment=? WHERE id=?`,
    [
      req.body.total_balance,
      req.body.sales,
      req.body.profit,
      req.body.investment,
      req.body.user_id,
    ],
    () => {
      db.run(`INSERT INTO transactions(user_id,type,amount) VALUES(?,?,?)`, [
        req.body.user_id,
        "Deposit",
        req.body.total_balance,
      ]);
      res.json({ success: true });
    },
  );
});
app.post("/api/admin/level", auth, admin, (req, res) => {
  db.run(
    `UPDATE users SET level=? WHERE id=?`,
    [req.body.level, req.body.user_id],
    () => res.json({ success: true }),
  );
});
app.listen(3000, () => console.log("Running on http://localhost:3000"));
