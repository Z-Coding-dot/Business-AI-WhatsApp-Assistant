import type { RequestHandler } from "express";

/** Final JSON fallback for unmatched routes. */
export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ success: false, error: "Endpoint not found." });
};
