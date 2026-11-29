import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { getDefaultBusinessId } from "../config/business";
import { validateBody, validatedBody } from "../middleware";
import { AiServiceError, type AiErrorCode } from "../services/ai.service";
import { answerCustomerQuestion } from "../services/answer.service";
import { createEscalation, normalizeRequestId } from "../services/escalation.service";
import { notifyEscalation } from "../services/notification.service";

const router = Router();

const answerRequestSchema = z
  .object({
    question: z.string().trim().min(1).max(2000),
    customerIdentifier: z.string().trim().min(1).max(200).optional(),
    requestId: z.string().trim().regex(/^[A-Za-z0-9_-]{1,128}$/).optional(),
  })
  .strict();

type AnswerRequest = z.infer<typeof answerRequestSchema>;

const INVALID_BODY =
  "Invalid request body. Provide a non-empty 'question' string (max 2000 characters), and optional 'customerIdentifier' and 'requestId' strings.";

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

/** Escalation and delivery are best-effort; they cannot alter the customer response. */
async function recordEscalation(input: {
  businessId: string;
  question: string;
  customerIdentifier?: string;
  requestId?: string;
}): Promise<void> {
  try {
    const escalation = createEscalation(input);
    await notifyEscalation(escalation);
  } catch (error) {
    console.error(
      `[escalation] failed to record: ${error instanceof Error ? error.message : "Unknown error"}`,
    );
  }
}

router.post(
  "/answer",
  validateBody(answerRequestSchema, INVALID_BODY),
  async (req: Request, res: Response) => {
    const { question, customerIdentifier, requestId } = validatedBody<AnswerRequest>(res);
    const businessId = getDefaultBusinessId();

    try {
      const result = await answerCustomerQuestion(question, businessId);

      if (result.needsOwner) {
        await recordEscalation({
          businessId,
          question,
          customerIdentifier,
          requestId: requestId ?? normalizeRequestId(req.header("x-request-id")),
        });
      }

      res.status(200).json({ success: true, ...result });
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
