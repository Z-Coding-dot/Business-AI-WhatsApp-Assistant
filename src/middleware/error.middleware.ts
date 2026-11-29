import type { ErrorRequestHandler } from "express";

function statusOf(error: unknown): number {
  if (typeof error !== "object" || error === null || !("status" in error)) {
    return 500;
  }

  return typeof error.status === "number" ? error.status : 500;
}

/** Keeps error responses JSON-only and free of stack traces or request details. */
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  const status = statusOf(err);

  const message =
    status === 413
      ? "Request body is too large."
      : status >= 500
        ? "Internal server error."
        : "Invalid request.";

  if (res.headersSent) {
    return;
  }

  res.status(status).json({ success: false, error: message });
};
