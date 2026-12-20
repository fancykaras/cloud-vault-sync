// The retry policy must not depend on the language of a user-facing message.
export class NonRetryableError extends Error {}
