import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { before, test } from "node:test";

import app from "../src/app";
import { createDatabase, type SqliteDatabase } from "../src/database/database";
import { DEMO_BUSINESS_ID, seedDemoBusiness } from "../src/database/seed";
import { answerCustomerQuestion, type TextGenerator } from "../src/services/answer.service";
import { buildKnowledgeContext } from "../src/services/knowledge.service";

let db: SqliteDatabase;

before(() => {
  db = createDatabase(":memory:");
  seedDemoBusiness(db);
});

function capturingGenerator(calls: string[]): TextGenerator {
  return async (prompt) => {
    calls.push(prompt);
    return "Grounded test answer.";
  };
}

function forbiddenGenerator(): TextGenerator {
  return async () => {
    throw new Error("AI provider must not be called without sufficient evidence");
  };
}

test("seed is idempotent and uses a transaction", () => {
  const fresh = createDatabase(":memory:");

  const first = seedDemoBusiness(fresh);
  assert.deepEqual(first, { businesses: 1, products: 3, faqs: 1 });

  const second = seedDemoBusiness(fresh);
  assert.deepEqual(second, { businesses: 0, products: 0, faqs: 0 });

  assert.equal(fresh.prepare("SELECT COUNT(*) AS n FROM businesses").get()?.n, 1);
  assert.equal(fresh.prepare("SELECT COUNT(*) AS n FROM products").get()?.n, 3);
  assert.equal(fresh.prepare("SELECT COUNT(*) AS n FROM faqs").get()?.n, 1);
  fresh.close();
});

test("foreign keys are enforced", () => {
  assert.throws(() =>
    db.prepare(
      `INSERT INTO products
         (id, business_id, name, description, price, currency, availability, created_at)
       VALUES ('orphan', 'missing-business', 'Orphan', 'x', 1, 'USD', 'in_stock', 'now')`,
    ).run(),
  );
});

test("knowledge for one business never includes another business's data", () => {
  db.prepare(
    `INSERT INTO businesses (id, name, description, status, created_at)
     VALUES ('other-business', 'Other Shop', 'Other shop.', 'active', 'now')`,
  ).run();
  db.prepare(
    `INSERT INTO products
       (id, business_id, name, description, price, currency, availability, created_at)
     VALUES ('other-product', 'other-business', 'Secret Product', 'Not yours', 1, 'USD', 'in_stock', 'now')`,
  ).run();

  const demo = buildKnowledgeContext("How much is Secret Product?", DEMO_BUSINESS_ID, db);
  assert.equal(demo.supported, false);
  assert.equal(demo.evidence.length, 0);

  const other = buildKnowledgeContext("How much is Samsung Galaxy S25?", "other-business", db);
  assert.equal(other.supported, false);
  assert.ok(!other.evidence.some((record) => record.id.includes("samsung")));
});

const supportedCases = [
  {
    name: "Samsung Galaxy S25 price",
    question: "How much is Samsung Galaxy S25?",
    expectedFact: "79900 USD cents",
  },
  {
    name: "iPhone 17 price",
    question: "How much is iPhone 17?",
    expectedFact: "99900 USD cents",
  },
  {
    name: "AirPods Pro availability",
    question: "Are AirPods Pro available?",
    expectedFact: "out_of_stock",
  },
  {
    name: "opening hours",
    question: "What are your opening hours?",
    expectedFact: "We are open from 9 AM to 6 PM.",
  },
];

for (const { name, question, expectedFact } of supportedCases) {
  test(`supported: ${name}`, async () => {
    const calls: string[] = [];
    const result = await answerCustomerQuestion(question, DEMO_BUSINESS_ID, {
      db,
      generate: capturingGenerator(calls),
    });

    assert.deepEqual(result, {
      status: "answered",
      answer: "Grounded test answer.",
      needsOwner: false,
    });
    assert.equal(calls.length, 1);
    assert.ok(calls[0].includes(expectedFact), `prompt must contain retrieved fact: ${expectedFact}`);
    assert.ok(calls[0].includes(question));
  });
}

const unsupportedCases = [
  { name: "unknown delivery policy", question: "What is your delivery policy?" },
  { name: "completely unrelated question", question: "What is the capital of France?" },
];

for (const { name, question } of unsupportedCases) {
  test(`unsupported: ${name}`, async () => {
    const result = await answerCustomerQuestion(question, DEMO_BUSINESS_ID, {
      db,
      generate: forbiddenGenerator(),
    });

    assert.deepEqual(result, {
      status: "needs_owner",
      answer: "The business owner will help you with this question.",
      needsOwner: true,
    });
  });
}

test("API rejects a missing question before any database or AI work", async () => {
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const port = (server.address() as AddressInfo).port;

  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/knowledge/answer`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });

    assert.equal(response.status, 400);
    const body = (await response.json()) as { success: boolean };
    assert.equal(body.success, false);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
