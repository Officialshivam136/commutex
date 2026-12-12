export interface FieldError {
  field: string;
  message: string;
}

/** An error the client is meant to see. Clients branch on `code`, never on the message. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: FieldError[] = [],
  ) {
    super(message);
  }
}

export const invalid = (fields: FieldError[]) =>
  new AppError(400, 'VALIDATION_FAILED', 'Some fields need attention.', fields);
export const fieldError = (field: string, message: string) => invalid([{ field, message }]);
export const notFound = (what = 'Not found') => new AppError(404, 'NOT_FOUND', what);
export const conflict = (code: string, message: string, fields: FieldError[] = []) =>
  new AppError(409, code, message, fields);
export const forbidden = (code: string, message: string) => new AppError(403, code, message);
