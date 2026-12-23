const INTERNAL = /Cannot read|is not a function|is not defined|Unexpected token|ECONN|ENOENT|EACCES|TypeError|ReferenceError|SyntaxError/i;

export function publicError(error: unknown, fallback: string): string {
  if (!(error instanceof Error)) return fallback;
  const message = error.message.trim();
  if (!message || INTERNAL.test(message)) return fallback;
  return message;
}
