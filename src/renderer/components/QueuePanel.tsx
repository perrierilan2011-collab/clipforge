import {
  ChevronRight,
  ExternalLink,
  Pause,
  Play,
  RefreshCw,
  Trash2,
  X,
  Layers,
} from 'lucide-react';
import type { QueueTask } from '../../shared/types';
import { formatDuration } from '../../shared/catalog';
import { estimateRemainingSeconds } from '../../shared/estimate';
import { useApp } from '../state/AppContext';
import { percent } from '../lib/helpers';
import { ProgressBar, StatusBadge } from './ui';
import { mediaUrl } from '../../shared/media';

export function QueuePanel({ compact }: { compact?: boolean }) {
  const { t, queue, settings, navigate, openProject, pushToast } = useApp();
  const active = queue.filter((task) => task.status === 'running' || task.status === 'queued');
  const paused = queue.filter((task) => task.status === 'paused' || task.status === 'awaiting_review');
  const failed = queue.filter((task) => task.status === 'failed');
  const visible = [...queue.filter((task) => task.status === 'running'), ...queue.filter((task) => task.status === 'queued'), ...paused, ...failed];
  const running = queue.filter((task) => task.status === 'running').length;
  const queued = active.length - running;
  const summary = [
    running > 0 ? t('home.stat.queueActive', { n: running }) : '',
    queued > 0 ? t('home.stat.queueQueued', { n: queued }) : '',
    paused.length > 0 ? t('home.stat.queuePaused', { n: paused.length }) : '',
    failed.length > 0 ? t('home.stat.queueFailed', { n: failed.length }) : '',
  ].filter(Boolean);

  const action = async (fn: () => Promise<unknown>, errorTitle: string) => {
    try {
      await fn();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      pushToast('error', errorTitle, message.replace(/^Error invoking remote method '[^']+':\s*/i, ''));
    }
  };

  return (
    <div className={`queue-panel ${compact ? 'queue-panel-compact' : ''}`}>
      <div className="queue-head">
        <div className="queue-head-title">
          <span className="queue-icon">
            <Layers size={17} />
          </span>
          <div>
            <h3>{t('projects.queue')}</h3>
            <span className="queue-sub">
              {summary.length > 0 ? summary.join(' · ') : t('home.stat.queueIdle')}
              {settings.concurrentJobs > 1 ? ` · ${settings.concurrentJobs}×` : ''}
            </span>
          </div>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('projects')}>
          {t('home.seeAll')}
          <ChevronRight size={15} />
        </button>
      </div>

      {visible.length === 0 ? (
        <div className="queue-empty">
          <span className="mini-dot" />
          {t('projects.queueEmpty')}
        </div>
      ) : (
        <div className="queue-list">
          {visible.map((task) => (
            <QueueRow
              key={task.id}
              task={task}
              onOpen={() => openProject(task.projectId)}
              onPause={() => action(() => window.clipforge.queue.pause(task.id), t('common.error'))}
              onResume={() => action(() => window.clipforge.queue.resume(task.id), t('common.error'))}
              onCancel={() => action(() => window.clipforge.queue.cancel(task.id), t('common.error'))}
              onRetry={() => action(() => window.clipforge.queue.retry(task.id), t('common.error'))}
              onRemove={() => action(() => window.clipforge.queue.remove(task.id), t('common.error'))}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function QueueRow({
  task,
  onOpen,
  onPause,
  onResume,
  onCancel,
  onRetry,
  onRemove,
}: {
  task: QueueTask;
  onOpen: () => void;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
  onRetry: () => void;
  onRemove: () => void;
}) {
  const { t } = useApp();
  const isRunning = task.status === 'running';
  const pct = percent(task.progress);
  const stepText = (t as (k: string) => string)(`step.${Math.max(0, Math.min(7, task.step))}`);
  const remaining = isRunning ? estimateRemainingSeconds(task.startedAt, task.progress) : null;
  const dimmed = task.status === 'failed';

  return (
    <div className={`queue-row status-${task.status} ${dimmed ? 'is-dimmed' : ''}`}>
      <button type="button" className="queue-thumb" onClick={onOpen} title={t('task.open')}>
        {task.thumbnailPath ? (
          <img src={mediaUrl(task.thumbnailPath)} alt="" draggable={false} />
        ) : (
          <div className="queue-thumb-fallback" />
        )}
        {isRunning && <span className="queue-thumb-pulse" />}
      </button>

      <div className="queue-main">
        <div className="queue-line">
          <button type="button" className="queue-title" onClick={onOpen}>
            {task.projectTitle}
          </button>
          <StatusBadge status={task.status} />
        </div>
        <div className="queue-meta">
          <span>{stepText}</span>
          {isRunning && <span className="queue-pct">{pct} %</span>}
          {remaining !== null && <span className="queue-remaining">{t('estimate.remainingValue', { time: formatDuration(remaining) })}</span>}
          {task.status === 'queued' && <span>{t('task.waiting')}</span>}
          {task.pendingAction === 'pause' && <span className="queue-pending">{t('task.pausing')}</span>}
          {task.pendingAction === 'cancel' && <span className="queue-pending">{t('task.cancelling')}</span>}
          {task.interrupted && task.status === 'paused' && <span className="queue-pending">{t('task.interrupted')}</span>}
          {task.stepDetail && isRunning && <span className="queue-detail">{task.stepDetail}</span>}
          {task.error && task.status === 'failed' && <span className="queue-detail queue-error">{task.error}</span>}
        </div>
        {isRunning && <ProgressBar value={pct} height={6} animated />}
        {task.status === 'awaiting_review' && (
          <div className="queue-review-hint">{t('project.awaitingReviewDesc')}</div>
        )}
        {task.status === 'queued' && <ProgressBar value={0} height={4} tone="blue" />}
      </div>

      <div className="queue-actions">
        <button type="button" className="icon-btn" title={t('task.open')} onClick={onOpen}>
          <ExternalLink size={15} />
        </button>
        {(task.status === 'running' || task.status === 'queued') && (
          <button type="button" className="icon-btn" title={t('task.pause')} onClick={onPause} disabled={task.pendingAction === 'pause'}>
            <Pause size={15} />
          </button>
        )}
        {task.status === 'paused' && (
          <button type="button" className="icon-btn" title={t('task.resume')} onClick={onResume}>
            <Play size={15} />
          </button>
        )}
        {task.status === 'failed' && (
          <button type="button" className="icon-btn" title={t('task.retry')} onClick={onRetry}>
            <RefreshCw size={15} />
          </button>
        )}
        {task.status === 'running' || task.status === 'queued' || task.status === 'paused' || task.status === 'awaiting_review' ? (
          <button type="button" className="icon-btn icon-btn-danger" title={t('task.cancel')} onClick={onCancel}>
            <X size={15} />
          </button>
        ) : null}
        {(task.status === 'failed' || task.status === 'cancelled') && (
          <button type="button" className="icon-btn icon-btn-danger" title={t('task.remove')} onClick={onRemove}>
            <Trash2 size={15} />
          </button>
        )}
      </div>
    </div>
  );
}
