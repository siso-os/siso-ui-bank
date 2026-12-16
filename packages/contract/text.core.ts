// Text safety: every string that reaches HTML goes through escapeHtml; every author label passes isSafeLabel.

const HTML_ESCAPES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "`": "&#96;" };

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"'`]/g, (ch) => HTML_ESCAPES[ch] ?? ch);
}

const UNSAFE_LABEL: readonly RegExp[] = [
  /[<>`]/, // markup and template injection
  /javascript\s*:/i,
  /data\s*:\s*text\/html/i,
  /\bon[a-z]+\s*=/i, // inline event handlers
  /&#?[a-z0-9]+;/i, // pre-encoded entities smuggling markup
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u2028\u2029]/, // control characters
];

/** True when an author-supplied label or prop is plain text with no markup, script or handler. */
export function isSafeLabel(text: string): boolean {
  return text.length <= 200 && !UNSAFE_LABEL.some((re) => re.test(text));
}

/** A slug for ids and test ids: lowercase letters, digits and dashes. */
export const SLUG = /^[a-z][a-z0-9-]{0,62}$/;
export const isSlug = (v: unknown): v is string => typeof v === "string" && SLUG.test(v);
