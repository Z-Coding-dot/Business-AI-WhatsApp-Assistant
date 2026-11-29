const { copyFileSync, mkdirSync } = require("node:fs");
const { dirname, resolve } = require("node:path");

const assets = [
  [
    resolve(__dirname, "../src/database/schema.sql"),
    resolve(__dirname, "../dist/database/schema.sql"),
  ],
];

for (const [from, to] of assets) {
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
  console.log(`[build] copied ${from} -> ${to}`);
}
