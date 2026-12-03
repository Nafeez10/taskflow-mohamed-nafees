import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { type ZodError, type ZodType, type ZodTypeDef } from 'zod';
import { ValidationError, type FieldErrors } from '../errors/app-error.js';

export interface RequestValidationSchemas {
  body?: ZodType<unknown, ZodTypeDef, unknown>;
  params?: ZodType<unknown, ZodTypeDef, unknown>;
  query?: ZodType<unknown, ZodTypeDef, unknown>;
}

export function formatZodFieldErrors(error: ZodError): FieldErrors {
  const fields: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : 'root';
    if (!fields[key]) {
      fields[key] = issue.message;
    }
  }
  return fields;
}

export function parseWithSchema<T>(
  schema: ZodType<T, ZodTypeDef, unknown>,
  input: unknown,
): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ValidationError(formatZodFieldErrors(result.error));
  }
  return result.data;
}

export function validateRequest(schemas: RequestValidationSchemas): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const fields: FieldErrors = {};

    if (schemas.params) {
      const parsed = schemas.params.safeParse(req.params);
      if (!parsed.success) {
        Object.assign(fields, formatZodFieldErrors(parsed.error));
      }
    }

    if (schemas.query) {
      const parsed = schemas.query.safeParse(req.query);
      if (!parsed.success) {
        Object.assign(fields, formatZodFieldErrors(parsed.error));
      }
    }

    if (schemas.body) {
      const parsed = schemas.body.safeParse(req.body);
      if (!parsed.success) {
        Object.assign(fields, formatZodFieldErrors(parsed.error));
      } else {
        req.body = parsed.data;
      }
    }

    if (Object.keys(fields).length > 0) {
      next(new ValidationError(fields));
      return;
    }

    next();
  };
}
