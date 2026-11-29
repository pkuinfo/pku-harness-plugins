import { z } from 'zod';

import type { ServerDoc } from './server-schema';

/**
 * The `server:` schema (server-schema.ts) needs `validateTool` from load.ts, which imports this
 * file; load.ts plugs it in here so neither module imports the other in a cycle.
 */
export const serverSlot: { schema: z.ZodType<ServerDoc> } = { schema: z.record(z.string(), z.unknown()) as unknown as z.ZodType<ServerDoc> };

/**
 * Schemas of a plugin document (docs/PLUGIN-LANGUAGE.md §4–§5): the `PLUGIN.md` frontmatter and
 * tool files. The website's marketplace scanner mirrors `manifestSchema`. Steps are validated
 * structurally in `validate.ts`, which gives line-level messages zod can't.
 */

export const SPEC_VERSION = 1;

export const pluginIdSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{1,40}$/, 'lowercase letters, digits and dashes, 2–41 characters');
export const toolNameSchema = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/, 'letters, digits and _, starting with a letter');
const effectSchema = z.enum(['read', 'write', 'money', 'public']);
const modeSchema = z.enum(['auto', 'ask', 'off']);
const durationSchema = z.union([z.number().nonnegative(), z.string().regex(/^\d+(\.\d+)?\s*(ms|s|m|h|d)$/, 'like 30s, 5m, 1h or 1d')]);
/** A file path relative to PLUGIN.md: no scheme, no `..`, no leading slash. */
const relPathSchema = z
  .string()
  .min(1)
  .refine((p) => !/^[a-z]+:|^\/|(^|\/)\.\.(\/|$)|\\/.test(p), 'a relative path inside the plugin folder');

export const capabilitySchema = z.enum(['network', 'campus-network', 'campus-session', 'notifications', 'background', 'cloud', 'ongoing', 'phone-control']);
export const abilitySchema = z.enum(['verify', 'otp', 'todos', 'timetable', 'scheduler', 'browser', 'campusPage', 'sms', 'files', 'crypto', 'cloud', 'captcha']);
export type Ability = z.infer<typeof abilitySchema>;

/** An input field of a tool (compiled to zod). */
export type FieldDef = {
  type?: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object';
  enum?: (string | number)[];
  default?: unknown;
  optional?: boolean;
  description?: string;
  min?: number;
  max?: number;
  pattern?: string;
  /** Strings: trim before validating (like zod .trim()). */
  trim?: boolean;
  items?: FieldDef;
};
export const fieldSchema: z.ZodType<FieldDef> = z.lazy(() =>
  z
    .object({
      type: z.enum(['string', 'number', 'integer', 'boolean', 'array', 'object']).optional(),
      enum: z.array(z.union([z.string(), z.number()])).min(1).optional(),
      default: z.unknown().optional(),
      optional: z.boolean().optional(),
      description: z.string().max(500).optional(),
      min: z.number().optional(),
      max: z.number().optional(),
      pattern: z.string().max(300).optional(),
      trim: z.boolean().optional(),
      items: fieldSchema.optional(),
    })
    .strict(),
);

/** A step (§6). Shape is checked in validate.ts. */
export const stepSchema = z.record(z.string(), z.unknown());
export type StepDoc = Record<string, unknown>;

export const toolSchema = z
  .object({
    title: z.string().min(1).max(60),
    /** One short line for people (install review, plugin page); `description` is for the model. */
    summary: z.string().min(1).max(80).optional(),
    description: z.string().min(4).max(2000),
    effect: effectSchema,
    untrusted: z.boolean().optional(),
    userOnly: z.boolean().optional(),
    /** The result is about the current day: widgets never paint a cached value from an earlier day. */
    dayScoped: z.boolean().optional(),
    input: z.record(z.string().regex(/^[a-zA-Z_][a-zA-Z0-9_]{0,39}$/), fieldSchema).optional(),
    constants: z.record(z.string().regex(/^[A-Za-z_$][A-Za-z0-9_$]*$/), z.unknown()).optional(),
    functions: z.record(z.string().regex(/^[A-Za-z_$][A-Za-z0-9_$]*$/), z.string()).optional(),
    steps: z.array(stepSchema).max(100).optional(),
    return: z.unknown().optional(),
    /** More requests or time than the defaults (60 requests, 60 s), up to 200 and 120 s; shown before install. */
    limits: z.object({ requests: z.number().int().min(1).max(200).optional(), seconds: z.number().int().min(1).max(120).optional() }).strict().optional(),
  })
  .strict();
export type ToolDoc = z.infer<typeof toolSchema>;

/** The `shared:` file: constants and functions merged into every tool. */
export const sharedSchema = z
  .object({
    constants: z.record(z.string().regex(/^[A-Za-z_$][A-Za-z0-9_$]*$/), z.unknown()).optional(),
    functions: z.record(z.string().regex(/^[A-Za-z_$][A-Za-z0-9_$]*$/), z.string()).optional(),
  })
  .strict();

const i18nToolSchema = z.object({ title: z.string(), summary: z.string() }).partial();
export const translationSchema = z
  .object({
    name: z.string(),
    description: z.string(),
    instructions: z.string(),
    tools: z.record(z.string(), i18nToolSchema),
    widgets: z.record(z.string(), z.object({ title: z.string(), description: z.string() }).partial()),
    screens: z.record(z.string(), z.object({ title: z.string() }).partial()),
    settings: z.record(z.string(), z.object({ title: z.string(), subtitle: z.string() }).partial()),
    commands: z.record(z.string(), z.object({ description: z.string(), argHint: z.string(), aliases: z.array(z.string()), prompt: z.string() }).partial()),
    dataSources: z.record(z.string(), z.object({ title: z.string() }).partial()),
  })
  .partial();

export const manifestSchema = z
  .object({
    spec: z.literal(SPEC_VERSION),
    id: pluginIdSchema,
    name: z.string().min(1).max(40),
    description: z.string().min(4).max(200),
    version: z.string().regex(/^\d+\.\d+\.\d+([-+][\w.]+)?$/, 'semver, like 1.0.0'),
    author: z.string().min(1).max(80),
    icon: z.string().max(40).optional(),
    homepage: z.string().url().optional(),
    minApp: z.string().regex(/^\d+\.\d+\.\d+$/).optional(),
    requires: z.array(capabilitySchema).optional(),
    maxAgentSteps: z.number().int().min(10).max(60).optional(),
    campus: z.array(z.string().regex(/^[a-z][a-z0-9-]{1,30}$/)).optional(),
    network: z.array(z.string().regex(/^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+$/i, 'a host like example.com or *.example.com')).optional(),
    abilities: z.array(abilitySchema).optional(),
    /** A YAML file of `constants` and `functions` every tool sees (a tool's own win). */
    shared: relPathSchema.optional(),
    tools: z.record(toolNameSchema, z.union([relPathSchema, toolSchema])).optional(),
    dataSources: z.record(z.string(), z.object({ title: z.string().optional(), tool: toolNameSchema, args: z.record(z.string(), z.unknown()).optional(), ttl: durationSchema }).strict()).optional(),
    widgets: z.record(z.string().regex(/^[a-zA-Z][\w-]{0,39}$/), relPathSchema).optional(),
    screens: z.record(z.string().regex(/^[a-zA-Z][\w-]{0,39}$/), relPathSchema).optional(),
    settings: z.array(z.object({ screen: z.string(), title: z.string(), subtitle: z.string().optional(), icon: z.string().optional() }).strict()).optional(),
    commands: z
      .record(
        z.string().regex(/^[a-z][a-z0-9-]*$/),
        z
          .object({
            description: z.string().min(1).max(80),
            /** Sent to the agent ({{input}} = what the user typed after the command)… */
            prompt: z.string().min(1).max(2000).optional(),
            /** …or opens one of this plugin's screens. */
            screen: z.string().optional(),
            aliases: z.array(z.string()).optional(),
            argHint: z.string().optional(),
          })
          .strict()
          .refine((c) => !!c.prompt !== !!c.screen, 'a command has either prompt or screen'),
      )
      .optional(),
    defaultModes: z.object({ read: modeSchema, write: modeSchema, money: modeSchema, public: modeSchema }).partial().optional(),
    cloud: z.record(z.string(), z.unknown()).optional(),
    i18n: z.object({ en: translationSchema.optional() }).optional(),
    remote: z.object({ mcp: z.string().url(), auth: z.enum(['none', 'bearer']).optional() }).strict().optional(),
    /**
     * Old ids this plugin now serves (merged plugins): plugin ids, `<plugin>.<tool>` → tool,
     * `<plugin>.<widget>` → widget, so saved checks, widgets and settings carry over. The app
     * honours it only for verified plugins.
     */
    legacy: z
      .object({
        pluginIds: z.array(pluginIdSchema).optional(),
        tools: z.record(z.string().regex(/^[a-z0-9-]+\.[A-Za-z]\w*$/, 'like old-plugin.toolName'), toolNameSchema).optional(),
        widgets: z.record(z.string().regex(/^[a-z0-9-]+\.[A-Za-z][\w-]*$/, 'like old-plugin.widget'), z.string()).optional(),
      })
      .strict()
      .optional(),
    /**
     * A learned skill (pku-harness docs/SELF-EVOLVING.md §4.3): an instruction-only document the
     * agent wrote (no tools, campus, network or abilities; see skill.ts). Counters are optional so
     * an exported skill still validates; the app keeps the live ones beside the document.
     */
    skill: z
      .object({ createdAt: z.number().int().nonnegative(), uses: z.number().int().nonnegative().optional(), lastUsedAt: z.number().int().nonnegative().optional() })
      .strict()
      .optional(),
    /** Server functions, schedules, collections (pku-harness docs/CLOUD-FUNCTIONS.md); see server-schema.ts. */
    server: z.lazy(() => serverSlot.schema).optional(),
  })
  .strict();
export type Manifest = z.infer<typeof manifestSchema>;

/** A widget or screen file: a generative-UI spec plus bindings to this plugin's read tools. */
export const viewSchema = z
  .object({
    title: z.string().min(1).max(40),
    description: z.string().max(200).optional(),
    sizes: z.array(z.enum(['sm', 'md', 'lg'])).optional(),
    defaultSize: z.enum(['sm', 'md', 'lg']).optional(),
    presentation: z.enum(['push', 'modal']).optional(),
    /**
     * Screens only: keep the screen out of screenshots and the app switcher while it is open, and
     * optionally raise brightness (payment codes, OTP digits); host.useSecureDisplay.
     */
    secure: z.object({ brightness: z.boolean().optional() }).strict().optional(),
    /**
     * Screens only: an endless feed. The screen scrolls the spec itself with pull to refresh (bindings
     * reload, loadMore lists start over), and EndReached + loadMore load the next pages.
     */
    feed: z.boolean().optional(),
    /** UI text per language, read in the spec as { "$state": "/t/<key>" } (zh-Hans is the fallback). */
    strings: z.object({ 'zh-Hans': z.record(z.string(), z.string()), en: z.record(z.string(), z.string()).optional() }).optional(),
    spec: z.object({ root: z.string(), elements: z.record(z.string(), z.unknown()), state: z.record(z.string(), z.unknown()).optional() }),
    bindings: z
      .record(
        z.string().regex(/^\//, 'a JSON pointer like /card'),
        z
          .object({
            /** A read tool of this plugin (short or full id)… */
            tool: z.string().optional(),
            /** …or a read server function of this plugin (`server.functions`, CLOUD-FUNCTIONS.md). */
            fn: z.string().optional(),
            args: z.record(z.string(), z.unknown()).optional(),
            path: z.string().optional(),
            ttlMinutes: z.number().min(0).max(1440).optional(),
            /**
             * Screens only: a live value (payment codes). Fetched when the screen opens and every
             * N seconds while it stays open, kept in memory only (never cached, never stale);
             * `/refreshIn` holds the seconds until the next refresh.
             */
            refreshSeconds: z.number().int().min(5).max(300).optional(),
          })
          .strict()
          .refine((b) => !!b.tool !== !!b.fn, 'a binding names either tool or fn'),
      )
      .optional(),
  })
  .strict();
export type ViewDoc = z.infer<typeof viewSchema>;

/** A recorded test (`tests/<name>.yaml`, §12): responses to replay and the expected result. */
export const testSchema = z.object({
  tool: toolNameSchema,
  input: z.record(z.string(), z.unknown()).optional(),
  now: z.union([z.string(), z.number()]).optional(),
  kv: z.record(z.string(), z.unknown()).optional(),
  /** The signed-in account the tool sees (plugins with campus services); default: signed in. */
  account: z.object({ signedIn: z.boolean(), username: z.string().nullable() }).optional(),
  /** The 手机令牌 code `otp.code` returns in this test (default: none bound → null). */
  otp: z.string().optional(),
  /** What `files.pick` returns in this test (the user's choice of files). */
  picked: z.array(z.object({ name: z.string(), mime: z.string(), size: z.number().nullable().optional(), uri: z.string() }).strict()).optional(),
  /** What each `captcha.clickWord` returns in this test, in order (the user's taps; null = cancelled). */
  captcha: z.array(z.object({ pointJson: z.string(), captchaVerification: z.string() }).strict().nullable()).optional(),
  responses: z
    .array(
      z.object({
        match: z.string(),
        campus: z.string().optional(),
        status: z.number().optional(),
        headers: z.record(z.string(), z.string()).optional(),
        url: z.string().optional(),
        body: z.unknown().optional(),
        file: z.string().optional(),
      }),
    )
    .optional(),
  expect: z.unknown().optional(),
  expectError: z.string().optional(),
});
export type TestDoc = z.infer<typeof testSchema>;

/** `5m` → 300000. */
export function durationMs(d: number | string): number {
  if (typeof d === 'number') return d;
  const m = /^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)$/.exec(d.trim());
  if (!m) return 0;
  const n = Number(m[1]);
  return n * { ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2] as 'ms'];
}
