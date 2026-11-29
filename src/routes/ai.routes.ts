import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { validateBody, validatedBody } from "../middleware";
import { AiServiceError, generateResponse, type AiErrorCode } from "../services/ai.service";

const router = Router();

const testRequestSchema = z
  .object({
    question: z.string().trim().min(1).max(2000),
  })
  .strict();

type TestRequest = z.infer<typeof testRequestSchema>;

const INVALID_BODY =
  "Invalid request body. Provide a non-empty 'question' string (max 2000 characters).";

function statusForAiError(code: AiErrorCode): number {
  switch (code) {
    case "INVALID_PROMPT":
      return 400;
    case "NOT_CONFIGURED":
    case "DISCOVERY_FAILED":
      return 503;
    case "EMPTY_RESPONSE":
    case "PROVIDER_ERROR":
      return 502;
  }
}

router.post(
  "/test",
  validateBody(testRequestSchema, INVALID_BODY),
  async (_req: Request, res: Response) => {
    const { question } = validatedBody<TestRequest>(res);

    try {
      const answer = await generateResponse(question);
      res.status(200).json({ success: true, answer });
    } catch (error) {
      if (error instanceof AiServiceError) {
        res.status(statusForAiError(error.code)).json({
          success: false,
          error: error.message,
        });
        return;
      }

      res.status(500).json({ success: false, error: "Internal server error." });
    }
  },
);

export default router;
