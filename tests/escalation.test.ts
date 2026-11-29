import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { unlinkSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { after, beforeEach, test } from "node:test";

import app from "../src/app";
import {
  closeDatabase,
  createDatabase,
  getDatabase,
  type SqliteDatabase,
} from "../src/config/database";
import {
  findEscalationById,
  markEscalationNotification,
} from "../src/database/repositories";
import { DEMO_BUSINESS_ID, seedDemoBusiness } from "../src/database/seed";
import {
  answerCustomerQuestion,
  OWNER_ASSISTANCE_MESSAGE,
} from "../src/services/answer.service";
import {
  createEscalation,
  listBusinessEscalations,
  markEscalationResolved,
} from "../src/services/escalation.service";
import { notifyEscalation } from "../src/services/notification.service";
import { TelegramNotificationProvider } from "../src/services/telegram.provider";

const FAKE_TOKEN = "123456:TEST-FAKE-TOKEN-DO-NOT-USE";
const OWNER_CHAT_ID = "777000";
const createdAt = "2026-01-01T00:00:00.000Z";

const savedEnv = {
  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
  TELEGRAM_OWNER_CHAT_ID: process.env.TELEGRAM_OWNER_CHAT_ID,
  DATABASE_PATH: process.env.DATABASE_PATH,
};

beforeEach(() => {
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.TELEGRAM_OWNER_CHAT_ID;
});

after(() => {
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

function freshDb(): SqliteDatabase {
  const db = createDatabase(":memory:");
  seedDemoBusiness(db);
  return db;
}

interface FetchCall {
  url: string;
  init?: RequestInit;
}

function fakeFetch(status: number): { impl: typeof fetch; calls: FetchCall[] } {
  const calls: FetchCall[] = [];
  const impl: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), init });
    return new Response(JSON.stringify({ ok: status < 400 }), { status });
  };
  return { impl, calls };
}

const throwingFetch: typeof fetch = async () => {
  throw new Error("simulated network failure");
};

function telegramProvider(fetchImpl?: typeof fetch): TelegramNotificationProvider {
  return new TelegramNotificationProvider({
    botToken: FAKE_TOKEN,
    ownerChatId: OWNER_CHAT_ID,
    fetchImpl,
  });
}

test("needs_owner answer creates one escalation and repeated request ids do not duplicate it", async () => {
  const db = freshDb();

  try {
    const question = "What is your delivery policy?";
    const answer = await answerCustomerQuestion(question, DEMO_BUSINESS_ID, {
      db,
      generate: async () => {
        throw new Error("Gemini must not be called without evidence");
      },
    });

    assert.equal(answer.needsOwner, true);

    const input = {
      businessId: DEMO_BUSINESS_ID,
      question,
      customerIdentifier: "  customer-7  ",
      requestId: "msg-1",
      now: () => createdAt,
    };

    const first = createEscalation(input, db);
    const second = createEscalation(input, db);

    assert.equal(first.id, second.id);
    assert.deepEqual(first, second);
    assert.equal(first.status, "pending");
    assert.equal(first.notification_status, "pending");
    assert.equal(first.customer_identifier, "customer-7");
    assert.equal(first.question, question);
    assert.equal(first.created_at, createdAt);
    assert.equal(listBusinessEscalations(DEMO_BUSINESS_ID, db).length, 1);
  } finally {
    db.close();
  }
});

test("different request ids create separate escalations", () => {
  const db = freshDb();

  try {
    const first = createEscalation(
      { businessId: DEMO_BUSINESS_ID, question: "Question one", requestId: "a", now: () => createdAt },
      db,
    );
    const second = createEscalation(
      { businessId: DEMO_BUSINESS_ID, question: "Question two", requestId: "b", now: () => createdAt },
      db,
    );

    assert.notEqual(first.id, second.id);
    assert.equal(listBusinessEscalations(DEMO_BUSINESS_ID, db).length, 2);
  } finally {
    db.close();
  }
});

test("successful notification marks sent and sends the required facts", async () => {
  const db = freshDb();

  try {
    const { impl, calls } = fakeFetch(200);
    const escalation = createEscalation(
      {
        businessId: DEMO_BUSINESS_ID,
        question: "What is your delivery policy?",
        customerIdentifier: "customer-7",
        requestId: "notify-ok",
        now: () => createdAt,
      },
      db,
    );

    const outcome = await notifyEscalation(escalation, {
      db,
      provider: telegramProvider(impl),
      now: () => createdAt,
    });

    assert.deepEqual(outcome, { status: "sent" });
    assert.equal(calls.length, 1);
    assert.ok(calls[0].url.startsWith("https://api.telegram.org/bot"));

    const payload = JSON.parse(String(calls[0].init?.body)) as {
      chat_id: string;
      text: string;
    };

    assert.equal(payload.chat_id, OWNER_CHAT_ID);
    for (const expected of [
      escalation.id,
      "Kabul Electronics",
      "customer-7",
      escalation.question,
      escalation.created_at,
    ]) {
      assert.ok(payload.text.includes(expected), `message must contain: ${expected}`);
    }

    const stored = findEscalationById(db, escalation.id, DEMO_BUSINESS_ID);
    assert.equal(stored?.notification_status, "sent");
    assert.equal(stored?.notified_at, createdAt);
    assert.equal(stored?.status, "pending");
    assert.ok(!JSON.stringify(outcome).includes(FAKE_TOKEN));
  } finally {
    db.close();
  }
});

test("notification failure preserves the escalation record", async () => {
  const db = freshDb();

  try {
    const question = "What is your delivery policy?";
    const httpFailure = createEscalation(
      { businessId: DEMO_BUSINESS_ID, question, requestId: "notify-http-fail", now: () => createdAt },
      db,
    );
    const httpOutcome = await notifyEscalation(httpFailure, {
      db,
      provider: telegramProvider(fakeFetch(500).impl),
    });

    assert.equal(httpOutcome.status, "failed");
    assert.match(httpOutcome.error ?? "", /500/);

    const storedHttp = findEscalationById(db, httpFailure.id, DEMO_BUSINESS_ID);
    assert.ok(storedHttp);
    assert.equal(storedHttp.question, question);
    assert.equal(storedHttp.status, "pending");
    assert.equal(storedHttp.notification_status, "failed");
    assert.equal(storedHttp.notified_at, null);

    const networkFailure = createEscalation(
      { businessId: DEMO_BUSINESS_ID, question, requestId: "notify-network-fail", now: () => createdAt },
      db,
    );
    const networkOutcome = await notifyEscalation(networkFailure, {
      db,
      provider: telegramProvider(throwingFetch),
    });

    assert.equal(networkOutcome.status, "failed");
    assert.equal(
      findEscalationById(db, networkFailure.id, DEMO_BUSINESS_ID)?.notification_status,
      "failed",
    );
    assert.equal(listBusinessEscalations(DEMO_BUSINESS_ID, db).length, 2);
  } finally {
    db.close();
  }
});

test("missing Telegram configuration fails safely without calling the API", async () => {
  const db = freshDb();

  try {
    const { impl, calls } = fakeFetch(200);
    const escalation = createEscalation(
      {
        businessId: DEMO_BUSINESS_ID,
        question: "What is your delivery policy?",
        requestId: "notify-unconfigured",
        now: () => createdAt,
      },
      db,
    );

    const outcome = await notifyEscalation(escalation, {
      db,
      provider: new TelegramNotificationProvider({ fetchImpl: impl }),
    });

    assert.equal(outcome.status, "failed");
    assert.match(outcome.error ?? "", /TELEGRAM_BOT_TOKEN/);
    assert.equal(calls.length, 0);
    assert.equal(
      findEscalationById(db, escalation.id, DEMO_BUSINESS_ID)?.notification_status,
      "failed",
    );

    process.env.TELEGRAM_BOT_TOKEN = FAKE_TOKEN;
    process.env.TELEGRAM_OWNER_CHAT_ID = "not-a-number";
    const badChat = await notifyEscalation(escalation, {
      db,
      provider: new TelegramNotificationProvider({ fetchImpl: impl }),
    });

    assert.equal(badChat.status, "failed");
    assert.match(badChat.error ?? "", /invalid/i);
    assert.equal(calls.length, 0);
  } finally {
    db.close();
  }
});

test("escalations are isolated by business id", async () => {
  const db = freshDb();

  try {
    db.prepare(
      `INSERT INTO businesses (id, name, description, status, created_at)
       VALUES ('other-business', 'Other Shop', 'Other shop.', 'active', ?)`,
    ).run(createdAt);

    const demo = createEscalation(
      { businessId: DEMO_BUSINESS_ID, question: "Demo question", requestId: "iso-1", now: () => createdAt },
      db,
    );
    const other = createEscalation(
      { businessId: "other-business", question: "Other question", requestId: "iso-1", now: () => createdAt },
      db,
    );

    assert.notEqual(demo.id, other.id);
    assert.deepEqual(
      listBusinessEscalations(DEMO_BUSINESS_ID, db).map((row) => row.question),
      ["Demo question"],
    );
    assert.deepEqual(
      listBusinessEscalations("other-business", db).map((row) => row.question),
      ["Other question"],
    );

    assert.equal(
      markEscalationNotification(db, demo.id, "other-business", "sent", createdAt),
      false,
    );
    assert.equal(
      findEscalationById(db, demo.id, DEMO_BUSINESS_ID)?.notification_status,
      "pending",
    );
    assert.equal(markEscalationResolved(demo.id, "other-business", db), false);
    assert.equal(markEscalationResolved(demo.id, DEMO_BUSINESS_ID, db), true);
    assert.equal(findEscalationById(db, demo.id, DEMO_BUSINESS_ID)?.status, "resolved");

    const { impl, calls } = fakeFetch(200);
    await notifyEscalation(other, { db, provider: telegramProvider(impl) });
    const payload = JSON.parse(String(calls[0].init?.body)) as { text: string };
    assert.ok(payload.text.includes("Other Shop"));
    assert.ok(!payload.text.includes("Kabul Electronics"));
  } finally {
    db.close();
  }
});

test("supported answers do not create escalations", async () => {
  const db = freshDb();

  try {
    await answerCustomerQuestion("How much is Samsung Galaxy S25?", DEMO_BUSINESS_ID, {
      db,
      generate: async () => "Grounded answer.",
    });

    assert.equal(listBusinessEscalations(DEMO_BUSINESS_ID, db).length, 0);
  } finally {
    db.close();
  }
});

test("unsupported API answer keeps its response shape and stores an escalation", async () => {
  const tempPath = resolve(tmpdir(), `escalation-api-${randomUUID()}.db`);
  const savedPath = process.env.DATABASE_PATH;
  process.env.DATABASE_PATH = tempPath;

  const server = app.listen(0);
  await new Promise<void>((done) => server.once("listening", done));
  const port = (server.address() as AddressInfo).port;

  try {
    const db = getDatabase();
    seedDemoBusiness(db);

    const requestBody = JSON.stringify({
      question: "What is your delivery policy?",
      customerIdentifier: "customer-api",
      requestId: "api-1",
    });

    const post = () =>
      fetch(`http://127.0.0.1:${port}/api/knowledge/answer`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: requestBody,
      });

    const response = await post();
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      success: true,
      status: "needs_owner",
      answer: OWNER_ASSISTANCE_MESSAGE,
      needsOwner: true,
    });

    const rows = listBusinessEscalations(DEMO_BUSINESS_ID, db);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].customer_identifier, "customer-api");
    assert.equal(rows[0].status, "pending");
    assert.equal(rows[0].notification_status, "failed");

    await post();
    assert.equal(listBusinessEscalations(DEMO_BUSINESS_ID, db).length, 1);
  } finally {
    await new Promise<void>((done, reject) => {
      server.close((error) => (error ? reject(error) : done()));
    });
    closeDatabase();

    if (savedPath === undefined) {
      delete process.env.DATABASE_PATH;
    } else {
      process.env.DATABASE_PATH = savedPath;
    }

    for (const suffix of ["", "-journal", "-wal", "-shm"]) {
      try {
        unlinkSync(`${tempPath}${suffix}`);
      } catch {
        // Nothing to clean up for this suffix.
      }
    }
  }
});
