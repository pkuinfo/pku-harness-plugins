/**
 * Appearance: the app's own look, changed by the user or by the agent (the `theme` plugin).
 * Colours are semantic tokens with a value per light/dark theme, layered over the built-in ones;
 * the backdrop is what shows behind every tab (a colour, a gradient, or a picture the user picked).
 * The host checks contrast before applying and refuses an unreadable theme, saying why.
 */
export type AppearanceThemeName = 'light' | 'dark';

/** A colour: #rgb, #rrggbb, #rrggbbaa, rgb(…) or rgba(…). */
export type AppearanceColor = string;

export type AppearanceBackdrop =
  | { kind: 'color'; color: AppearanceColor }
  /** 2–4 stops; `angle` in degrees (CSS convention, 180 = top to bottom). */
  | { kind: 'gradient'; colors: AppearanceColor[]; angle?: number }
  /** A picture the user picked (pickBackdropImage); `dim` 0–0.8 lays the theme background over it. */
  | { kind: 'image'; uri: string; dim?: number };

export interface AppearanceValue {
  name?: string;
  /** Token → colour, per theme. Unset tokens keep the built-in colour. */
  colors?: Partial<Record<AppearanceThemeName, Record<string, AppearanceColor>>>;
  backdrop?: Partial<Record<AppearanceThemeName, AppearanceBackdrop>>;
}

export interface AppearanceState {
  appearance: AppearanceValue;
  /** The theme showing now (the user's light/dark/system choice resolved). */
  showing: AppearanceThemeName;
  /** Every token and what it colours. */
  tokens: Record<string, string>;
  /** The built-in colour of every token, per theme. */
  defaults: Record<AppearanceThemeName, Record<string, AppearanceColor>>;
}

export interface AppearanceService {
  get(): Promise<AppearanceState>;
  /**
   * Apply a whole appearance (replaces the current one; read it first to change a part). Throws
   * with the problems (unknown token, not a colour, contrast too low) when it can't be applied;
   * nothing changes then.
   */
  set(next: AppearanceValue): Promise<{ applied: true }>;
  /** Back to the default look: built-in colours, no backdrop, light/dark following the system. */
  reset(): Promise<{ reset: true }>;
  /**
   * Let the user pick a picture for the backdrop (the system photo picker; only the user chooses).
   * Copies it into the app's documents and returns its uri, or null when they cancel. Doesn't apply
   * it: put `{ kind: 'image', uri }` in `backdrop` and `set` it.
   */
  pickBackdropImage(): Promise<{ uri: string } | null>;
}

// HostServices lives in ./plugin.ts; appearance joins it here (optional: hosts without a screen,
// such as the cloud server, don't have one).
declare module './plugin' {
  interface HostServices {
    appearance?: AppearanceService;
  }
}
