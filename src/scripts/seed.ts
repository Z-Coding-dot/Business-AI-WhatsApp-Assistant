import "dotenv/config";
import { closeDatabase, getDatabase } from "../config/database";
import { seedDemoBusiness } from "../database/seed";

try {
  const counts = seedDemoBusiness(getDatabase());
  console.log(
    `[db:seed] inserted businesses=${counts.businesses} products=${counts.products} faqs=${counts.faqs}`,
  );
  console.log("[db:seed] complete; existing records were left unchanged.");
} catch (error) {
  console.error(
    `[db:seed] failed: ${error instanceof Error ? error.message : "Unknown database error."}`,
  );
  process.exitCode = 1;
} finally {
  closeDatabase();
}
