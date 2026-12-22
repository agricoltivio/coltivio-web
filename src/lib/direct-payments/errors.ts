// Thrown by the readers when a document can't be read. The UI translates the code (directPayments.errors.<code>).
export type DirectPaymentsErrorCode =
  | "slopeListUnreadable"
  | "cultureListUnreadable"
  | "statementNotRecognized"
  | "statementUnreadable"
  | "advancePaymentUnreadable"
  | "unsupportedProjection"
  | "invalidShapefile"
  | "unsupportedShapeType"
  | "shapefileRecordMismatch";

export class DirectPaymentsError extends Error {
  readonly code: DirectPaymentsErrorCode;
  readonly params: Record<string, string>;

  constructor(
    code: DirectPaymentsErrorCode,
    params: Record<string, string> = {},
  ) {
    super(code);
    this.name = "DirectPaymentsError";
    this.code = code;
    this.params = params;
  }
}
