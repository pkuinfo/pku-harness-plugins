/**
 * Click-word captchas (AJ-Captcha `clickWord`, used by 智慧场馆 and other campus sites): the host
 * shows the picture and the user taps the characters in order. Nothing is solved automatically:
 * the host never reads, OCRs or guesses the picture, it only turns the user's taps into the
 * answer the site expects. Plugins reach it through the `captcha.clickWord` ability.
 */

export interface ClickWordRequest {
  /** The background picture, base64 PNG/JPEG (a `data:` prefix is allowed). */
  image: string;
  /** The characters to tap, in order (AJ-Captcha `wordList`). */
  words: string[];
  /** The captcha's AES key (`secretKey`); empty = the site sends plain text. */
  secretKey: string;
  /** The captcha's `token`. */
  token: string;
  /** What the check is for, shown above the picture (e.g. 邱德拔体育馆 · 羽毛球场). */
  title?: string;
  /** The site's reference box the points are scaled to (AJ-Captcha: 310×155). */
  size?: { width: number; height: number };
}

export interface ClickWordAnswer {
  /** `pointJson` for `captcha/check`: AES-128-ECB(JSON of the points, secretKey), base64. */
  pointJson: string;
  /** `captchaVerification` for the protected call: AES(token + '---' + JSON of the points). */
  captchaVerification: string;
}

export interface CaptchaService {
  /** Show the picture and wait for the user's taps; null when they cancel. */
  clickWord(req: ClickWordRequest): Promise<ClickWordAnswer | null>;
}

// HostServices lives in ./plugin.ts; the captcha service joins it here (optional: hosts without a
// screen, such as the cloud server, don't have one).
declare module './plugin' {
  interface HostServices {
    /** User-solved click captchas (./captcha.ts). Call only in response to a tap. */
    captcha?: CaptchaService;
  }
}
