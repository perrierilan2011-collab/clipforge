import crypto from 'node:crypto';
import { translate, type TranslationKey } from '../../shared/i18n';
import { getSocialPlatform, socialText } from '../../shared/social';
import type {
  SocialAccount,
  SocialAccountInput,
  SocialFolder,
  SocialFolderInput,
  SocialJob,
  SocialOverview,
  SocialPublishRequest,
  SocialSettings,
} from '../../shared/types';
import { addHistory, getClipRow, getProject, updateProject } from '../db';
import { appToast, broadcast, notifyOs } from '../events';
import { log } from '../logger';
import { getSettings } from '../settings';
import { publishClipToAccount, testSocialAccount } from './adapters';
import {
  countPublishedForAccountSince,
  deleteSocialAccount,
  deleteSocialFolder,
  getDueSocialJobs,
  getSocialAccount,
  getSocialFolder,
  getSocialJob,
  hasBlockingSocialJob,
  insertSocialJob,
  latestSocialJobAt,
  listSocialAccounts,
  listSocialFolders,
  listSocialJobs,
  markSocialAccountPublished,
  recoverInterruptedPublishing,
  saveSocialAccount,
  saveSocialFolder,
  setSocialAccountEnabled,
  setSocialAccountError,
  updateSocialJob,
} from './store';

interface EnqueueOptions {
  accountIds?: string[];
  immediate?: boolean;
  manual?: boolean;
}

function tr(key: TranslationKey, vars?: Record<string, string | number>): string {
  return translate(getSettings().language, key, vars);
}

function clampDelay(seconds: number, fallback = 60): number {
  if (!Number.isFinite(seconds)) return fallback;
  return Math.max(0, Math.min(604800, Math.round(seconds)));
}

function normalizeTags(tags: string[]): string[] {
  const out: string[] = [];
  for (const raw of tags) {
    const tag = String(raw ?? '').trim().replace(/^#+/, '').replace(/\s+/g, '');
    if (!tag) continue;
    const value = `#${tag}`;
    if (!out.includes(value)) out.push(value);
    if (out.length >= 40) break;
  }
  return out;
}

function renderTemplate(
  template: string,
  clip: NonNullable<ReturnType<typeof getClipRow>>,
  projectTitle: string,
  extraHashtags: string[],
): string {
  const tags = normalizeTags([...clip.hashtags, ...extraHashtags]);
  const values: Record<string, string> = {
    title: clip.title || clip.name,
    hook: clip.hook || '',
    description: clip.description || '',
    hashtags: tags.join(' '),
    project: projectTitle,
    clip: clip.name,
    date: new Date().toLocaleDateString(),
  };
  let text = template || '';
  for (const [key, value] of Object.entries(values)) {
    text = text.split(`{${key}}`).join(value);
  }
  // Remove unresolved placeholders rather than leaking them into a caption.
  text = text.replace(/\{[a-z_]+\}/gi, '');
  return text.replace(/[ \t]+\n/g, '\n').replace(/\n{4,}/g, '\n\n\n').trim();
}

function socialSettings(): SocialSettings {
  return getSettings().socialSettings;
}

class SocialPublishingManager {
  private timer: NodeJS.Timeout | null = null;
  private started = false;
  private ticking = false;
  private kickTimer: NodeJS.Timeout | null = null;

  init(): void {
    if (this.started) return;
    this.started = true;
    const recovered = recoverInterruptedPublishing();
    if (recovered > 0) log('warn', 'social', `${recovered} publication(s) interrompue(s) remise(s) en file.`);
    this.timer = setInterval(() => void this.tick(), 15000);
    this.timer.unref?.();
    // Let the app finish booting before talking to remote APIs.
    this.kickTimer = setTimeout(() => void this.tick(), 6000);
    this.kickTimer.unref?.();
  }

  shutdown(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.kickTimer) clearTimeout(this.kickTimer);
    this.timer = null;
    this.kickTimer = null;
    this.started = false;
  }

  overview(): SocialOverview {
    return {
      accounts: listSocialAccounts(),
      folders: listSocialFolders(),
      jobs: listSocialJobs(300),
      settings: socialSettings(),
    };
  }

  emit(): void {
    broadcast('social:update', this.overview());
  }

  saveAccount(input: SocialAccountInput): SocialAccount {
    const account = saveSocialAccount(input);
    this.emit();
    return account;
  }

  setAccountEnabled(id: string, enabled: boolean): void {
    setSocialAccountEnabled(id, enabled);
    if (!enabled) {
      // Pending jobs remain scheduled but won't run until the account is enabled again.
    }
    this.emit();
  }

  deleteAccount(id: string): void {
    deleteSocialAccount(id);
    this.emit();
  }

  async testAccount(id: string): Promise<{ ok: boolean; message: string }> {
    const account = getSocialAccount(id);
    if (!account) return { ok: false, message: tr('social.err.accountMissing') };
    const result = await testSocialAccount(account);
    setSocialAccountError(id, result.ok ? null : result.message);
    this.emit();
    return result;
  }

  saveFolder(input: SocialFolderInput): SocialFolder {
    const folder = saveSocialFolder(input);
    this.emit();
    return folder;
  }

  deleteFolder(id: string): void {
    deleteSocialFolder(id);
    this.emit();
    broadcast('data:changed', { kind: 'projects' });
  }

  updateProjectFolder(projectId: string, folderId: string | null): void {
    const project = getProject(projectId);
    if (!project) throw new Error(tr('err.noProject'));
    const normalized = folderId && getSocialFolder(folderId) ? folderId : null;
    updateProject(projectId, { folderId: normalized });
    broadcast('data:changed', { kind: 'projects', projectId });
    this.emit();
  }

  /** Called by the render pipeline once a clip is ready. */
  enqueueClip(clipId: string, options: EnqueueOptions = {}): number {
    const clip = getClipRow(clipId);
    if (!clip || clip.status !== 'ready') return 0;
    if (!clip.filePath) return 0;
    const project = getProject(clip.projectId);
    if (!project) return 0;
    const settings = socialSettings();
    const manual = options.manual === true;
    if (!settings.enabled && !manual) return 0;

    const folder = project.folderId ? getSocialFolder(project.folderId) : null;
    let accountIds: string[];
    if (options.accountIds && options.accountIds.length > 0) {
      accountIds = options.accountIds;
    } else if (folder?.accountIds.length) {
      accountIds = folder.accountIds;
    } else if (manual) {
      accountIds = listSocialAccounts().filter((account) => account.enabled).map((account) => account.id);
    } else {
      accountIds = [];
    }
    if (accountIds.length === 0) return 0;
    if (!manual) {
      if (!folder || !folder.enabled || !folder.autoPublish) return 0;
    }

    const now = Date.now();
    const gap = clampDelay(folder?.delaySeconds ?? settings.defaultDelaySeconds);
    const jitter = clampDelay(folder?.jitterSeconds ?? settings.defaultJitterSeconds, 0);
    const startDelay = clampDelay(folder?.startDelaySeconds ?? settings.defaultStartDelaySeconds, 0);
    const titleTemplate = folder?.titleTemplate || '{title}';
    const captionTemplate = folder?.captionTemplate || '{hook}\n\n{hashtags}';
    const extraHashtags = folder?.extraHashtags ?? [];
    let created = 0;

    for (const accountId of accountIds) {
      const account = getSocialAccount(accountId);
      if (!account || !account.enabled) continue;
      if (hasBlockingSocialJob(clip.id, accountId)) continue;
      let scheduledAt = options.immediate ? now : now + startDelay * 1000;
      if (!options.immediate) {
        const lastAt = latestSocialJobAt(accountId);
        if (lastAt > 0) {
          const randomJitter = jitter > 0 ? crypto.randomInt(0, jitter + 1) * 1000 : 0;
          scheduledAt = Math.max(scheduledAt, lastAt + gap * 1000 + randomJitter);
        }
      }
      const job: SocialJob = {
        id: crypto.randomUUID(),
        clipId: clip.id,
        projectId: project.id,
        accountId,
        folderId: folder?.id ?? null,
        manual,
        status: 'scheduled',
        scheduledAt,
        startedAt: null,
        finishedAt: null,
        attempts: 0,
        error: null,
        remoteUrl: null,
        title: renderTemplate(titleTemplate, clip, project.title, extraHashtags),
        caption: renderTemplate(captionTemplate, clip, project.title, extraHashtags),
        createdAt: now,
        updatedAt: now,
      };
      insertSocialJob(job);
      created++;
    }

    if (created > 0) {
      addHistory(project.id, 'publish-queued', `${created} publication(s) planifiée(s) for clip ${clip.name}`);
      if (manual) {
        appToast(
          'success',
          tr('social.toast.queued'),
          tr('social.toast.queuedBody', { n: created }),
        );
      }
      this.emit();
      void this.tick();
    } else if (manual) {
      appToast('info', tr('social.toast.alreadyQueued'), tr('social.toast.alreadyQueuedBody'));
    }
    return created;
  }

  publishNow(request: SocialPublishRequest): number {
    return this.enqueueClip(request.clipId, {
      accountIds: request.accountIds,
      immediate: request.immediate !== false,
      manual: true,
    });
  }

  retryJob(id: string): void {
    const job = getSocialJob(id);
    if (!job) return;
    if (job.status !== 'failed' && job.status !== 'cancelled') return;
    updateSocialJob(id, {
      status: 'scheduled',
      scheduledAt: Date.now(),
      error: null,
      finishedAt: null,
      attempts: 0,
    });
    this.emit();
    void this.tick();
  }

  cancelJob(id: string): void {
    const job = getSocialJob(id);
    if (!job || job.status !== 'scheduled') return;
    updateSocialJob(id, { status: 'cancelled', finishedAt: Date.now(), error: tr('social.job.cancelledByUser') });
    this.emit();
  }

  async tick(): Promise<void> {
    if (this.ticking) return;
    const settings = socialSettings();
    this.ticking = true;
    try {
      // When automatic publishing is disabled, only explicit "publish now"
      // jobs are processed. They must never be blocked by the master switch.
      const manualOnly = !settings.enabled;
      // Process a short batch; each upload can take a long time, so the next
      // scheduled job will naturally be picked by the following tick.
      for (let i = 0; i < 3; i++) {
        const due = getDueSocialJobs(Date.now(), 1, manualOnly);
        if (due.length === 0) break;
        await this.process(due[0]);
      }
    } catch (err) {
      log('error', 'social', 'Publishing tick failed', err);
    } finally {
      this.ticking = false;
    }
  }

  private async process(job: SocialJob): Promise<void> {
    const current = getSocialJob(job.id);
    if (!current || current.status !== 'scheduled') return;
    const manual = current.manual === true;
    const account = getSocialAccount(current.accountId);
    if (!account) {
      updateSocialJob(current.id, {
        status: 'failed',
        finishedAt: Date.now(),
        error: tr('social.err.accountMissing'),
      });
      this.emit();
      return;
    }
    if (!account.enabled) {
      // Keep the job in the queue: re-enabling the account resumes it.
      updateSocialJob(current.id, {
        status: 'scheduled',
        scheduledAt: Date.now() + 60 * 60 * 1000,
        error: tr('social.err.accountPaused'),
      });
      this.emit();
      return;
    }
    const clip = getClipRow(current.clipId);
    const project = getProject(current.projectId);
    if (!clip || clip.status !== 'ready' || !clip.filePath) {
      updateSocialJob(current.id, {
        status: 'failed',
        finishedAt: Date.now(),
        error: tr('social.err.clipMissing'),
      });
      this.emit();
      return;
    }
    if (!project) {
      updateSocialJob(current.id, {
        status: 'failed',
        finishedAt: Date.now(),
        error: tr('err.noProject'),
      });
      this.emit();
      return;
    }

    const folder = current.folderId ? getSocialFolder(current.folderId) : project.folderId ? getSocialFolder(project.folderId) : null;
    // A folder pause and the daily cap apply to automatic publishing only.
    // "Publish now" is explicit and must stay immediate.
    if (!manual && folder && !folder.enabled) {
      updateSocialJob(current.id, {
        status: 'scheduled',
        scheduledAt: Date.now() + 60 * 60 * 1000,
        error: tr('social.err.folderPaused'),
      });
      this.emit();
      return;
    }
    const maxPerDay = manual ? 0 : folder?.maxPerDay ?? socialSettings().defaultMaxPerDay;
    if (maxPerDay > 0) {
      const dayStart = new Date();
      dayStart.setHours(0, 0, 0, 0);
      if (countPublishedForAccountSince(account.id, dayStart.getTime()) >= maxPerDay) {
        const nextDay = new Date(dayStart);
        nextDay.setDate(nextDay.getDate() + 1);
        nextDay.setMinutes(nextDay.getMinutes() + 5);
        updateSocialJob(current.id, {
          status: 'scheduled',
          scheduledAt: nextDay.getTime(),
          error: tr('social.err.dailyLimit', { n: maxPerDay }),
        });
        this.emit();
        return;
      }
    }

    updateSocialJob(current.id, {
      status: 'publishing',
      startedAt: Date.now(),
      error: null,
    });
    this.emit();

    try {
      const result = await publishClipToAccount({
        account,
        folder,
        clip,
        project,
        title: current.title || clip.title || clip.name,
        caption: current.caption || clip.description || clip.hook || clip.title,
      });
      updateSocialJob(current.id, {
        status: 'published',
        finishedAt: Date.now(),
        remoteUrl: result.remoteUrl,
        error: null,
      });
      markSocialAccountPublished(account.id);
      addHistory(project.id, 'published', `${clip.name} publié sur ${account.name}`);
      if (socialSettings().notifyOnPublish) {
        appToast('success', tr('social.toast.published'), `${clip.name} · ${account.name}`);
        notifyOs(tr('social.toast.published'), `${clip.name} · ${account.name}`);
      }
      this.emit();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const attempts = current.attempts + 1;
      const retryLimit = Math.max(0, socialSettings().retryLimit);
      const finalFailure = attempts > retryLimit;
      setSocialAccountError(account.id, message.slice(0, 500));
      if (finalFailure) {
        updateSocialJob(current.id, {
          status: 'failed',
          attempts,
          finishedAt: Date.now(),
          error: message.slice(0, 2000),
        });
        addHistory(project.id, 'publish-failed', `Échec de publication de ${clip.name} sur ${account.name} : ${message}`);
        appToast('error', tr('social.toast.failed'), `${clip.name} · ${account.name} : ${message.slice(0, 220)}`);
      } else {
        const delayMs = Math.max(1, socialSettings().retryDelayMinutes) * 60 * 1000;
        updateSocialJob(current.id, {
          status: 'scheduled',
          attempts,
          scheduledAt: Date.now() + delayMs,
          error: message.slice(0, 2000),
        });
      }
      log('warn', 'social', `Publish failed for ${clip.name} -> ${account.name}`, err);
      this.emit();
    }
  }
}

export const publishing = new SocialPublishingManager();

export function socialPlatformLabel(platform: string): string {
  const definition = getSocialPlatform(platform);
  return definition?.name ?? platform;
}

export function socialAccountLabel(account: SocialAccount): string {
  return `${socialPlatformLabel(account.platform)} · ${account.name}`;
}

export function socialFolderSummary(folder: SocialFolder): string {
  return `${folder.name} (${folder.accountIds.length})`;
}

export function socialFieldHelp(platform: string): string {
  const definition = getSocialPlatform(platform);
  if (!definition?.helpUrl) return '';
  return socialText(definition.description, getSettings().language);
}
