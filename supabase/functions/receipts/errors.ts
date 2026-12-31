/** A problem worth telling the person about, with a code the app can act on. */
export class ReceiptError extends Error {
  constructor(
    public code: 'not_configured' | 'daily_limit' | 'unreadable' | 'bad_request' | 'unavailable' | 'signed_out',
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
