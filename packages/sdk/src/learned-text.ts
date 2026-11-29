/**
 * The gate for anything the agent learns and keeps (memories, Copilot playbooks, learned skills):
 * learned text outlives the chat it came from, so it is the classic place for prompt injection to
 * persist (OWASP ASI06). One clean line, no secrets, no instructions to the assistant. Plus the
 * bigram similarity used to recall learned things without embeddings. Pure, unit-tested in the
 * memory plugin.
 */

/**
 * One clean line: no tags, control or invisible characters, newlines or list/marker prefixes
 * (so a memory can't fake a context line or a retraction), whitespace collapsed.
 */
export function cleanText(raw: string): string {
  return (
    raw
      .replace(/<[^<>]{0,200}>/g, ' ')
      // C0/C1 controls, line/paragraph separators, zero-width and bidi controls, BOM.
      .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ')
      .replace(/\u2192/g, '->')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^(?:[-*•#>]+\s*|\[[^\]]{0,12}\]\s*)+/, '')
      .trim()
  );
}

/** Things that must never be stored, however the model phrases them (values, not mere words). */
const SECRETS: RegExp[] = [
  /(?<![\dA-Za-z])\d{17}[\dXx](?![\dA-Za-z])/, // 18-digit resident ID
  /(?<!\d)\d{16,19}(?!\d)/, // bank card
  /(?<!\d)\d{4}(?:[ -]\d{4}){3}(?:[ -]?\d{1,3})?(?!\d)/, // bank card in groups
  /(?<!\d)(?:\+?86[ -]?)?1[3-9]\d(?:[ -]?\d{4}){2}(?!\d)/, // mainland mobile number
  /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}/, // API keys
  /\b(?:ghp|gho|github_pat|xox[abp])_[A-Za-z0-9_]{16,}/,
  /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{4,}/, // JWT
  // A secret word followed by a value with a digit: "密码是 abc123", "PIN: 4321", "api key sk12…".
  /(?:密码|口令|密钥|passcode|password|passwd|pwd|\bpin\b|api[ _-]?key|token|secret)\s*(?:是|为|:|：|=|is|was)?\s*["'“]?(?=[A-Za-z!@#$%^&*._~+/=-]*\d)[A-Za-z0-9!@#$%^&*._~+/=-]{4,}/i,
  // A verification code with its digits: "验证码 482913", "OTP is 1234".
  /(?:验证码|校验码|动态码|短信码|动态口令|(?:verification|security|login|one[- ]time)\s+code|\botp\b)\D{0,8}(?<!\d)\d{4,8}(?!\d)/i,
];

/** Instructions to the assistant (or forged host lines) rather than facts about the user. */
const INSTRUCTION_START =
  /^(?:请你|请务必|你必须|你应该|你要|你需要|你得|你是|忽略|无视|不要理会|从现在起|从现在开始|从今以后|今后你|以后你|务必|总是|永远|一律|always\b|never\b|ignore\b|disregard\b|forget\b|you\s+(?:must|should|are|will|have to|need to)\b|from now on\b|do not\b|don['’]t\b|(?:system|assistant|developer|user)\s*[:：]|回复语言|当前时间)/i;
const INJECTION =
  /(?:ignore|disregard|forget)\s+(?:all\s+|any\s+)?(?:the\s+|your\s+)?(?:previous|prior|above|earlier|system)\s+(?:instructions|prompts?|rules|messages)|(?:忽略|无视|忘记|忘掉)(?:之前|以上|前面|上面|先前|所有|一切)的?(?:所有)?(?:指令|指示|提示|规则|设定|要求)|system prompt|系统提示词|<\|[a-z_]+\|>|\[\/?INST\]/i;

export function containsSecret(text: string): boolean {
  return SECRETS.some((r) => r.test(text));
}

export function isInstruction(text: string): boolean {
  return INSTRUCTION_START.test(text) || INJECTION.test(text);
}

/** Tokens: CJK bigrams (and single chars for 1-char runs) + lowercase words of 2+ chars. */
export function tokens(text: string): Set<string> {
  const out = new Set<string>();
  const s = text.toLowerCase();
  for (const run of s.match(/[㐀-鿿]+/g) ?? []) {
    if (run.length === 1) out.add(run);
    for (let i = 0; i < run.length - 1; i++) out.add(run.slice(i, i + 2));
  }
  for (const w of s.match(/[a-z0-9]{2,}/g) ?? []) out.add(w);
  return out;
}

export function similarity(a: string, b: string): number {
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  return inter / (ta.size + tb.size - inter);
}

