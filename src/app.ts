import express, { type Express } from "express";
import { errorHandler, notFoundHandler } from "./middleware";
import aiRoutes from "./routes/ai.routes";
import knowledgeRoutes from "./routes/knowledge.routes";

const app: Express = express();

app.use(express.json({ limit: "32kb" }));
app.use(express.urlencoded({ extended: false, limit: "32kb" }));

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

app.use("/api/ai", aiRoutes);
app.use("/api/knowledge", knowledgeRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
