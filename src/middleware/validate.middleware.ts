import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { z } from "zod";

const VALIDATED_BODY = "__validatedBody";

/** Validates and narrows a request body once, before the route handler runs. */
export function validateBody<Output>(
  schema: z.ZodType<Output>,
  errorMessage: string,
): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      res.status(400).json({ success: false, error: errorMessage });
      return;
    }

    res.locals[VALIDATED_BODY] = result.data;
    next();
  };
}

/** Reads the parsed body produced by validateBody. */
export function validatedBody<Output>(res: Response): Output {
  return res.locals[VALIDATED_BODY] as Output;
}
