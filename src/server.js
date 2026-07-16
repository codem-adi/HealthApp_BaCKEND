import "dotenv/config";
import { createApp } from "./app.js";
import { connectDB } from "./config/db.js";
import { ensureDevUser } from "./middleware/devAuth.js";

const PORT = process.env.PORT || 3000;

async function main() {
  await connectDB();
  await ensureDevUser();

  const app = createApp();
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[server] FitAI backend listening on http://0.0.0.0:${PORT}`);
    console.log(`[server] NODE_ENV=${process.env.NODE_ENV || "development"}`);
  });
}

main().catch((err) => {
  console.error("[server] failed to start:", err);
  process.exit(1);
});
