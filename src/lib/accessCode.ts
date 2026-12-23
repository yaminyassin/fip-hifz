// Without the characters that are easily mistaken for another: 0, 1, i, l, o.
const ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
const LENGTH = 12;

/** 12 characters are about 59 bits: too many to guess, few enough to type once. */
export function generateAccessCode(): string {
  // Bytes above the last whole multiple are skipped, otherwise the first
  // characters of the alphabet would come up more often.
  const limit = 256 - (256 % ALPHABET.length);
  let code = "";
  while (code.length < LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(LENGTH))) {
      if (byte < limit && code.length < LENGTH) code += ALPHABET[byte % ALPHABET.length];
    }
  }
  return code;
}

/** `k7mqx2tp9rwd` is read out and written down as `k7mq-x2tp-9rwd`. */
export function formatAccessCode(code: string): string {
  return code.match(/.{1,4}/g)?.join("-") ?? "";
}

export function normaliseAccessCode(typed: string): string {
  return typed.toLowerCase().replace(/[^a-z0-9]/g, "");
}
