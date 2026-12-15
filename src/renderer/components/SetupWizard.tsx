import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  DownloadCloud,
  HardDriveDownload,
  Languages,
  Loader2,
  ShieldCheck,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { formatBytes } from '../../shared/catalog';
import { useApp } from '../state/AppContext';
import { errorText } from '../lib/helpers';
import { Modal, ProgressBar, Spinner, Toggle } from './ui';

const COMPONENT_ORDER = ['ffmpeg', 'ytdlp', 'python', 'whisper', 'ollama'] as const;

export function SetupWizard() {
  const {
    t,
    settings,
    deps,
    setupOpen,
    setSetupOpen,
    saveSettings,
    pushToast,
    startServices,
    refreshDeps,
    info,
  } = useApp();
  const [step, setStep] = useState<'welcome' | 'installing' | 'done'>('welcome');
  const [includeOllama, setIncludeOllama] = useState(settings.ollamaEnabled);
  const [starting, setStarting] = useState(false);
  const wasInstalling = useRef(false);
  const completedRef = useRef(false);

  const blockingKeys = useMemo(
    () => ['ffmpeg', 'ytdlp', 'python', 'whisper', `whisperModel:${settings.whisperModel}`],
    [settings.whisperModel],
  );
  const optionalKeys = useMemo(
    () => (includeOllama ? ['ollama', `ollamaModel:${settings.ollamaModel}`] : []),
    [settings.ollamaModel, includeOllama],
  );
  const requiredKeys = useMemo(() => [...blockingKeys, ...optionalKeys], [blockingKeys, optionalKeys]);

  const componentReady = (id: string): boolean => {
    if (id.startsWith('whisperModel:')) {
      const modelId = id.slice('whisperModel:'.length);
      return !!deps.whisperModels.find((m) => m.id === modelId)?.installed;
    }
    if (id.startsWith('ollamaModel:')) {
      const modelId = id.slice('ollamaModel:'.length);
      return !!deps.ollamaModels.find((m) => m.id === modelId)?.installed;
    }
    return deps.components.find((c) => c.id === id)?.status === 'ready';
  };

  const missingBlocking = blockingKeys.filter((key) => !componentReady(key));
  const missingOptional = optionalKeys.filter((key) => !componentReady(key));
  const missingKeys = [...missingBlocking, ...missingOptional];
  const allReady = missingBlocking.length === 0;

  const totalSize = useMemo(() => {
    const whisper = deps.whisperModels.find((m) => m.id === settings.whisperModel)?.sizeBytes ?? 484_000_000;
    const ollamaModel = deps.ollamaModels.find((m) => m.id === settings.ollamaModel)?.sizeBytes ?? 1_900_000_000;
    let size = whisper + 320_000_000;
    if (includeOllama) size += ollamaModel + 1_770_000_000;
    // Subtract already installed models to display remaining download size.
    if (deps.whisperModels.find((m) => m.id === settings.whisperModel)?.installed) size -= whisper;
    if (!includeOllama) {
      // no Ollama
    } else if (deps.ollamaModels.find((m) => m.id === settings.ollamaModel)?.installed) {
      size -= ollamaModel;
    }
    return Math.max(0, size);
  }, [deps, settings.whisperModel, settings.ollamaModel, includeOllama]);

  // React to install completion
  useEffect(() => {
    if (step === 'installing') {
      if (deps.installing) {
        wasInstalling.current = true;
      } else if (wasInstalling.current) {
        setStep('done');
      }
    }
  }, [deps.installing, step]);

  useEffect(() => {
    if (!setupOpen) return;
    if (deps.installing) {
      setStep('installing');
      wasInstalling.current = true;
    } else if (step === 'welcome' && allReady) {
      // keep welcome: user still sees "everything ready"
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setupOpen]);

  // Persist completion once required components are ready after an install.
  useEffect(() => {
    if (step !== 'done' || completedRef.current) return;
    if (!allReady) return;
    completedRef.current = true;
    void saveSettings({ setupCompleted: true, ollamaEnabled: includeOllama }, { silent: true });
  }, [step, allReady, includeOllama, saveSettings]);

  if (!setupOpen) return null;

  const install = async () => {
    if (allReady && missingOptional.length === 0) {
      await finish(false);
      return;
    }
    try {
      setStep('installing');
      await window.clipforge.deps.install(missingKeys.length ? missingKeys : requiredKeys);
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
      setStep('welcome');
    }
  };

  const finish = async (launchServices: boolean) => {
    if (launchServices) setStarting(true);
    await saveSettings({ setupCompleted: true, ollamaEnabled: includeOllama }, { silent: true });
    if (launchServices) await startServices();
    setStarting(false);
    setSetupOpen(false);
  };

  const cancelInstall = async () => {
    try {
      await window.clipforge.deps.cancel();
    } catch {
      // ignore
    }
    await refreshDeps();
    setStep('welcome');
  };

  const queueRunning = deps.installQueue.some((task) => task.status === 'running' || task.status === 'pending');
  const failedTasks = deps.installQueue.filter((task) => task.status === 'error');
  const allQueueDone = deps.installQueue.length > 0 && !queueRunning;

  return (
    <Modal
      open
      size="lg"
      icon={<Wand2 size={20} />}
      title={step === 'welcome' ? t('setup.welcome') : step === 'installing' ? t('setup.installing') : allReady ? t('setup.done') : t('setup.partial')}
      subtitle={step === 'welcome' ? t('setup.badge') : step === 'installing' ? t('setup.installingDesc') : allReady ? t('setup.doneDesc') : t('setup.partialDesc')}
      onClose={() => setSetupOpen(false)}
      closeOnBackdrop={step !== 'installing'}
      bodyClassName="setup-body"
      footer={
        step === 'welcome' ? (
          <div className="setup-foot">
            <button type="button" className="btn btn-ghost" onClick={() => setSetupOpen(false)}>
              {t('setup.later')}
            </button>
            <button type="button" className="btn btn-primary" onClick={() => (allReady ? void finish(false) : void install())}>
              {allReady ? <CheckCircle2 size={17} /> : <DownloadCloud size={17} />}
              {allReady ? t('setup.finish') : t('setup.start')}
              <ArrowRight size={16} />
            </button>
          </div>
        ) : step === 'installing' ? (
          <div className="setup-foot">
            <button type="button" className="btn btn-ghost" onClick={() => void cancelInstall()} disabled={!deps.installing}>
              {t('deps.cancel')}
            </button>
            <div className="setup-install-hint">{t('deps.backgroundHint')}</div>
          </div>
        ) : (
          <div className="setup-foot">
            <button type="button" className="btn btn-ghost" onClick={() => void finish(false)}>
              {t('setup.close')}
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void finish(true)} disabled={starting || !allReady}>
              {starting ? <Spinner size={16} /> : <Sparkles size={16} />}
              {t('setup.startServices')}
            </button>
          </div>
        )
      }
    >
      {step === 'welcome' && (
        <div className="setup-welcome">
          <div className="setup-hero">
            <div className="setup-hero-top">
              <div className="setup-hero-badge">
                <ShieldCheck size={14} />
                100 % local
              </div>
              <div className="setup-lang" role="group" aria-label="Language">
                <Languages size={14} />
                <button
                  type="button"
                  className={settings.language === 'fr' ? 'is-active' : ''}
                  onClick={() => void saveSettings({ language: 'fr' }, { silent: true })}
                >
                  Français
                </button>
                <button
                  type="button"
                  className={settings.language === 'en' ? 'is-active' : ''}
                  onClick={() => void saveSettings({ language: 'en' }, { silent: true })}
                >
                  English
                </button>
              </div>
            </div>
            <h2>{t('setup.welcome')}</h2>
            <p>{t('setup.welcomeDesc')}</p>
            <div className="setup-features">
              <span>
                <ShieldCheck size={15} /> {t('setup.featuresLocal')}
              </span>
              <span>
                <HardDriveDownload size={15} /> {t('setup.featuresAuto')}
              </span>
              <span>
                <Languages size={15} /> {t('setup.featuresBackground')}
              </span>
            </div>
          </div>

          <div className="setup-components">
            <div className="setup-components-head">
              <h4>{t('setup.components')}</h4>
              <span>{t('setup.totalSize', { size: formatBytes(totalSize, settings.language) })}</span>
            </div>
            <div className="setup-component-list">
              {COMPONENT_ORDER.filter((id) => id !== 'ollama').map((id) => {
                const dep = deps.components.find((c) => c.id === id);
                const ready = dep?.status === 'ready';
                return (
                  <div key={id} className={`setup-component ${ready ? 'is-ready' : ''}`}>
                    <span className={`dep-state ${ready ? 'is-ready' : ''}`}>{ready ? <Check size={13} /> : <DownloadCloud size={13} />}</span>
                    <div className="setup-component-text">
                      <div>{t(`dep.${id}` as any)}</div>
                      <span>{t(`dep.${id}.desc` as any)}</span>
                    </div>
                    <span className={`setup-tag ${ready ? 'ready' : 'req'}`}>{ready ? t('dep.installed') : t('setup.required')}</span>
                  </div>
                );
              })}
              <div className={`setup-component ${deps.whisperModels.find((m) => m.id === settings.whisperModel)?.installed ? 'is-ready' : ''}`}>
                <span className="dep-state">
                  <DownloadCloud size={13} />
                </span>
                <div className="setup-component-text">
                  <div>
                    {t('dep.whisperModel')} · {settings.whisperModel}
                  </div>
                  <span>{t('dep.whisperModel.desc')}</span>
                </div>
                <span className="setup-tag req">{t('setup.required')}</span>
              </div>
              <div className={`setup-component setup-optional ${includeOllama ? 'is-ready' : ''}`}>
                <span className="dep-state">
                  {includeOllama ? <Sparkles size={13} /> : <X size={13} />}
                </span>
                <div className="setup-component-text">
                  <div>
                    {t('dep.ollama')} + {settings.ollamaModel}
                  </div>
                  <span>{t('setup.ollamaToggleDesc')}</span>
                </div>
                <Toggle checked={includeOllama} onChange={setIncludeOllama} />
              </div>
            </div>
            <p className="setup-size-hint">{t('deps.sizeHint')}</p>
          </div>
        </div>
      )}

      {step === 'installing' && (
        <div className="setup-install">
          <div className="setup-install-head">
            <div className="setup-install-icon">
              <Loader2 size={22} className="spin" />
            </div>
            <div>
              <h3>{t('setup.installing')}</h3>
              <p>{t('setup.installingDesc')}</p>
            </div>
          </div>
          <div className="install-list">
            {(deps.installQueue.length ? deps.installQueue : requiredKeys.map((key) => ({
              key,
              label: key,
              status: 'pending' as const,
              progress: 0,
              progressLabel: null,
              error: null,
            }))).map((task) => (
              <div key={task.key} className={`install-row is-${task.status}`}>
                <span className="install-state">
                  {task.status === 'done' ? (
                    <CheckCircle2 size={17} />
                  ) : task.status === 'running' ? (
                    <Loader2 size={17} className="spin" />
                  ) : task.status === 'error' ? (
                    <X size={17} />
                  ) : (
                    <span className="install-dot" />
                  )}
                </span>
                <div className="install-info">
                  <div className="install-label">
                    {task.label}
                    <span className="install-pct">
                      {task.status === 'running' ? `${Math.round(task.progress)} %` : ''}
                    </span>
                  </div>
                  <ProgressBar
                    value={task.status === 'done' ? 100 : task.progress}
                    height={5}
                    tone={task.status === 'error' ? 'red' : task.status === 'done' ? 'green' : 'violet'}
                  />
                  <div className="install-detail">
                    {task.error ? <span className="text-danger">{task.error}</span> : task.progressLabel ?? (task.status === 'pending' ? t('deps.pending') : task.status === 'done' ? t('deps.done') : '')}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="install-note">
            <ShieldCheck size={15} />
            {t('deps.backgroundHint')}
          </div>
        </div>
      )}

      {step === 'done' && (
        <div className="setup-done">
          <div className={`setup-done-icon ${allReady ? 'ok' : 'warn'}`}>
            {allQueueDone && !allReady ? <X size={30} /> : <CheckCircle2 size={30} />}
          </div>
          <h3>{allReady ? t('setup.done') : t('setup.partial')}</h3>
          <p>{allReady ? t('setup.doneDesc') : t('setup.partialDesc')}</p>
          {failedTasks.length > 0 && (
            <div className="setup-failures">
              {failedTasks.map((task) => (
                <div key={task.key} className="setup-failure">
                  <X size={14} />
                  <span>{task.label}</span>
                  <span className="setup-failure-error">{task.error}</span>
                </div>
              ))}
            </div>
          )}
          <div className="setup-version">
            {(info?.version ?? '1.0.0')} · {settings.whisperModel.toUpperCase()} · {settings.ollamaModel}
          </div>
        </div>
      )}
    </Modal>
  );
}
