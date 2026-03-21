function stripHtmlTags(input) {
  if (typeof input !== "string") return input;
  // Remove any HTML tags. This is a lightweight sanitizer for text fields.
  return input.replace(/<[^>]*>/g, "");
}

function sanitizeText(input, { maxLen = 200 } = {}) {
  const cleaned = stripHtmlTags(input);
  const trimmed = typeof cleaned === "string" ? cleaned.trim() : cleaned;
  if (typeof trimmed === "string" && trimmed.length > maxLen) return trimmed.slice(0, maxLen);
  return trimmed;
}

function normalizePhone(input) {
  if (typeof input !== "string") return input;
  // Keep leading '+' if present; remove other non-digits.
  const s = input.trim();
  const hasPlus = s.startsWith("+");
  const digits = s.replace(/[^0-9]/g, "");
  if (!digits) return s;
  return hasPlus ? `+${digits}` : digits;
}

module.exports = { sanitizeText, normalizePhone };

