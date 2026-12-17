// Shared domain types used by the main process, preload and renderer.

export type Locale = 'fr' | 'en';
export type AspectRatio = '9:16' | '16:9' | '1:1';
export type Quality = '720p' | '1080p' | 'original';
export type ClipStyle = 'auto' | 'hook' | 'interesting' | 'funny' | 'important' | 'emotional' | 'punchlines';
export type HwAccel = 'auto' | 'nvenc' | 'amf' | 'qsv' | 'cpu';
export type WhisperModelId = 'tiny' | 'base' | 'small' | 'medium' | 'large-v3';
export type SourceType = 'youtube' | 'file';

export type MontageIntensity = 'off' | 'soft' | 'dynamic';

export type MusicMode = 'none' | 'auto' | 'genre';
export type MusicGenre = 'calm' | 'cinematic' | 'upbeat' | 'emotional' | 'lofi';

/** Background music bed mixed under the original voice. */
export interface MusicOptions {
  /** none = original audio only, auto = Lia picks a mood, genre = user choice. */
  mode: MusicMode;
  genre: MusicGenre;
  /** Music level relative to the voice (0.04 – 0.4). */
  volume: number;
}

export interface EffectsOptions {
  /** Slow cinematic push-in across the clip. */
  zoom: boolean;
  fade: boolean;
  vignette: boolean;
  /** AI-driven rhythmic punch-ins synced to sentence and emphasis timing. */
  montage: MontageIntensity;
}

export interface GenerationParams {
  clipCount: number;
  clipDuration: number;
  aspect: AspectRatio;
  quality: Quality;
  style: ClipStyle;
  reframe: 'auto' | 'center';
  effects: EffectsOptions;
  music: MusicOptions;
  subtitlesEnabled: boolean;
  subtitlePreset: string;
  /** Per-project subtitle overrides (font, colors, position…). */
  subtitleStyle?: SubtitleStyle | null;
  reviewBeforeRender: boolean;
}

export interface SubtitleStyle {
  preset: string;
  font: string;
  /** Font size in pixels for a 1080p reference (scaled with the output height). */
  fontSize: number;
  bold: boolean;
  uppercase: boolean;
  color: string;
  highlightColor: string;
  outlineColor: string;
  outlineWidth: number;
  shadow: number;
  position: 'top' | 'center' | 'bottom';
  /** Vertical anchor, percentage of frame height (0 = top, 100 = bottom). */
  positionY: number;
  maxWords: number;
  background: boolean;
  backgroundColor: string;
  /** 0-100 */
  backgroundOpacity: number;
  animation: boolean;
  letterSpacing: number;
}

export interface Settings {
  language: Locale;
  clipsDir: string;
  exportQuality: Quality;
  defaultAspect: AspectRatio;
  defaultFormat: AspectRatio;
  defaultClipCount: number;
  defaultClipDuration: number;
  defaultStyle: ClipStyle;
  whisperModel: WhisperModelId;
  whisperLanguage: string;
  whisperDevice: 'auto' | 'cpu' | 'cuda';
  whisperCompute: 'auto' | 'int8' | 'float16' | 'int8_float16';
  ollamaPort: number;
  ollamaModel: string;
  ollamaTemperature: number;
  ollamaEnabled: boolean;
  hwAccel: HwAccel;
  concurrentJobs: number;
  launchAtLogin: boolean;
  notifications: boolean;
  subtitleStyle: SubtitleStyle;
  /** User-created subtitle presets, unlimited. */
  customPresets: CustomSubtitlePreset[];
  /** Automatic multi-network publishing configuration. */
  socialSettings: SocialSettings;
  autoResume: boolean;
  keepSourceFiles: boolean;
  updateFeedUrl: string;
  setupCompleted: boolean;
  firstRunDone: boolean;
  welcomeSeen: boolean;
}

export interface CustomSubtitlePreset {
  /** `custom:<uuid>` */
  id: string;
  name: string;
  style: SubtitleStyle;
  createdAt: number;
}

export interface SubtitleStyleGenerationInput {
  title?: string;
  text?: string;
  aspect?: AspectRatio;
  locale?: Locale;
}

export interface SubtitleStyleGenerationResult {
  style: SubtitleStyle;
  name: string;
  engine: 'ollama' | 'local';
  note?: string;
}

/* ---------- Social publishing ---------- */

export type SocialPlatformId =
  | 'youtube'
  | 'tiktok'
  | 'instagram'
  | 'facebook'
  | 'x'
  | 'threads'
  | 'linkedin'
  | 'discord'
  | 'telegram'
  | 'webhook';

export type SocialPlatformFieldType = 'text' | 'password' | 'url' | 'textarea' | 'select';

export interface SocialPlatformField {
  key: string;
  label: { fr: string; en: string };
  placeholder?: string;
  help?: { fr: string; en: string };
  type: SocialPlatformFieldType;
  secret?: boolean;
  required?: boolean;
  options?: { value: string; label: { fr: string; en: string } }[];
}

export interface SocialPlatformDefinition {
  id: SocialPlatformId;
  name: string;
  tagline: { fr: string; en: string };
  description: { fr: string; en: string };
  color: string;
  helpUrl?: string;
  fields: SocialPlatformField[];
}

/** An account exposed to the renderer. Secrets are never sent back. */
export interface SocialAccount {
  id: string;
  platform: SocialPlatformId;
  name: string;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
  lastPublishedAt: number | null;
  lastError: string | null;
  /** Non-secret field values (selects, ids, public URLs…). */
  fields: Record<string, string>;
  /** Keys of secret/configured fields, used to show "configured" state. */
  configuredFields: string[];
}

export interface SocialAccountInput {
  id?: string;
  platform: SocialPlatformId;
  name: string;
  fields: Record<string, string>;
  enabled?: boolean;
}

export interface SocialFolder {
  id: string;
  name: string;
  description: string;
  accountIds: string[];
  enabled: boolean;
  autoPublish: boolean;
  /** Minimum delay between two publications on the same account, in seconds. */
  delaySeconds: number;
  /** Random extra delay added to each publication, in seconds. */
  jitterSeconds: number;
  /** Delay before the first publication after a clip is ready, in seconds. */
  startDelaySeconds: number;
  /** Max publications per account per day. 0 = unlimited. */
  maxPerDay: number;
  titleTemplate: string;
  captionTemplate: string;
  extraHashtags: string[];
  createdAt: number;
  updatedAt: number;
}

export type SocialFolderInput = Omit<SocialFolder, 'id' | 'createdAt' | 'updatedAt'> & { id?: string };

export type SocialJobStatus = 'scheduled' | 'publishing' | 'published' | 'failed' | 'cancelled';

export interface SocialJob {
  id: string;
  clipId: string;
  projectId: string;
  accountId: string;
  folderId: string | null;
  /** True when the job was started by the user instead of the automatic pipeline. */
  manual: boolean;
  status: SocialJobStatus;
  scheduledAt: number;
  startedAt: number | null;
  finishedAt: number | null;
  attempts: number;
  error: string | null;
  remoteUrl: string | null;
  title: string;
  caption: string;
  createdAt: number;
  updatedAt: number;
}

export interface SocialJobView extends SocialJob {
  clipName: string;
  clipTitle: string;
  projectTitle: string;
  thumbnailPath: string | null;
  accountName: string;
  platform: SocialPlatformId;
}

export interface SocialSettings {
  enabled: boolean;
  defaultDelaySeconds: number;
  defaultJitterSeconds: number;
  defaultStartDelaySeconds: number;
  defaultMaxPerDay: number;
  retryLimit: number;
  retryDelayMinutes: number;
  notifyOnPublish: boolean;
}

export interface SocialOverview {
  accounts: SocialAccount[];
  folders: SocialFolder[];
  jobs: SocialJobView[];
  settings: SocialSettings;
}

export interface SocialPublishRequest {
  clipId: string;
  accountIds?: string[];
  immediate?: boolean;
}

export interface WordTiming {
  start: number;
  end: number;
  word: string;
}

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
  words: WordTiming[];
}

export interface Transcript {
  language: string;
  languageProbability: number;
  duration: number;
  text: string;
  segments: TranscriptSegment[];
  words: WordTiming[];
  model: string;
}

export interface SourceMeta {
  title: string;
  duration: number;
  uploader?: string;
  thumbnailUrl?: string;
  webpageUrl?: string;
  width?: number;
  height?: number;
  fps?: number;
  hasAudio?: boolean;
  videoCodec?: string;
  fileSize?: number;
  sourceType: SourceType;
  availability?: string;
  thumbnailPath?: string;
}

export type ProjectStatus =
  | 'queued'
  | 'running'
  | 'paused'
  | 'awaiting_review'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface Project {
  id: string;
  title: string;
  sourceType: SourceType;
  sourceUrl: string | null;
  sourcePath: string | null;
  thumbnailPath: string | null;
  duration: number;
  width: number;
  height: number;
  fps: number;
  status: ProjectStatus;
  currentStep: number;
  progress: number;
  error: string | null;
  params: GenerationParams;
  sourceMeta: SourceMeta | null;
  workspaceDir: string;
  transcriptPath: string | null;
  analysisEngine: string | null;
  clipCount: number;
  /** Social folder that receives every clip rendered by this project. */
  folderId: string | null;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
}

export interface PassageAlternatives {
  titles: string[];
  hooks: string[];
  descriptions: string[];
  hashtags: string[][];
}

/**
 * Manual framing for a clip. Zoom is relative to the native crop for the
 * requested aspect ratio; offsets are normalized (-1..1) inside the available
 * pan range. A null edit means "use the project's reframing mode".
 */
export interface ClipEdit {
  mode: 'auto' | 'manual';
  zoom: number;
  offsetX: number;
  offsetY: number;
}

/* ---------- AI montage plan ---------- */

export type ClipLayout = 'single' | 'split-vertical';
export type MontagePacing = 'calm' | 'balanced' | 'energetic';
export type MontageTransition = 'cut' | 'fade' | 'flash';

export interface MontageCut {
  /** Time relative to the start of the clip, in seconds. */
  at: number;
  /** Target zoom factor for the cut (1.04 – 1.45). */
  zoom: number;
}

/**
 * Professional edit plan produced by the AI (or by the local heuristic).
 * The AI may suggest a music mood, but the final audio choice always follows
 * the project's MusicOptions (none / auto / explicit genre).
 */
export interface PassageMontage {
  layout: ClipLayout;
  pacing: MontagePacing;
  cuts: MontageCut[];
  transition: MontageTransition;
  /** Music mood suggested by Lia for this passage. */
  music?: MusicGenre;
  /** Short human-readable reason for the layout/pacing choice. */
  note?: string;
}

/* ---------- Studio timeline editing (CapCut-style) ---------- */

export type StudioTransition = 'cut' | 'fade' | 'flash';
export type StudioLayout = 'source' | 'split-vertical';
export type StudioOverlayAnimation = 'none' | 'fade' | 'pop' | 'slide';

export type StudioFilterPreset =
  | 'none'
  | 'vivid'
  | 'cinematic'
  | 'warm'
  | 'cool'
  | 'mono'
  | 'vintage'
  | 'dreamy';

export interface StudioSegment {
  id: string;
  /** Source range inside the base clip timeline, in seconds. */
  start: number;
  end: number;
  /** Playback speed multiplier (0.25 – 4). */
  speed: number;
  /** Per-segment audio volume multiplier (0 – 2). */
  volume: number;
  /** Punch-in zoom on this segment (1 – 2.5). */
  zoom: number;
  /** Normalized framing offset (-1 – 1). */
  offsetX: number;
  offsetY: number;
  /** Transition INTO this segment from the previous one. */
  transition: StudioTransition;
}

export interface StudioOverlay {
  id: string;
  text: string;
  /** Times on the edited output timeline, in seconds. */
  start: number;
  end: number;
  /** Center position as a percentage of the frame. */
  x: number;
  y: number;
  font: string;
  /** Font size relative to a 1080p frame height. */
  fontSize: number;
  color: string;
  outlineColor: string;
  outlineWidth: number;
  bold: boolean;
  italic: boolean;
  uppercase: boolean;
  background: boolean;
  backgroundColor: string;
  backgroundOpacity: number;
  /** Rotation in degrees (-45 – 45). */
  rotation: number;
  animation: StudioOverlayAnimation;
}

export interface StudioAudio {
  originalVolume: number;
  muted: boolean;
  musicPath: string | null;
  musicName: string | null;
  musicVolume: number;
  musicStart: number;
  musicLoop: boolean;
}

export interface StudioAdjustments {
  preset: StudioFilterPreset;
  /** -0.5 .. 0.5 */
  brightness: number;
  /** 0.5 .. 2 */
  contrast: number;
  /** 0 .. 2.5 */
  saturation: number;
  flipH: boolean;
  flipV: boolean;
  vignette: boolean;
  fade: boolean;
  /** Warm (+) to cool (-) color temperature, -1 .. 1. */
  temperature: number;
  /** Subtle film grain. */
  grain: boolean;
  /** Animated progress bar along the bottom edge. */
  progressBar: boolean;
}

export interface ClipStudio {
  version: 2;
  /** Duration of the untouched base clip the segments refer to. */
  sourceDuration: number;
  segments: StudioSegment[];
  overlays: StudioOverlay[];
  audio: StudioAudio;
  adjustments: StudioAdjustments;
  /** Master layout: original frame or creative split-screen. */
  layout: StudioLayout;
  updatedAt: number;
}

/* ---------- Font library ---------- */

export interface InstalledFontInfo {
  id: string;
  family: string;
  category: string;
  filePath: string;
  sizeBytes: number;
  installedAt: number;
}

export interface FontInstallState {
  installing: boolean;
  total: number;
  completed: number;
  failed: number;
  currentFamily: string | null;
  downloadedBytes: number;
  totalBytes: number;
}

export interface FontLibrarySnapshot {
  installed: InstalledFontInfo[];
  state: FontInstallState;
  catalogCount: number;
}

export interface FontInstallSelection {
  group?: string;
  ids?: string[];
}

export interface Passage {
  id: string;
  projectId: string;
  index: number;
  start: number;
  end: number;
  title: string;
  hook: string;
  score: number;
  reason: string;
  description: string;
  hashtags: string[];
  alternatives: PassageAlternatives;
  selected: boolean;
  edited: boolean;
  source: 'ai' | 'heuristic';
  edit: ClipEdit | null;
  /** AI edit plan (layout, cuts, pacing). Null for legacy rows. */
  montage?: PassageMontage | null;
}

export interface Clip {
  id: string;
  projectId: string;
  passageId: string | null;
  name: string;
  filePath: string;
  thumbnailPath: string | null;
  duration: number;
  width: number;
  height: number;
  aspect: AspectRatio;
  quality: Quality;
  format: 'mp4';
  title: string;
  hook: string;
  description: string;
  hashtags: string[];
  createdAt: number;
  sizeBytes: number;
  status: 'ready' | 'rendering' | 'error';
  error: string | null;
  analysisEngine: string | null;
  stylePreset: string | null;
}

export interface CropKeyframe {
  t: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RenderParams {
  sourcePath: string;
  sourceWidth: number;
  sourceHeight: number;
  sourceFps: number;
  start: number;
  end: number;
  aspect: AspectRatio;
  quality: Quality;
  style: ClipStyle;
  reframe: 'auto' | 'center';
  effects: EffectsOptions;
  subtitleStyle: SubtitleStyle;
  subtitlesEnabled: boolean;
  outputWidth: number;
  outputHeight: number;
  hasAudio: boolean;
  edit: ClipEdit | null;
  /** AI montage plan used for this render (split-screen, cuts…). */
  montage?: PassageMontage | null;
  /** Music bed used for this render, if any. */
  music?: { genre: MusicGenre; volume: number } | null;
  /** CapCut-style timeline edit applied on top of the rendered clip. */
  studio?: ClipStudio | null;
}

export interface ClipDetail extends Clip {
  captions: WordTiming[];
  renderParams: RenderParams | null;
  passageStart: number;
  passageEnd: number;
  projectTitle: string;
  /** Saved studio timeline edit, if any. */
  studio: ClipStudio | null;
  /** Untouched clip copy used as the source for the studio preview. */
  studioBasePath: string | null;
}

export type JobStatus = 'queued' | 'running' | 'paused' | 'awaiting_review' | 'completed' | 'failed' | 'cancelled';

export interface QueueTask {
  id: string;
  projectId: string;
  projectTitle: string;
  sourceType: SourceType;
  thumbnailPath: string | null;
  status: JobStatus;
  step: number;
  progress: number;
  stepDetail: string | null;
  error: string | null;
  createdAt: number;
  startedAt: number | null;
  finishedAt: number | null;
  interrupted: boolean;
  /** Transient state exposed to the UI while a pause/cancel request is being processed. */
  pendingAction?: 'pause' | 'cancel' | null;
}

export interface TranscriptLightSegment {
  start: number;
  end: number;
  text: string;
}

export interface ProjectDetail {
  project: Project;
  task: QueueTask | null;
  passages: Passage[];
  clips: Clip[];
  transcriptSegments: TranscriptLightSegment[];
  transcriptLanguage: string | null;
}

/* ---------- Dependencies & services ---------- */

export type DepId = 'ffmpeg' | 'ytdlp' | 'python' | 'whisper' | 'ollama';

export type DepState = 'missing' | 'installing' | 'ready' | 'error';

export interface DepStatus {
  id: DepId;
  status: DepState;
  version: string | null;
  detail: string | null;
  error: string | null;
  required: boolean;
}

export interface ModelInfo {
  id: string;
  label: string;
  sizeBytes: number;
  installed: boolean;
  description?: string;
  recommended?: boolean;
}

export interface InstallTask {
  key: string;
  label: string;
  status: 'pending' | 'running' | 'done' | 'error' | 'cancelled';
  progress: number;
  progressLabel: string | null;
  error: string | null;
}

export interface DepsSnapshot {
  components: DepStatus[];
  whisperModels: ModelInfo[];
  ollamaModels: ModelInfo[];
  installQueue: InstallTask[];
  installing: boolean;
}

export type ServicesStatus = 'stopped' | 'starting' | 'running' | 'error';

export interface ServiceComponent {
  state: 'idle' | 'starting' | 'ready' | 'warning' | 'error';
  detail: string;
}

export interface ServicesState {
  status: ServicesStatus;
  message: string | null;
  currentAction: string | null;
  ffmpeg: ServiceComponent;
  whisper: ServiceComponent;
  ollama: ServiceComponent;
  ytdlp: ServiceComponent;
  hwEncoder: string | null;
  updatedAt: number;
}

export interface Stats {
  videosProcessed: number;
  clipsGenerated: number;
  activeJobs: number;
  queuedJobs: number;
  diskUsedBytes: number;
  diskFreeBytes: number;
  diskTotalBytes: number;
  tempBytes: number;
  dataDirBytes: number;
  clipsDir: string;
}

export interface AppInfo {
  version: string;
  userData: string;
  clipsDir: string;
  fontsDir: string;
  runtimeDir: string;
  modelsDir: string;
  logsDir: string;
  isPackaged: boolean;
  platform: string;
}

export interface InstallerPreferences {
  profile?: string;
  quality?: string;
}

export interface UpdateResult {
  status: 'disabled' | 'up-to-date' | 'available' | 'error';
  currentVersion: string;
  latestVersion?: string;
  downloadUrl?: string;
  notes?: string;
  message?: string;
}

/* ---------- Source validation ---------- */

export interface SourceValidation {
  ok: boolean;
  error?: string;
  sourceType: SourceType;
  sourceUrl?: string;
  filePath?: string;
  meta?: SourceMeta;
  needsLocalFile?: boolean;
}

export interface NewProjectInput {
  /** Custom project name. Falls back to the source title when empty. */
  title?: string;
  /** Optional social folder used to auto-publish the generated clips. */
  folderId?: string | null;
  source: {
    type: SourceType;
    url?: string;
    filePath?: string;
    rightsConfirmed: boolean;
  };
  meta: SourceMeta;
  params: GenerationParams;
}

export interface PreviewPayload {
  projectId: string;
  passageId: string | null;
  start: number;
  end: number;
  params: GenerationParams;
  subtitleStyle: SubtitleStyle;
  edit?: ClipEdit | null;
  montage?: PassageMontage | null;
}

export interface PreviewResult {
  ok: boolean;
  filePath?: string;
  error?: string;
}

export interface ClipUpdatePatch {
  name?: string;
  title?: string;
  hook?: string;
  description?: string;
  hashtags?: string[];
}

/* ---------- ClipForge account (Supabase) ---------- */

export interface AccountUser {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
}

export interface AccountState {
  configured: boolean;
  siteUrl: string;
  accountPageUrl: string;
  extensionPageUrl: string;
  signedIn: boolean;
  user: AccountUser | null;
  expiresAt: number | null;
  browserPending: boolean;
}

export interface AccountActionResult {
  ok: boolean;
  message?: string;
  needsConfirmation?: boolean;
}

export interface AccountPendingConnection {
  platform: SocialPlatformId;
  name: string;
  missing: string[];
  status: string;
}

export interface AccountSyncResult {
  ok: boolean;
  imported: string[];
  updated: string[];
  pending: AccountPendingConnection[];
  message?: string;
}

/* ---------- Events ---------- */

export type AppEventMap = {
  'account:update': AccountState;
  'deps:update': DepsSnapshot;
  'services:update': ServicesState;
  'queue:update': QueueTask[];
  'data:changed': { kind: 'projects' | 'clips' | 'stats' | 'passages' | 'social'; projectId?: string; clipId?: string };
  'social:update': SocialOverview;
  'fonts:update': FontLibrarySnapshot;
  'install:done': { ok: boolean };
  'toast': { kind: 'info' | 'success' | 'error' | 'warning'; title: string; message?: string };
  'navigate': { page: string; projectId?: string };
  'notification': { title: string; body: string };
};
