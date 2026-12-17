import type { Response } from "express";

export type Actor = { subjectId: string; roles: string[] };

export function actorOf(response: Response): Actor | undefined {
  const auth = response.locals.auth as { subjectId?: unknown; roles?: unknown } | undefined;
  if (typeof auth?.subjectId !== "string") return undefined;
  return {
    subjectId: auth.subjectId,
    roles: Array.isArray(auth.roles)
      ? auth.roles.filter((r): r is string => typeof r === "string")
      : [],
  };
}

export function authRequired(response: Response) {
  return response
    .status(401)
    .json({ error: { code: "AUTH_REQUIRED", message: "Sign in to continue." } });
}

export function invalidInput(response: Response, message = "Check the submitted information.") {
  return response.status(400).json({ error: { code: "INVALID_INPUT", message } });
}

export function notFound(response: Response, code: string, message: string) {
  return response.status(404).json({ error: { code, message } });
}

export function conflict(response: Response, code: string, message: string) {
  return response.status(409).json({ error: { code, message } });
}
