const sqlite3 = require("sqlite3").verbose(),
  bcrypt = require("bcryptjs");
const db = new sqlite3.Database("shop.db");
(async () => {
  let h = await bcrypt.hash("123456", 10);
  db.run(
    `INSERT OR REPLACE INTO users(id,username,email,password,role,approved) VALUES(1,'ROCKYBHAI','admin@shop.com',?,'admin',1)`,
    [h],
    () => {
      console.log("Admin: admin@shop.com / 123456");
      process.exit();
    },
  );
})();
