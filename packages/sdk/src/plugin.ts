import type { z } from 'zod';
import type { PhoneService } from './phone';

import type { CampusRequest, CampusResponse, CampusService, CampusStatus, OtpCode, OtpStatus, PickedFile } from './campus';
import type { CloudManifest, PluginCloud } from './cloud';
import type { Binding, Widget, WidgetSize } from './dashboard';
import type { SpecCheck, UISpec } from './genui';
import type { FilesService } from './files';
import type { PluginPreferenceDef, SettingsService } from './settings';
import type { NotifyFixKind, NotifyReadiness } from './notify';
import type { Action, Job, JobSource, Trigger } from './scheduler/types';
import type { Course, Semester } from './timetable';
import type { Todo, TodoInput } from './todo';
import type { Contributions } from './ui';

/**
 * The plugin contract of PKU harness. The app is only a harness: it runs plugins, gives them
 * host services through `ctx.services`, and renders their output. Built-in and community
 * plugins use exactly this contract; none can import app internals.
 */

/** English (etc.) overlay for a plugin's user-facing manifest strings (see PluginDef.i18n). */
export type PluginTranslation = {
  name?: string;
  description?: string;
  /** Tool titles shown in chat chips, approvals and Settings, keyed by tool name. */
  tools?: Record<string, { title?: string }>;
  widgets?: Record<string, { title?: string; description?: string }>;
  screens?: Record<string, { title?: string }>;
  /** Settings rows, keyed by the screen they open. */
  settings?: Record<string, { title?: string; subtitle?: string }>;
  /** Preference titles and descriptions (PluginDef.preferences), keyed by name. */
  preferences?: Record<string, { title?: string; description?: string; options?: Record<string, string> }>;
  /** `prompt`: the English template for prompt commands (sent as the user's message). */
  commands?: Record<string, { description?: string; argHint?: string; aliases?: string[]; prompt?: string }>;
  /** Provider plugins: display name, description, credential hint and model names/descriptions. */
  providers?: Record<string, { name?: string; description?: string; credentialHint?: string; models?: Record<string, { name?: string; description?: string }> }>;
  speech?: Record<string, { name?: string; description?: string; credentialHint?: string; models?: Record<string, { name?: string; description?: string }> }>;
  dataSources?: Record<string, { title?: string }>;
  /** Access scopes written as prose (not a host name), keyed by the source text in `scopes`. */
  scopes?: Record<string, string>;
};

/** What a tool changes. Drives per-plugin permission modes in the app. */
export type ToolEffect = 'read' | 'write' | 'money' | 'public';

/** A host-observed action target, shown separately from model-supplied tool arguments. */
export type ToolAssessment = {
  effect: ToolEffect;
  target?: { label: string; context?: string };
};

/** Who invoked a tool. */
export type Actor = 'user' | 'agent' | 'scheduler';

/**
 * Things a plugin may need from the device. A phone is not a workstation: there is no shell or
 * filesystem, background time is limited, and some campus hosts only answer on the campus
 * network. The host hides plugins whose requirements it can't meet (remote MCP is the
 * fallback for anything heavier).
 */
export type Capability =
  | 'network' // general internet access
  | 'campus-network' // hosts reachable only from the PKU network
  | 'campus-session' // authenticated campus HTTP via the host (credentials never exposed)
  | 'notifications'
  | 'background' // periodic background execution
  | 'shell' // never available on phones; plugins needing it must run remotely
  | 'filesystem'
  | 'cloud' // a PKU harness Cloud provider is configured (docs/CLOUD.md); see PluginDef.cloud
  | 'phone-control'
  | 'ongoing'; // a persistent ongoing notification / foreground service (Android only); see HostServices.ongoing

/** Minimal namespaced JSON store each plugin gets. */
export interface KV {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<void>;
}

export type ToolInfo = { id: string; pluginId: string; title: string; effect: ToolEffect };

export type PluginInfo = {
  id: string;
  name: string;
  kind: 'system' | 'builtin' | 'remote';
  enabled: boolean;
  modes: Record<ToolEffect, 'auto' | 'ask' | 'off'>;
  tools: { id: string; title: string; effect: ToolEffect }[];
};

/** An installed plugin, described for the agent (`registry.describe`). */
export type PluginDetail = {
  id: string;
  name: string;
  description: string;
  /** Core plugins are always loaded; the others load into a chat with `plugins.use`. */
  core: boolean;
  enabled: boolean;
  /** Why it can't run on this device (missing capability), or null. */
  unavailable: string | null;
  instructions?: string;
  tools: { name: string; title: string; effect: ToolEffect }[];
  /** A learned skill: instructions only, no tools (PluginDef.skill). */
  skill?: boolean;
};

/** A learned skill as the host lists it (`HostServices.skills`). */
export type SkillInfo = {
  id: string;
  name: string;
  description: string;
  version: string;
  body: string;
  /** stale: active but unused for 90 days (no index line in the prompt; still loadable). */
  status: 'active' | 'pending' | 'stale';
  uses: number;
  lastUsedAt?: number;
  createdAt: number;
  updatedAt: number;
  /** Why the agent changed it last (`refineSkill` note). */
  note?: string;
  /** A change to an active skill waiting for the user's approval. */
  pendingBody?: string;
  /** The version kept for rollback. */
  previousVersion?: string;
};

/** A plugin from the community marketplace (`registry.marketplace`). */
export type MarketplaceHit = {
  id: string;
  name: string;
  description: string;
  author: string;
  /** Published by pkuinfo (official) and reviewed (verified). */
  official: boolean;
  verified: boolean;
  installed: boolean;
  /** What `plugins.install { link }` takes: a GitHub folder or PLUGIN.md URL; null for remote (MCP) plugins. */
  link: string | null;
  /** Remote (MCP) plugin endpoint for `plugins.installRemote`, or null. */
  endpoint: string | null;
};

export type JobInput = { title: string; trigger: Trigger; action: Action; source: JobSource; enabled?: boolean; meta?: Record<string, unknown> };
export type JobPatch = Partial<Pick<Job, 'title' | 'trigger' | 'action' | 'enabled' | 'meta'>>;
export type CheckResult = { notified: boolean; value?: unknown; error?: string };

/** Services the harness provides. Everything a plugin does outside itself goes through here. */
export interface WidgetCatalogEntry {
  plugin: string;
  pluginName: string;
  widget: string;
  title: string;
  description: string;
  sizes: WidgetSize[];
  defaultSize: WidgetSize;
  /** JSON Schema of the widget's config, if it takes any. */
  config?: Record<string, unknown>;
}

/** Options for `HostServices.ongoing.start`. */
export interface OngoingOptions {
  title: string;
  body?: string;
  /** When the activity ends (ms epoch): shown as a countdown; the host stops it then. */
  until?: number;
  /** Label of the notification's stop action (default 停止). */
  stopLabel?: string;
  /** Called when the user taps stop (or the system ends the service). */
  onStop?: () => void;
}

export interface OngoingHandle {
  update(p: { title?: string; body?: string }): void;
  stop(): void;
}

export interface HostServices {
  /** Native Copilot sessions. Scope and setup are selected by the user. */
  phone: PhoneService;
  /** Every app and plugin setting, read and changed in one place (./settings.ts). */
  settings: SettingsService;
  /**
   * Hand the user to a web page in the system browser tab (Custom Tabs / SFSafariViewController),
   * outside the app: a payment cashier, a login the harness can't do, a document. App links on
   * that page (weixin://, alipays://, …) open those apps, so a checkout can end in WeChat Pay or
   * Alipay. Resolves once the page is open (it doesn't wait for the user, and can't tell whether
   * a payment went through), so re-read the result (e.g. a balance) when the user is back.
   */
  browser: {
    open(url: string): Promise<{ opened: true }>;
  };
  /**
   * Let the user choose local files with the system picker (for uploads such as Blackboard
   * submissions). Only the user can pick: call it from a screen in response to a tap, never from
   * an agent tool. Resolves [] when the user cancels. Files are copied into the app's cache, so
   * the URIs stay readable for this app session; the plugin gets references, not bytes.
   *
   * `list` / `read` / `search` ({@link FilesService}) reach the documents attached in the current
   * chat as extracted text (third-party content: tools returning it are `untrusted`).
   */
  files: FilesService & {
    pick(opts?: { /** MIME types, wildcards allowed (e.g. ['application/pdf', 'image/*']); default any. */ types?: string[]; multiple?: boolean }): Promise<PickedFile[]>;
  };
  /**
   * Feedback to the PKU harness maintainers (pkuharness.com). The host signs it with this install's
   * attested device key, so only a genuine app install can send; the server limits how often.
   * Rejects with a message to relay to the user (too frequent, unsupported phone, no network).
   * Absent on hosts older than 1.0.38.
   */
  feedback?: {
    send(input: { category: 'bug' | 'idea' | 'question' | 'other'; message: string; contact?: string }): Promise<{ id: string; receivedAt: number }>;
  };
  /** Hashing for request signatures (plugins have no crypto of their own). */
  crypto: {
    /** SHA-256 of the UTF-8 text, lowercase hex. */
    sha256(text: string): Promise<string>;
  };
  /** Introspection of installed plugins and tools (read-only). */
  registry: {
    plugins(): PluginInfo[];
    tool(id: string): ToolInfo | undefined;
    /**
     * One installed plugin as the agent needs it to use it: what it does, its instructions and
     * tools, and whether it can run here. Null when no such plugin is installed.
     */
    describe(id: string): PluginDetail | null;
    /** Community marketplace plugins matching `query` (name, description, tags), best first. */
    marketplace(query: string): Promise<MarketplaceHit[]>;
  };
  /**
   * Plugin documents (PLUGIN.md, pku-harness docs/PLUGIN-LANGUAGE.md). Installing always goes
   * through the app's permission sheet: `review` opens it and resolves once it is shown; the
   * user decides there.
   */
  docs?: {
    review(input: { link?: string; files?: Record<string, string> }): Promise<{ opened: true }>;
    /** Files of an installed document plugin (to read or fork it), null if it isn't one. */
    source(id: string): { link: string | null; version: string; files: Record<string, string> } | null;
  };
  /**
   * Learned skills (pku-harness docs/SELF-EVOLVING.md §4.3), stored as local plugin documents.
   * `save` writes a validated instruction-only document: `active` registers it (replacing the
   * current version, which is kept as `previous`), `pending` waits for the user (a new skill is
   * not loadable; a change to an active one leaves the active text in effect until approved).
   */
  skills?: {
    list(): SkillInfo[];
    save(input: { id: string; files: Record<string, string>; status: 'active' | 'pending'; note?: string }): Promise<SkillInfo>;
    remove(id: string): Promise<boolean>;
    /** Apply (approve) or drop (reject) what is pending: a new skill, or a change to one. */
    review(id: string, approve: boolean): Promise<SkillInfo | null>;
    /** Swap back to the previous version (one is kept). */
    rollback(id: string): Promise<SkillInfo | null>;
    /** `plugins.use` loaded it: count the use, refresh `lastUsedAt`. */
    used(id: string): void;
  };
  /** Remote (MCP) plugin management. */
  remote: {
    install(input: { url: string; name?: string; token?: string }): Promise<{ id: string; name: string; tools: { name: string; effect: ToolEffect }[] }>;
    uninstall(id: string): Promise<void>;
    has(id: string): boolean;
  };
  /** The host's generative-UI catalog (its design system). */
  genui: {
    describeCatalog(): string;
    checkSpec(spec: unknown): SpecCheck;
  };
  /**
   * Whether reminders and checks can fire and notify on the minute (notification permission,
   * exact alarms, battery optimisation), so a screen can warn and offer a fix. `fix` shows the
   * system prompt or opens the system screen for that item; call it only in response to a tap.
   * It resolves with the readiness re-read afterwards (system screens may return before the
   * user changes anything: re-read when the app is back in the foreground too).
   */
  notify: {
    readiness(): Promise<NotifyReadiness>;
    fix(kind: NotifyFixKind): Promise<NotifyReadiness>;
  };
  /**
   * One-tap SMS code takeover: resolves with the code of the next incoming SMS once the user
   * allows reading that one message (Android SMS User Consent); null when unavailable, denied,
   * timed out (5 min) or unclear. Call it right after asking the service to send the SMS.
   */
  sms: {
    awaitCode(): Promise<string | null>;
  };
  /** Exact notifications and scheduled checks. */
  scheduler: {
    create(input: JobInput): Promise<Job>;
    update(id: string, patch: JobPatch): Promise<Job>;
    remove(id: string): Promise<void>;
    get(id: string): Job | undefined;
    list(): Job[];
    runCheck(id: string): Promise<CheckResult>;
  };
  /** Dashboard widgets. */
  widgets: {
    list(): Widget[];
    get(id: string): Widget | undefined;
    newId(): string;
    put(widget: Widget): Promise<void>;
    remove(id: string): Promise<void>;
    reorder(ids: string[]): Promise<void>;
    /** Resolve bindings now; returns the state the spec will see. */
    preview(widget: Widget): Promise<Record<string, unknown>>;
    /** Resolve bindings through the TTL cache (`force` refetches). */
    resolve(widget: Widget, force?: boolean): Promise<Record<string, unknown>>;
    /** Native widgets that enabled plugins contribute (`contributes.widgets`). */
    catalog(): WidgetCatalogEntry[];
  };
  todos: {
    list(): Todo[];
    get(id: string): Todo | undefined;
    add(input: TodoInput, source: JobSource): Promise<Todo>;
    update(id: string, patch: Partial<TodoInput>, source: JobSource): Promise<Todo>;
    /**
     * Mark done/undone. Completing a repeating to-do also creates its next instance (linked as
     * `nextId`); undoing removes that instance again while it is still open.
     */
    setDone(id: string, done: boolean): Promise<Todo>;
    remove(id: string): Promise<void>;
  };
  /** Signed-in campus services (requires the 'campus-session' capability). */
  campus: {
    status(): CampusStatus;
    request(service: CampusService, req: CampusRequest): Promise<CampusResponse>;
    /**
     * Current IAAA 手机令牌 code when the user bound the harness's authenticator, else null.
     * For second factors such as treehole's course token (40077). Never the secret.
     */
    otp(): Promise<OtpCode | null>;
    /** Authenticator management, for the bundled authenticator plugin's screens only. */
    otpStatus(): Promise<OtpStatus>;
    /** Verify the stored credentials with IAAA and send the binding SMS; returns the masked phone. */
    otpBindStart(): Promise<{ sentTo: string | null }>;
    /** Finish binding with the SMS code: IAAA's 手机令牌 now points at this device. */
    otpBindFinish(smsCode: string): Promise<OtpStatus>;
    /** Forget the secret on this device (IAAA keeps the binding). */
    otpUnbindLocal(): Promise<void>;
    /**
     * Open a campus site in the system browser already signed in (the service's own hand-off),
     * e.g. to pay an order the plugin created. The harness builds the URL; the plugin never sees
     * the session token. Rejects when the service has no hand-off.
     * `payOrder`: an order the plugin just created on that service; where the service supports it
     * (cwpay: WeChat Pay) the harness opens the payment app at that order instead of the site
     * (`via: 'wechat'`), falling back to the signed-in site (`via: 'site'`).
     */
    openSignedIn(service: CampusService, opts?: { payOrder?: string }): Promise<{ opened: true; via?: 'wechat' | 'site' }>;
  };
  /**
   * Keep the app alive while something long runs in the background (live sharing), shown as an
   * ongoing notification: an Android foreground service. Present only when the 'ongoing'
   * capability is (Android); check before use. Start it from a user action, stop it when done.
   */
  ongoing?: {
    start(opts: OngoingOptions): OngoingHandle;
  };
  timetable: {
    get(): { courses: Course[]; semester: Semester | null; reminderMinutes: number | null };
    newId(): string;
    upsert(course: Course): Promise<void>;
    remove(id: string): Promise<void>;
    setReminderMinutes(minutes: number | null): Promise<void>;
    /** Re-read the semester (after the calendar plugin saved it). */
    reloadSemester(): Promise<void>;
  };
}

/** A value, or a function of the host services resolved when the host builds the prompt. */
export type Dynamic<T> = T | ((services: HostServices) => T);

export function resolveDynamic<T>(value: Dynamic<T>, services: HostServices): T {
  return typeof value === 'function' ? (value as (s: HostServices) => T)(services) : value;
}

/**
 * The agent turn a tool call belongs to (only for `actor: 'agent'` calls made in a chat turn).
 * `tainted`: earlier in this turn the agent called a tool that returns third-party content
 * (`ToolDef.untrusted`, any remote plugin), so its next actions may be steered by text the user
 * never wrote (prompt injection). Durable writes such as memory should then wait for the user.
 */
export interface TurnInfo {
  sessionId?: string;
  tainted: boolean;
  /**
   * The user's own message in this turn asks to remember something ("记住…", "remember…").
   * Third-party content can't write the user's message, so such a write is the user's intent
   * even when the turn is tainted.
   */
  userAsked?: boolean;
  /**
   * The turn's model reads images (its catalog entry lists 'image' in `inputModalities`). Only
   * then may a tool return an image for the model (`withModelImage`).
   */
  acceptsImages?: boolean;
  /**
   * The user's own message of this turn. Learned things (a Copilot playbook's choices) count as
   * the user's when they appear in it; third-party content can't write it.
   */
  userText?: string;
  /**
   * The agent's tool calls earlier in this turn that succeeded, oldest first (`<plugin>.<tool>`
   * and the parsed input; the last 100). Lets a tool check what the agent read before it writes,
   * e.g. `plugins.refineSkill` needs the skill's current text read in the same turn.
   */
  calls?: readonly { tool: string; input: unknown }[];
}

export interface ToolContext {
  /** Effect approved for this invocation after optional native classification. */
  effect?: ToolEffect;
  pluginId: string;
  actor: Actor;
  /** Set for agent calls inside a chat turn. */
  turn?: TurnInfo;
  /** This plugin's private store. */
  kv: KV;
  services: HostServices;
  /**
   * How the user answered the prompt of a `grant` tool: 'once' (this task only) or 'always'
   * (remember it). Unset for direct user calls, which need no prompt.
   */
  grant?: 'once' | 'always';
  /**
   * PKU harness Cloud, bound to this plugin (consent, manifest `uses` and `e2e` enforced by the
   * host). Plugins declaring `PluginDef.cloud` get it; optional until every host build wires it.
   */
  cloud?: PluginCloud;
  /**
   * Address and key of one of this plugin's own model providers (`PluginDef.providers`, by key),
   * as the user set them up, for tools that call the same service (e.g. DeepSeek web search with
   * the DeepSeek chat key). Never another plugin's. Optional until every host build wires it.
   */
  provider?: (key: string) => Promise<{ baseURL: string; credential?: string }>;
  signal?: AbortSignal;
}

export interface ToolDef<I extends z.ZodType = z.ZodType, O = unknown> {
  title: string;
  /** Written for the model: when and how to use this tool. A function can read host info. */
  description: Dynamic<string>;
  input: I;
  effect: ToolEffect;
  /** Additional effect inferred from current external state, checked alongside the base effect. */
  resolveEffect?: (input: z.infer<I>, services: HostServices) => Promise<ToolEffect | ToolAssessment>;
  /**
   * Returns content written by third parties (forum posts, notices, event blurbs). Calling it
   * taints the agent's turn (`ToolContext.turn.tainted`). Remote plugins' tools always count.
   */
  untrusted?: boolean;
  /**
   * Only the user can run it, from a screen: it is not offered to the model, and agent or
   * scheduler calls are refused. For gates the agent must not open itself (approving a memory).
   */
  userOnly?: boolean;
  /**
   * Rarely needed (plugin authoring, say): left out of the tools a chat starts with, even for a
   * core plugin, until the chat loads the plugin with plugins.use. Keeps every request smaller.
   */
  onDemand?: boolean;
  /**
   * The tool gives the agent access it doesn't have yet (an app outside Copilot's scope). Every
   * agent call waits for the user's tap, whatever the plugin's modes say ('auto' never skips it;
   * 'off' still blocks); scheduled calls are refused. The prompt offers Allow once / Always allow
   * and the answer reaches `execute` as `ctx.grant`. `resolveEffect` should return a target that
   * names what is granted (shown as the prompt's headline).
   */
  grant?: boolean;
  /**
   * Every agent call waits for the user's approval, whatever the plugin's modes say ('auto' never
   * skips it; 'off' still blocks); scheduled calls are refused. For actions the host cannot judge
   * from an observed target (Copilot's taps at screenshot coordinates). `resolveEffect` should
   * name what will happen for the prompt.
   */
  alwaysAsk?: boolean;
  /**
   * Calls of this plugin's serial tools run one at a time, approval included, in the order the
   * model made them (it may batch several in one step). For tools acting on one shared state that
   * a parallel call would change underneath them (Copilot's observe and tap on the same screen).
   */
  serial?: boolean;
  /**
   * The result describes the current wall-clock day (in the app's clock zone): "today", this
   * teaching week, today's classes. Widgets must not paint a cached result fetched on an earlier
   * day (keep it only as the offline fallback when a fresh fetch fails).
   */
  dayScoped?: boolean;
  execute: (input: z.infer<I>, ctx: ToolContext) => Promise<O>;
}

export interface DataSourceDef {
  title: string;
  tool: string;
  args?: Record<string, unknown>;
  ttlMs: number;
}

/** How a model provider authenticates. `account` = sign-in / subscription owned by the plugin. */
export type ProviderAuth = 'apiKey' | 'account' | 'none';

export interface ProviderModel {
  id: string;
  name?: string;
  description?: string;
  /** Context window in tokens (drives the context meter and auto-compaction). Unknown: 128k assumed. */
  contextWindow?: number;
  /** What the model accepts besides text; image attachments are only offered when 'image' is listed. */
  inputModalities?: ('text' | 'image')[];
  /** Published prices, for the host's local cost ledger (usage board). Omitted = cost unknown. */
  pricing?: ModelPricing;
}

/**
 * Prices per 1M tokens in `currency`. The base prices are the flat (or off-peak) ones; `peak`
 * multiplies them inside its windows. Input is split by prefix-cache hit vs miss.
 */
export interface ModelPricing {
  currency: 'CNY' | 'USD';
  inputCacheHit: number;
  inputCacheMiss: number;
  output: number;
  /** Peak windows in the provider's time zone: weekdays (0 = Sunday) and [startHour, endHour) ranges. */
  peak?: { multiplier: number; utcOffsetMinutes: number; weekdays: number[]; hours: [number, number][] };
  /** Where the numbers come from (URL + date checked), shown next to estimates. */
  source?: string;
}

/** Account balance as the provider reports it (one entry per currency). */
export interface ProviderBalance {
  currency: string;
  total: number;
  granted?: number;
  toppedUp?: number;
}

export interface ProviderAccount {
  /** The provider says the balance is enough to make calls. */
  available: boolean;
  balances: ProviderBalance[];
}

export interface ProviderConfig {
  baseURL: string;
  model: string;
  /** API key or account token from the host's secure storage. */
  credential?: string;
  /** Streaming fetch provided by the host (e.g. expo/fetch). */
  fetch: typeof fetch;
}

/** A thinking-effort level, as the AI SDK names it (`reasoning`). */
export type ReasoningEffort = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';

/** A model provider. `createModel` returns an AI SDK `LanguageModel` (typed loosely here). */
export interface ProviderDef {
  name: string;
  description: string;
  auth: ProviderAuth;
  defaultBaseURL: string;
  editableBaseURL?: boolean;
  models: ProviderModel[];
  defaultModel: string;
  /**
   * Thinking-effort levels the API takes, low to high (the AI SDK `reasoning` option, sent as
   * e.g. `reasoning_effort`). The user picks one in the model picker, or Auto: the provider's
   * default, with the lowest level for quick steps such as the next Copilot tap.
   */
  efforts?: readonly ReasoningEffort[];
  credentialHint?: string;
  listModels?: (config: ProviderConfig) => Promise<ProviderModel[]>;
  signIn?: () => Promise<string>;
  /** Read the account balance with the user's own credential (e.g. DeepSeek GET /user/balance). */
  balance?: (config: ProviderConfig) => Promise<ProviderAccount>;
  createModel: (config: ProviderConfig) => unknown;
}

export interface SpeechConfig {
  baseURL: string;
  model: string;
  /** API key from the host's secure storage. */
  credential?: string;
  /** The host's fetch (uploads `SpeechAudio.file` in a FormData). */
  fetch: typeof fetch;
  /** Open a WebSocket with request headers (for realtime services that authenticate in the handshake). */
  webSocket: (url: string, headers: Record<string, string>) => WebSocket;
}

/** A recording to transcribe: a local file the host recorded (16 kHz mono WAV unless `mimeType` says otherwise). */
export interface SpeechAudio {
  /** The recording as a Blob the host's `fetch` can upload (append it to a FormData). */
  file: Blob;
  uri: string;
  name: string;
  mimeType: string;
  durationMs?: number;
}

/** What a realtime service reports while the user talks. */
export interface SpeechStreamHandlers {
  /** The whole transcript so far (confirmed text plus the provisional tail), replacing the last one. */
  onText: (text: string) => void;
}

/** A live transcription session: the host sends audio as it is captured, then finishes. */
export interface SpeechStream {
  /** 100 ms of 16 kHz mono 16-bit little-endian PCM, base64. */
  send: (pcmBase64: string) => void;
  /** No more audio: resolves with the final transcript. */
  finish: () => Promise<string>;
  /** Drop the session without a result. */
  cancel: () => void;
}

/**
 * A speech-to-text service for the composer's voice input (bring your own key). The audio goes
 * from the phone straight to `baseURL`. Implement `stream` for a realtime service (text appears
 * while the user talks) or `transcribe` for one that takes a finished recording (the host sends
 * it in pieces cut at pauses, so most of it is done when the user stops).
 */
export interface SpeechProviderDef {
  name: string;
  description: string;
  defaultBaseURL: string;
  editableBaseURL?: boolean;
  models: { id: string; name: string; description?: string }[];
  defaultModel: string;
  credentialHint?: string;
  /** Where to get a key, shown under the field. */
  keyURL?: string;
  /**
   * Use the key of this plugin's model provider with this id (`PluginDef.providers`) instead of
   * a key of its own, e.g. DeepSeek speech-to-text with the DeepSeek chat key. The host then
   * asks for no separate key.
   */
  credentialFrom?: string;
  transcribe?: (config: SpeechConfig, audio: SpeechAudio, signal?: AbortSignal) => Promise<string>;
  stream?: (config: SpeechConfig, handlers: SpeechStreamHandlers) => Promise<SpeechStream>;
}

/** A document to recognise: a local file the user attached (`file` uploads in a FormData). */
export interface OcrDocument {
  file: Blob;
  uri: string;
  name: string;
  mimeType: string;
}

/** Text recognition (OCR) for scanned documents, with the key of one of the plugin's model providers. */
export interface OcrProviderDef {
  name: string;
  /** This plugin's model provider (`PluginDef.providers` key) whose address and key it uses. */
  credentialFrom: string;
  /** Recognised text in reading order, Markdown with `## Page n` headings per page. */
  recognize: (config: { baseURL: string; credential: string; fetch: typeof fetch }, doc: OcrDocument, signal?: AbortSignal) => Promise<string>;
}

export interface PluginDef {
  id: string;
  name: string;
  description: string;
  version: string;
  /** Requested model steps after a tool from this plugin is used. Host bounds: 10–60. */
  maxAgentSteps?: number;
  /** Icon name from the host's icon set (e.g. 'card', 'book', 'alarm'). */
  icon?: string;
  /** Part of the harness experience: always on, can't be disabled. */
  core?: boolean;
  /**
   * A learned skill (pku-harness docs/SELF-EVOLVING.md §4.3): an instruction-only document the
   * agent wrote. Listed in the loadable index without tools; `plugins.use` loads its instructions.
   */
  skill?: boolean;
  /** What the plugin needs from the device; unmet requirements hide it (see Capability). */
  requires?: Capability[];
  /**
   * PKU harness Cloud use (docs/CLOUD.md §2.2): services, what leaves the device (consent
   * sheet), E2E. Without `optional: true`, also list 'cloud' in `requires`.
   */
  cloud?: CloudManifest;
  /**
   * The plugin's own settings, which the user (its screen) and the agent (core `settings`
   * plugin) read and change through the host's settings registry, as `<plugin id>.<name>`
   * (./settings.ts). Not to be confused with `contributes.settings` (rows on the Settings page).
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  preferences?: Record<string, PluginPreferenceDef<any>>;
  /** Remote (MCP) plugin: where its tools run. Set by the host for installed remote plugins. */
  remote?: { url: string; server: string };
  /** Default per-effect modes; the user can change them. */
  defaultModes?: Partial<Record<ToolEffect, 'auto' | 'ask' | 'off'>>;
  /** Campus services or hosts this plugin talks to, shown to the user. */
  scopes: string[];
  tools: Record<string, ToolDef>;
  dataSources?: Record<string, DataSourceDef>;
  providers?: Record<string, ProviderDef>;
  /** Speech-to-text services for voice input, keyed by local id (host id: `<plugin>.<key>`). */
  speech?: Record<string, SpeechProviderDef>;
  /**
   * Text recognition for documents the phone can't read itself (scanned PDFs without a text
   * layer), keyed by local id. Used only when the user attaches such a file and the plugin's
   * `credentialFrom` provider has a key.
   */
  ocr?: Record<string, OcrProviderDef>;
  /** Extra guidance appended to the agent's system prompt. */
  instructions?: Dynamic<string>;
  /**
   * Request context (as in DeepSeek Harness's context plugins): called before each agent turn
   * with the user's message; returned text is shown to the model for that turn, marked as data.
   * Keep it short and relevant — it costs tokens on every request.
   */
  context?: (input: ContextInput) => Promise<string | undefined>;
  /** UI the plugin adds to the harness (screens, Settings rows), built from `HostUI`. */
  contributes?: Contributions;
  /**
   * Translations of this manifest's user-facing strings (the Chinese fields above are the
   * source). The host shows them when the app language matches; anything missing falls back
   * to Chinese. Tool descriptions and `instructions` are for the model and stay as they are.
   */
  i18n?: { en?: PluginTranslation };
  /**
   * Ids this plugin replaced (e.g. after merging plugins), so data stored by users keeps
   * working: the host resolves old plugin ids (settings, screens `/p/<old>/…`, widgets) to this
   * plugin and old tool ids to the new tools. Ids here never shadow a plugin that is installed.
   */
  legacy?: PluginLegacy;
}

export interface PluginLegacy {
  /** Old plugin ids now served by this plugin, e.g. ['campus-card', 'netfee']. */
  pluginIds?: string[];
  /** Old full tool id → tool name in this plugin, e.g. { 'campus-card.getBalance': 'cardBalance' }. */
  tools?: Record<string, string>;
  /** Old `<plugin>.<widget>` → widget key in this plugin's `contributes.widgets`. */
  widgets?: Record<string, string>;
}

export interface ContextInput {
  /** The user's latest message. */
  query: string;
  kv: KV;
  services: HostServices;
}

/**
 * Markers for context lines that retract a fact shown earlier (docs/AGENT-HARNESS.md §5.1).
 * `- [已删除] old` and `- [更正] old → new`: the host appends them only to chats whose history
 * still shows `old`, once. Fact texts must not contain the arrow.
 */
export const CONTEXT_MARK = { deleted: '[已删除]', corrected: '[更正]', arrow: ' → ' } as const;

export function definePlugin(def: PluginDef): PluginDef {
  return def;
}

export function defineTool<I extends z.ZodType, O>(def: ToolDef<I, O>): ToolDef {
  return def as unknown as ToolDef;
}

export type { Binding, Widget, WidgetSize, UISpec };
