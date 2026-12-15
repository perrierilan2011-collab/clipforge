import { translate, type TranslationKey } from '../shared/i18n';
import type { Project, QueueTask } from '../shared/types';
import {
  countClipsByProject,
  deleteQueueTask,
  getProject,
  getQueueTask,
  getQueueTaskByProject,
  getQueueTaskOptions,
  insertQueueTask,
  listPassages,
  listProjects,
  listQueueTasks,
  updateProject,
  updateQueueTask,
  updateClip,
  getCompletedClipForPassage,
  listClipsByProject,
  addHistory,
} from './db';
import { getSettings } from './settings';
import { log } from './logger';
import { broadcast, notifyOs, refreshTray, appToast } from './events';
import { runPipeline, STEP_START } from './pipeline/runner';
import fs from 'node:fs';

type AbortReason = 'pause' | 'cancel' | 'shutdown' | null;

interface RunningEntry {
  controller: AbortController;
  reason: AbortReason;
  projectId: string;
  lastPersist: number;
  lastBroadcast: number;
  lastStep: number;
}

const running = new Map<string, RunningEntry>();
const pending = new Map<string, 'pause' | 'cancel'>();
let shuttingDown = false;
let initialized = false;

function tr(key: TranslationKey, vars?: Record<string, string | number>): string {
  return translate(getSettings().language, key, vars);
}

function overallProgress(step: number, fraction: number): number {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0));
  const s = Math.max(0, Math.min(6, step));
  const start = STEP_START[s];
  const end = STEP_START[s + 1];
  return Math.min(99.5, start + (end - start) * clamped);
}

function abortError(): Error {
  const err = new Error('ABORTED');
  err.name = 'AbortError';
  return err;
}

function isAbortLike(err: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return true;
  const e = err as { name?: string; message?: string };
  return e?.name === 'AbortError' || e?.message === 'ABORTED' || e?.message === 'Aborted';
}

function withPending(tasks: QueueTask[]): QueueTask[] {
  return tasks.map((task) => ({ ...task, pendingAction: pending.get(task.id) ?? null }));
}

function emitQueue(force = false): void {
  broadcast('queue:update', withPending(listQueueTasks()));
  if (force) refreshTray();
}

class QueueManager {
  private scheduling = false;

  init(): void {
    if (initialized) return;
    initialized = true;
    const settings = getSettings();
    const tasks = listQueueTasks();
    let interruptedCount = 0;
    for (const task of tasks) {
      if (task.status === 'running') {
        interruptedCount++;
        updateQueueTask(task.id, { status: 'paused', interrupted: true, stepDetail: null });
        updateProject(task.projectId, { status: 'paused', error: null });
        log('warn', 'queue', `Task ${task.id} was interrupted by a previous shutdown (step ${task.step})`);
      } else if (task.status === 'queued') {
        // Tasks that were waiting stay queued and will start automatically.
        updateProject(task.projectId, { status: 'queued', error: null });
      } else if (task.status === 'awaiting_review') {
        updateProject(task.projectId, { status: 'awaiting_review' });
      } else if (task.status === 'paused') {
        updateProject(task.projectId, { status: 'paused' });
      } else if (task.status === 'failed') {
        updateProject(task.projectId, { status: 'failed' });
      } else if (task.status === 'cancelled') {
        updateProject(task.projectId, { status: 'cancelled' });
      }
    }
    if (interruptedCount > 0) {
      addHistory(null, 'interrupted', `${interruptedCount} task(s) interrupted by shutdown`);
    }
    // Reconcile any orphan project that has no queue task.
    for (const project of this.listOrphanProjects()) {
      if (project.status === 'running' || project.status === 'queued') {
        updateProject(project.id, { status: 'paused', error: null });
      }
    }
    if (settings.autoResume) {
      const count = this.resumeInterruptedInternal();
      if (count > 0) log('info', 'queue', `Auto-resumed ${count} interrupted task(s)`);
    }
    emitQueue(true);
    this.schedule();
  }

  private listOrphanProjects(): Project[] {
    try {
      return listProjects().filter((p) => !getQueueTaskByProject(p.id));
    } catch {
      return [];
    }
  }

  list(): QueueTask[] {
    return withPending(listQueueTasks());
  }

  getActiveCount(): number {
    return running.size;
  }

  hasActiveWork(): boolean {
    const tasks = listQueueTasks();
    return tasks.some((t) => t.status === 'running' || t.status === 'queued') || running.size > 0;
  }

  hasRunning(): boolean {
    return running.size > 0;
  }

  enqueueProject(projectId: string, options: Record<string, unknown> = {}): QueueTask | null {
    const project = getProject(projectId);
    if (!project) return null;
    const existing = getQueueTaskByProject(projectId);
    if (existing && ['queued', 'running', 'awaiting_review'].includes(existing.status)) {
      return existing;
    }
    const now = Date.now();
    const task: QueueTask = {
      id: existing?.id ?? (globalThis.crypto?.randomUUID?.() ?? `${now}-${Math.random().toString(16).slice(2)}`),
      projectId,
      projectTitle: project.title,
      sourceType: project.sourceType,
      thumbnailPath: project.thumbnailPath,
      status: 'queued',
      step: 0,
      progress: 0,
      stepDetail: null,
      error: null,
      createdAt: existing?.createdAt ?? now,
      startedAt: null,
      finishedAt: null,
      interrupted: false,
    };
    if (existing) {
      updateQueueTask(task.id, {
        status: 'queued',
        step: 0,
        progress: 0,
        stepDetail: null,
        error: null,
        startedAt: null,
        finishedAt: null,
        interrupted: false,
      }, options);
    } else {
      insertQueueTask(task, options);
    }
    updateProject(projectId, { status: 'queued', progress: 0, currentStep: 0, error: null });
    emitQueue();
    broadcast('data:changed', { kind: 'projects', projectId });
    this.schedule();
    return getQueueTask(task.id);
  }

  /** Called by the UI after passages were reviewed: start rendering from step 4 (subtitles). */
  startRender(projectId: string, options: { forceRender?: boolean; forcePassages?: string[] } = {}): QueueTask | null {
    const project = getProject(projectId);
    if (!project) throw new Error(tr('err.noProject'));
    const task = getQueueTaskByProject(projectId);
    if (!task) throw new Error(tr('err.noProject'));
    if (running.has(task.id) || task.status === 'queued') return task;
    const selected = listPassages(projectId).filter((p) => p.selected);
    if (!selected.length) throw new Error(tr('err.noPassageSelected'));
    const forcePassages = options.forcePassages ??
      selected.filter((p) => p.edited).map((p) => p.id);
    // Make sure previously edited passages that were already rendered don't get skipped silently.
    const mergedOptions: Record<string, unknown> = {
      forceRender: !!options.forceRender,
      forcePassages,
    };
    const progress = 60;
    updateQueueTask(task.id, {
      status: 'queued',
      step: 4,
      progress,
      stepDetail: null,
      error: null,
      startedAt: null,
      finishedAt: null,
      interrupted: false,
    }, mergedOptions);
    updateProject(projectId, { status: 'queued', progress, currentStep: 4, error: null, completedAt: null });
    pending.delete(task.id);
    emitQueue();
    broadcast('data:changed', { kind: 'projects', projectId });
    this.schedule();
    return getQueueTask(task.id);
  }

  schedule(): void {
    if (shuttingDown || !initialized) return;
    if (this.scheduling) return;
    this.scheduling = true;
    try {
      while (!shuttingDown) {
        const limit = Math.max(1, Math.min(4, getSettings().concurrentJobs || 1));
        if (running.size >= limit) break;
        const tasks = listQueueTasks();
        // Respect global FIFO order: only start a task if no earlier queued task is skipped.
        const next = tasks.find((t) => t.status === 'queued' && !running.has(t.id));
        if (!next) break;
        if (pending.get(next.id) === 'cancel') {
          pending.delete(next.id);
          continue;
        }
        void this.startTask(next.id);
        if (running.size >= limit) break;
      }
    } finally {
      this.scheduling = false;
    }
  }

  private async startTask(taskId: string): Promise<void> {
    if (shuttingDown) return;
    const task = getQueueTask(taskId);
    if (!task || task.status !== 'queued' || running.has(taskId)) return;
    const project = getProject(task.projectId);
    if (!project) {
      updateQueueTask(taskId, { status: 'cancelled', error: tr('err.noProject'), finishedAt: Date.now() });
      emitQueue();
      return;
    }
    const controller = new AbortController();
    const entry: RunningEntry = {
      controller,
      reason: null,
      projectId: project.id,
      lastPersist: 0,
      lastBroadcast: 0,
      lastStep: -1,
    };
    running.set(taskId, entry);
    const startStep = Math.max(0, Math.min(6, task.step));
    const options = getQueueTaskOptions(taskId);
    updateQueueTask(taskId, {
      status: 'running',
      startedAt: Date.now(),
      finishedAt: null,
      error: null,
      stepDetail: null,
      interrupted: false,
    });
    updateProject(project.id, { status: 'running', error: null });
    pending.delete(taskId);
    emitQueue(true);
    broadcast('data:changed', { kind: 'projects', projectId: project.id });
    log('info', 'queue', `Starting task ${taskId} for project "${project.title}" from step ${startStep}`);

    const live: { step: number; fraction: number } = { step: startStep, fraction: 0 };
    const ctx = {
      projectId: project.id,
      taskId,
      signal: controller.signal,
      startStep,
      options,
      update: (step: number, fraction: number, detail?: string | null) => {
        const now = Date.now();
        const overall = overallProgress(step, fraction);
        live.step = step;
        live.fraction = fraction;
        const current = getQueueTask(taskId);
        if (!current || current.status !== 'running') return;
        const stepChanged = step !== entry.lastStep || Math.abs((current.progress ?? 0) - overall) > 0.25;
        if (now - entry.lastPersist > 180 || step !== entry.lastStep) {
          entry.lastPersist = now;
          updateQueueTask(taskId, { progress: overall, step, stepDetail: detail ?? null });
          updateProject(project.id, { progress: overall, currentStep: step });
        }
        if (now - entry.lastBroadcast > 140 || step !== entry.lastStep) {
          entry.lastBroadcast = now;
          if (step !== entry.lastStep) {
            entry.lastStep = step;
            broadcast('data:changed', { kind: 'projects', projectId: project.id });
          }
          emitQueue();
        }
      },
      checkContinue: () => {
        if (controller.signal.aborted) throw abortError();
        if (!running.has(taskId)) throw abortError();
        try {
          const row = getQueueTask(taskId);
          if (!row) throw abortError();
          const proj = getProject(project.id);
          if (!proj) throw abortError();
        } catch {
          throw abortError();
        }
      },
    };

    let outcome: Awaited<ReturnType<typeof runPipeline>> | null = null;
    let pipelineError: unknown = null;
    try {
      outcome = await runPipeline(ctx);
    } catch (err) {
      pipelineError = err;
    }

    // Finalize state
    const reason = entry.reason;
    running.delete(taskId);
    pending.delete(taskId);
    const settings = getSettings();
    const freshProject = getProject(project.id);
    const finishedAt = Date.now();

    try {
      if (reason === 'pause' || reason === 'shutdown') {
        const progress = overallProgress(live.step, live.fraction);
        updateQueueTask(taskId, {
          status: 'paused',
          step: live.step,
          progress,
          stepDetail: null,
          error: null,
          finishedAt: null,
          interrupted: reason === 'shutdown',
        });
        if (freshProject) updateProject(project.id, { status: 'paused', progress, currentStep: live.step, error: null });
        addHistory(project.id, reason === 'shutdown' ? 'interrupted' : 'paused', `Paused at step ${live.step}`);
      } else if (reason === 'cancel') {
        updateQueueTask(taskId, {
          status: 'cancelled',
          step: live.step,
          stepDetail: null,
          error: null,
          finishedAt,
        });
        if (freshProject) updateProject(project.id, { status: 'cancelled', error: null });
        addHistory(project.id, 'cancelled', 'Cancelled by user');
        appToast('info', tr('err.cancelled'), freshProject?.title);
      } else if (outcome?.kind === 'awaiting_review') {
        updateQueueTask(taskId, {
          status: 'awaiting_review',
          step: 3,
          progress: 60,
          stepDetail: null,
          error: null,
          finishedAt: null,
        });
        if (freshProject) updateProject(project.id, { status: 'awaiting_review', progress: 60, currentStep: 3, error: null });
        const title = tr('toast.projectReviewTitle');
        const body = tr('toast.projectReviewBody', { title: freshProject?.title ?? '' });
        appToast('info', title, body);
        notifyOs(title, body);
      } else if (outcome?.kind === 'completed') {
        updateQueueTask(taskId, {
          status: 'completed',
          step: 6,
          progress: 100,
          stepDetail: null,
          error: null,
          finishedAt,
          interrupted: false,
        });
        if (freshProject) {
          updateProject(project.id, {
            status: 'completed',
            progress: 100,
            currentStep: 7,
            error: outcome.failureMessage ?? null,
            completedAt: finishedAt,
            clipCount: countClipsByProject(project.id),
          });
          // Optionally remove downloaded source to save space when the user disabled keepSourceFiles.
          if (freshProject.sourceType === 'youtube' && !settings.keepSourceFiles && freshProject.sourcePath) {
            // Never delete anything outside the project workspace.
            const { isPathInside } = await import('./paths');
            if (isPathInside(freshProject.workspaceDir, freshProject.sourcePath)) {
              try {
                fs.rmSync(freshProject.sourcePath, { force: true });
                updateProject(project.id, { sourcePath: null });
              } catch {
                // ignore
              }
            }
          }
        }
        if (outcome.failureMessage) {
          appToast('warning', tr('toast.projectCompletedTitle'), outcome.failureMessage);
        } else {
          const title = tr('toast.projectCompletedTitle');
          const body = tr('toast.projectCompletedBody', { title: freshProject?.title ?? '', n: outcome.clipCount });
          appToast('success', title, body);
          notifyOs(title, body);
        }
        log('info', 'queue', `Task ${taskId} completed with ${outcome.clipCount} clip(s)`);
      } else {
        const err = pipelineError;
        const aborted = controller.signal.aborted || isAbortLike(err, controller.signal);
        const message = aborted
          ? tr('err.cancelled')
          : err instanceof Error
            ? err.message
            : String(err);
        if (aborted && reason === null) {
          // Unknown abort: treat as paused to avoid losing work.
          updateQueueTask(taskId, {
            status: 'paused',
            step: live.step,
            progress: overallProgress(live.step, live.fraction),
            stepDetail: null,
            error: null,
            finishedAt: null,
          });
          if (freshProject) updateProject(project.id, { status: 'paused', error: null });
        } else {
          updateQueueTask(taskId, {
            status: 'failed',
            step: live.step,
            stepDetail: null,
            error: message,
            finishedAt,
          });
          if (freshProject) updateProject(project.id, { status: 'failed', error: message });
          addHistory(project.id, 'failed', message);
          log('error', 'queue', `Task ${taskId} failed: ${message}`);
          const title = tr('toast.projectFailedTitle');
          const body = tr('toast.projectFailedBody', { title: freshProject?.title ?? '', error: message.slice(0, 200) });
          appToast('error', title, body);
          notifyOs(title, body);
        }
      }
    } catch (err) {
      log('error', 'queue', 'Error while finalizing task state', err);
    }

    emitQueue(true);
    broadcast('data:changed', { kind: 'projects', projectId: project.id });
    broadcast('data:changed', { kind: 'clips', projectId: project.id });
    broadcast('data:changed', { kind: 'stats' });
    if (!shuttingDown) {
      // Defer scheduling so the loop doesn't grow the stack.
      setTimeout(() => this.schedule(), 50);
    }
  }

  pause(taskId: string): void {
    const task = getQueueTask(taskId);
    if (!task) return;
    if (task.status === 'queued') {
      updateQueueTask(taskId, { status: 'paused', stepDetail: null });
      updateProject(task.projectId, { status: 'paused' });
      pending.delete(taskId);
      emitQueue(true);
      broadcast('data:changed', { kind: 'projects', projectId: task.projectId });
      return;
    }
    if (task.status === 'running') {
      const entry = running.get(taskId);
      if (!entry) return;
      if (pending.get(taskId) === 'cancel') return;
      pending.set(taskId, 'pause');
      entry.reason = 'pause';
      entry.controller.abort();
      emitQueue();
    }
  }

  cancel(taskId: string): void {
    const task = getQueueTask(taskId);
    if (!task) return;
    if (task.status === 'running') {
      const entry = running.get(taskId);
      if (!entry) return;
      pending.set(taskId, 'cancel');
      entry.reason = 'cancel';
      entry.controller.abort();
      emitQueue();
      return;
    }
    if (task.status === 'completed') return;
    // queued / paused / awaiting_review / failed
    updateQueueTask(taskId, { status: 'cancelled', stepDetail: null, finishedAt: Date.now(), interrupted: false });
    updateProject(task.projectId, { status: 'cancelled' });
    pending.delete(taskId);
    addHistory(task.projectId, 'cancelled', 'Cancelled by user');
    emitQueue(true);
    broadcast('data:changed', { kind: 'projects', projectId: task.projectId });
  }

  resume(taskId: string): QueueTask | null {
    const task = getQueueTask(taskId);
    if (!task) return null;
    if (!['paused', 'failed', 'cancelled'].includes(task.status)) return task;
    if (running.has(taskId)) return task;
    const project = getProject(task.projectId);
    if (!project) return null;
    const step = Math.max(0, Math.min(6, task.step));
    const options = getQueueTaskOptions(taskId);
    updateQueueTask(taskId, {
      status: 'queued',
      step,
      stepDetail: null,
      error: null,
      finishedAt: null,
      interrupted: false,
    }, options);
    updateProject(project.id, { status: 'queued', error: null, completedAt: null });
    pending.delete(taskId);
    emitQueue();
    broadcast('data:changed', { kind: 'projects', projectId: project.id });
    this.schedule();
    return getQueueTask(taskId);
  }

  retry(taskId: string): QueueTask | null {
    return this.resume(taskId);
  }

  resumeAllPaused(): number {
    let count = 0;
    for (const task of listQueueTasks()) {
      if (task.status === 'awaiting_review') continue;
      if (task.status === 'paused') {
        this.resume(task.id);
        count++;
      }
    }
    return count;
  }

  private resumeInterruptedInternal(): number {
    let count = 0;
    for (const task of listQueueTasks()) {
      if (task.status === 'paused' && task.interrupted) {
        const project = getProject(task.projectId);
        if (!project) continue;
        const options = getQueueTaskOptions(task.id);
        updateQueueTask(task.id, {
          status: 'queued',
          step: Math.max(0, Math.min(6, task.step)),
          stepDetail: null,
          error: null,
          finishedAt: null,
          interrupted: false,
        }, options);
        updateProject(project.id, { status: 'queued', error: null });
        count++;
      }
    }
    if (count > 0) emitQueue();
    return count;
  }

  resumeInterrupted(): number {
    const count = this.resumeInterruptedInternal();
    if (count > 0) this.schedule();
    return count;
  }

  remove(taskId: string): void {
    const task = getQueueTask(taskId);
    if (!task) return;
    if (running.has(taskId)) return;
    if (['queued', 'paused', 'awaiting_review', 'running'].includes(task.status)) {
      if (task.status === 'awaiting_review') {
        updateProject(task.projectId, { status: 'paused' });
      }
    }
    deleteQueueTask(taskId);
    pending.delete(taskId);
    // If the project is still waiting in a non-terminal state with no task, mark it cancelled so the UI stays consistent.
    if (!getQueueTaskByProject(task.projectId)) {
      const project = getProject(task.projectId);
      if (project && ['queued', 'paused', 'running'].includes(project.status)) {
        updateProject(project.id, { status: 'cancelled' });
      }
    }
    emitQueue(true);
    broadcast('data:changed', { kind: 'projects', projectId: task.projectId });
  }

  /** Abort a running task immediately (used before deleting a project). Returns a promise resolved when it stops. */
  async abortProject(projectId: string): Promise<void> {
    const task = getQueueTaskByProject(projectId);
    if (!task) return;
    if (task.status === 'running') {
      const entry = running.get(task.id);
      if (entry) {
        entry.reason = 'cancel';
        entry.controller.abort();
        const started = Date.now();
        while (running.has(task.id) && Date.now() - started < 15_000) {
          await new Promise((r) => setTimeout(r, 80));
        }
      }
    }
    pending.delete(task.id);
    deleteQueueTask(task.id);
  }

  /** Graceful shutdown: pause running tasks, mark them interrupted so they can resume. */
  async shutdown(): Promise<void> {
    shuttingDown = true;
    const entries = [...running.entries()];
    if (!entries.length) return;
    for (const [, entry] of entries) {
      entry.reason = 'shutdown';
      entry.controller.abort();
    }
    const started = Date.now();
    while (running.size > 0 && Date.now() - started < 8000) {
      await new Promise((r) => setTimeout(r, 60));
    }
    this.forcePersistInterrupted();
  }

  private forcePersistInterrupted(): void {
    if (running.size === 0) return;
    for (const [taskId, entry] of running.entries()) {
      const task = getQueueTask(taskId);
      if (!task) continue;
      updateQueueTask(taskId, {
        status: 'paused',
        interrupted: true,
        stepDetail: null,
        finishedAt: null,
      });
      updateProject(entry.projectId, { status: 'paused', error: null });
    }
  }

  /** Synchronous best-effort called on OS shutdown events. */
  prepareForShutdownSync(): void {
    shuttingDown = true;
    for (const [taskId, entry] of running.entries()) {
      entry.reason = 'shutdown';
      try {
        entry.controller.abort();
      } catch {
        // ignore
      }
      const task = getQueueTask(taskId);
      if (!task) continue;
      try {
        updateQueueTask(taskId, { status: 'paused', interrupted: true, stepDetail: null, finishedAt: null });
        updateProject(entry.projectId, { status: 'paused', error: null });
      } catch {
        // ignore
      }
    }
    running.clear();
  }
}

export const queue = new QueueManager();

/** Update metadata of existing clips when passages are edited without re-rendering. */
export function syncClipMetadataWithPassage(projectId: string, passageId: string): void {
  const clip = getCompletedClipForPassage(projectId, passageId);
  if (!clip) return;
  const passage = listPassages(projectId).find((p) => p.id === passageId);
  if (!passage) return;
  updateClip(clip.id, {
    title: passage.title,
    hook: passage.hook,
    description: passage.description,
    hashtags: passage.hashtags,
  });
  for (const c of listClipsByProject(projectId)) {
    if (c.passageId === passageId && c.id !== clip.id) {
      updateClip(c.id, {
        title: passage.title,
        hook: passage.hook,
        description: passage.description,
        hashtags: passage.hashtags,
      });
    }
  }
}
