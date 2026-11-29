import { getDatabase, type SqliteDatabase } from "../config/database";

export const DEMO_BUSINESS_ID = "demo-business";

const CREATED_AT = new Date().toISOString();

export interface SeedCounts {
  businesses: number;
  products: number;
  faqs: number;
}

/**
 * Inserts the single demo business with stable IDs. Re-running is a no-op:
 * ON CONFLICT DO NOTHING never duplicates or overwrites existing records.
 */
export function seedDemoBusiness(db: SqliteDatabase = getDatabase()): SeedCounts {
  const insertBusiness = db.prepare(
    `INSERT INTO businesses (id, name, description, status, created_at)
     VALUES (@id, @name, @description, @status, @created_at)
     ON CONFLICT(id) DO NOTHING`,
  );
  const insertProduct = db.prepare(
    `INSERT INTO products
       (id, business_id, name, description, price, currency, availability, created_at)
     VALUES
       (@id, @business_id, @name, @description, @price, @currency, @availability, @created_at)
     ON CONFLICT(id) DO NOTHING`,
  );
  const insertFaq = db.prepare(
    `INSERT INTO faqs (id, business_id, question, answer, created_at)
     VALUES (@id, @business_id, @question, @answer, @created_at)
     ON CONFLICT(id) DO NOTHING`,
  );

  const transaction = db.transaction((): SeedCounts => {
    const business = insertBusiness.run({
      id: DEMO_BUSINESS_ID,
      name: "Kabul Electronics",
      description: "Electronics and mobile phone shop.",
      status: "active",
      created_at: CREATED_AT,
    });

    const products = [
      {
        id: "demo-product-samsung-galaxy-s25",
        name: "Samsung Galaxy S25",
        description: "256GB smartphone.",
        price: 79900,
        currency: "USD",
        availability: "in_stock",
      },
      {
        id: "demo-product-iphone-17",
        name: "iPhone 17",
        description: "Smartphone.",
        price: 99900,
        currency: "USD",
        availability: "in_stock",
      },
      {
        id: "demo-product-airpods-pro",
        name: "AirPods Pro",
        description: "Wireless earbuds.",
        price: 24900,
        currency: "USD",
        availability: "out_of_stock",
      },
    ];

    let productChanges = 0;
    for (const product of products) {
      productChanges += insertProduct.run({
        ...product,
        business_id: DEMO_BUSINESS_ID,
        created_at: CREATED_AT,
      }).changes;
    }

    const faq = insertFaq.run({
      id: "demo-faq-opening-hours",
      business_id: DEMO_BUSINESS_ID,
      question: "What are your opening hours?",
      answer: "We are open from 9 AM to 6 PM.",
      created_at: CREATED_AT,
    });

    return {
      businesses: business.changes,
      products: productChanges,
      faqs: faq.changes,
    };
  });

  return transaction();
}
