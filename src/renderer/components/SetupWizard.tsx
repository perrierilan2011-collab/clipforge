import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  Cpu,
  DownloadCloud,
  Film,
  Gauge,
  Languages,
  Loader2,
  Rocket,
  ShieldCheck,
  Sparkles,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { formatBytes } from '../../shared/catalog';
import type { Quality, WhisperModelId } from '../../shared/types';
import { useApp } from '../state/AppContext';
import { errorText } from '../lib/helpers';
import { Modal, ProgressBar, Spinner } from './ui';

type WizardStep = 'welcome' | 'profile' | 'quality' | 'review' | 'installing' | 'done';
type ProfileId = 'balanced' | 'fast' | 'max' | 'local';

interface SetupProfile {
  id: ProfileId;
  icon: typeof Sparkles;
  whisperModel: WhisperModelId;
  ollamaModel: string;
  ollamaEnabled: boolean;
  recommended?: boolean;
  nameKey: string;
  descKey: string;
  tagKey: string;
}

const PROFILES: SetupProfile[] = [
  {
    id: 'balanced',
    icon: Sparkles,
    whisperModel: 'small',
    ollamaModel: 'qwen2.5:3b',
    ollamaEnabled: true,
    recommended: true,
    nameKey: 'setup.profile.balanced',
    descKey: 'setup.profile.balancedDesc',
    tagKey: 'setup.profile.balancedTag',
  },
  {
    id: 'fast',
    icon: Zap,
    whisperModel: 'base',
    ollamaModel: 'qwen2.5:1.5b',
    ollamaEnabled: true,
    nameKey: 'setup.profile.fast',
    descKey: 'setup.profile.fastDesc',
    tagKey: 'setup.profile.fastTag',
  },
  {
    id: 'max',
    icon: Award,
    whisperModel: 'large-v3',
    ollamaModel: 'mistral:7b',
    ollamaEnabled: true,
    nameKey: 'setup.profile.max',
    descKey: 'setup.profile.maxDesc',
    tagKey: 'setup.profile.maxTag',
  },
  {
    id: 'local',
    icon: Cpu,
    whisperModel: 'small',
    ollamaModel: 'qwen2.5:3b',
    ollamaEnabled: false,
    nameKey: 'setup.profile.local',
    descKey: 'setup.profile.localDesc',
    tagKey: 'setup.profile.localTag',
  },
];

const QUALITY_OPTIONS: { id: Quality; icon: typeof Gauge; nameKey: string; descKey: string; sizeKey: string }[] = [
  {
    id: '720p',
    icon: Gauge,
    nameKey: 'setup.quality.720p',
    descKey: 'setup.quality.720pDesc',
    sizeKey: 'setup.quality.720pSize',
  },
  {
    id: '1080p',
    icon: Film,
    nameKey: 'setup.quality.1080p',
    descKey: 'setup.quality.1080pDesc',
    sizeKey: 'setup.quality.1080pSize',
  },
  {
    id: 'original',
    icon: Rocket,
    nameKey: 'setup.quality.original',
    descKey: 'setup.quality.originalDesc',
    sizeKey: 'setup.quality.originalSize',
  },
];

const WHISPER_FALLBACK: Record<string, number> = {
  tiny: 75_500_000,
  base: 145_000_000,
  small: 484_000_000,
  medium: 1_530_000_000,
  'large-v3': 3_090_000_000,
};
const OLLAMA_FALLBACK: Record<string, number> = {
  'qwen2.5:0.5b': 397_000_000,
  'qwen2.5:1.5b': 986_000_000,
  'qwen2.5:3b': 1_900_000_000,
  'llama3.2:1b': 1_300_000_000,
  'llama3.2:3b': 2_000_000_000,
  'gemma2:2b': 1_600_000_000,
  'mistral:7b': 4_100_000_000,
};

const BASE_COMPONENTS = ['ffmpeg', 'ytdlp', 'python', 'whisper'] as const;
const CORE_DOWNLOAD_BYTES = 320_000_000;
const OLLAMA_BINARY_BYTES = 1_770_000_000;

function detectProfile(settings: { whisperModel: WhisperModelId; ollamaModel: string; ollamaEnabled: boolean }): ProfileId {
  if (!settings.ollamaEnabled) return 'local';
  const match = PROFILES.find(
    (profile) =>
      profile.ollamaEnabled &&
      profile.whisperModel === settings.whisperModel &&
      profile.ollamaModel === settings.ollamaModel,
  );
  return match?.id ?? 'balanced';
}

function keysForProfile(profile: SetupProfile): string[] {
  const keys: string[] = [...BASE_COMPONENTS, `whisperModel:${profile.whisperModel}`];
  if (profile.ollamaEnabled) keys.push('ollama', `ollamaModel:${profile.ollamaModel}`);
  return keys;
}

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
  const [step, setStep] = useState<WizardStep>('welcome');
  const [profileId, setProfileId] = useState<ProfileId>(() => detectProfile(settings));
  const [quality, setQuality] = useState<Quality>(settings.exportQuality);
  const [pendingKeys, setPendingKeys] = useState<string[]>([]);
  const [starting, setStarting] = useState(false);
  const wasInstalling = useRef(false);
  const completedRef = useRef(false);

  const profile = PROFILES.find((p) => p.id === profileId) ?? PROFILES[0];
  const requiredKeys = useMemo(() => keysForProfile(profile), [profile]);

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

  const missingKeys = useMemo(
    () => requiredKeys.filter((key) => !componentReady(key)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [requiredKeys, deps],
  );
  const allReady = missingKeys.length === 0;

  const profileSize = (target: SetupProfile): number => {
    let size = 0;
    if (BASE_COMPONENTS.some((id) => !componentReady(id))) size += CORE_DOWNLOAD_BYTES;
    if (!componentReady(`whisperModel:${target.whisperModel}`)) {
      const entry = deps.whisperModels.find((m) => m.id === target.whisperModel);
      size += entry?.sizeBytes ?? WHISPER_FALLBACK[target.whisperModel] ?? 484_000_000;
    }
    if (target.ollamaEnabled) {
      if (!componentReady('ollama')) size += OLLAMA_BINARY_BYTES;
      if (!componentReady(`ollamaModel:${target.ollamaModel}`)) {
        const entry = deps.ollamaModels.find((m) => m.id === target.ollamaModel);
        size += entry?.sizeBytes ?? OLLAMA_FALLBACK[target.ollamaModel] ?? 1_900_000_000;
      }
    }
    return Math.max(0, size);
  };

  const selectedSize = profileSize(profile);

  // React to install completion
  useEffect(() => {
    if (step === 'installing') {
      if (deps.installing) {
        wasInstalling.current = true;
      } else if (wasInstalling.current) {
        wasInstalling.current = false;
        setStep('done');
      }
    }
  }, [deps.installing, step]);

  useEffect(() => {
    if (!setupOpen) return;
    if (deps.installing) {
      setStep('installing');
      wasInstalling.current = true;
      return;
    }
    completedRef.current = false;
    wasInstalling.current = false;
    setStep('welcome');
    setProfileId(detectProfile(settings));
    setQuality(settings.exportQuality);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setupOpen]);

  // Persist completion once required components are ready after an install.
  useEffect(() => {
    if (step !== 'done' || completedRef.current) return;
    if (!allReady) return;
    completedRef.current = true;
    void saveSettings(
      {
        setupCompleted: true,
        ollamaEnabled: profile.ollamaEnabled,
        whisperModel: profile.whisperModel,
        ollamaModel: profile.ollamaModel,
        exportQuality: quality,
      },
      { silent: true },
    );
  }, [step, allReady, profile, quality, saveSettings]);

  if (!setupOpen) return null;

  const applyChoices = async () => {
    await saveSettings(
      {
        ollamaEnabled: profile.ollamaEnabled,
        whisperModel: profile.whisperModel,
        ollamaModel: profile.ollamaModel,
        exportQuality: quality,
      },
      { silent: true },
    );
  };

  const startInstall = async () => {
    await applyChoices();
    if (allReady) {
      await finish(false);
      return;
    }
    try {
      const keys = missingKeys.length ? missingKeys : requiredKeys;
      setPendingKeys(keys);
      setStep('installing');
      await window.clipforge.deps.install(keys);
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
      setStep('review');
    }
  };

  const finish = async (launchServices: boolean) => {
    if (launchServices) setStarting(true);
    await saveSettings(
      {
        setupCompleted: true,
        ollamaEnabled: profile.ollamaEnabled,
        whisperModel: profile.whisperModel,
        ollamaModel: profile.ollamaModel,
        exportQuality: quality,
      },
      { silent: true },
    );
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
    setStep('review');
  };

  const queueRunning = deps.installQueue.some((task) => task.status === 'running' || task.status === 'pending');
  const failedTasks = deps.installQueue.filter((task) => task.status === 'error');
  const allQueueDone = deps.installQueue.length > 0 && !queueRunning;
  const displayedQueue = deps.installQueue.length
    ? deps.installQueue
    : pendingKeys.map((key) => ({
        key,
        label: key,
        status: 'pending' as const,
        progress: 0,
        progressLabel: null,
        error: null,
      }));

  const selectedProfileLabel = t(profile.nameKey as any);

  const stepTitles: Record<WizardStep, string> = {
    welcome: t('setup.welcome'),
    profile: t('setup.profileTitle'),
    quality: t('setup.qualityTitle'),
    review: t('setup.reviewTitle'),
    installing: t('setup.installing'),
    done: allReady ? t('setup.done') : t('setup.partial'),
  };
  const stepSubtitles: Record<WizardStep, string> = {
    welcome: t('setup.badge'),
    profile: t('setup.profileSubtitle'),
    quality: t('setup.qualitySubtitle'),
    review: t('setup.reviewSubtitle'),
    installing: t('setup.installingDesc'),
    done: allReady ? t('setup.doneDesc') : t('setup.partialDesc'),
  };

  const showSteps = step === 'welcome' || step === 'profile' || step === 'quality' || step === 'review';
  const currentStepIndex = step === 'welcome' ? 0 : step === 'profile' ? 1 : step === 'quality' ? 2 : 3;

  const footer =
    step === 'welcome' ? (
      <div className="setup-foot">
        <button type="button" className="btn btn-ghost" onClick={() => setSetupOpen(false)}>
          {t('setup.later')}
        </button>
        <button type="button" className="btn btn-primary" onClick={() => setStep('profile')}>
          {t('setup.configure')}
          <ArrowRight size={16} />
        </button>
      </div>
    ) : step === 'profile' ? (
      <div className="setup-foot">
        <button type="button" className="btn btn-ghost" onClick={() => setStep('welcome')}>
          <ArrowLeft size={16} />
          {t('common.back')}
        </button>
        <button type="button" className="btn btn-primary" onClick={() => setStep('quality')}>
          {t('common.next')}
          <ArrowRight size={16} />
        </button>
      </div>
    ) : step === 'quality' ? (
      <div className="setup-foot">
        <button type="button" className="btn btn-ghost" onClick={() => setStep('profile')}>
          <ArrowLeft size={16} />
          {t('common.back')}
        </button>
        <button type="button" className="btn btn-primary" onClick={() => setStep('review')}>
          {t('common.next')}
          <ArrowRight size={16} />
        </button>
      </div>
    ) : step === 'review' ? (
      <div className="setup-foot">
        <button type="button" className="btn btn-ghost" onClick={() => setStep('quality')}>
          <ArrowLeft size={16} />
          {t('common.back')}
        </button>
        <button type="button" className="btn btn-primary" onClick={() => void startInstall()}>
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
    );

  return (
    <Modal
      open
      size="lg"
      icon={<Wand2 size={20} />}
      title={stepTitles[step]}
      subtitle={stepSubtitles[step]}
      onClose={() => setSetupOpen(false)}
      closeOnBackdrop={step !== 'installing'}
      bodyClassName="setup-body"
      footer={footer}
    >
      {showSteps && (
        <div className="setup-steps">
          {[
            t('setup.step.welcome'),
            t('setup.step.profile'),
            t('setup.step.quality'),
            t('setup.step.review'),
          ].map((label, index) => (
            <div
              key={label}
              className={`setup-step ${index === currentStepIndex ? 'is-active' : ''} ${
                index < currentStepIndex ? 'is-done' : ''
              }`}
            >
              <span className="setup-step-num">{index < currentStepIndex ? <Check size={11} strokeWidth={3} /> : index + 1}</span>
              <span>{label}</span>
            </div>
          ))}
        </div>
      )}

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
                <Cpu size={15} /> {t('setup.featuresAuto')}
              </span>
              <span>
                <Languages size={15} /> {t('setup.featuresBackground')}
              </span>
            </div>
          </div>

          <div className="setup-welcome-grid">
            <div className="setup-info-card">
              <Sparkles size={18} />
              <div>
                <strong>{t('setup.welcomeCard1Title')}</strong>
                <span>{t('setup.welcomeCard1Desc')}</span>
              </div>
            </div>
            <div className="setup-info-card">
              <Gauge size={18} />
              <div>
                <strong>{t('setup.welcomeCard2Title')}</strong>
                <span>{t('setup.welcomeCard2Desc')}</span>
              </div>
            </div>
            <div className="setup-info-card">
              <DownloadCloud size={18} />
              <div>
                <strong>{t('setup.welcomeCard3Title')}</strong>
                <span>{t('setup.welcomeCard3Desc')}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {step === 'profile' && (
        <div className="setup-step-body">
          <div className="setup-choice-grid is-profiles">
            {PROFILES.map((item) => {
              const Icon = item.icon;
              const active = profileId === item.id;
              const size = profileSize(item);
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`setup-choice-card ${active ? 'is-active' : ''}`}
                  onClick={() => setProfileId(item.id)}
                >
                  <span className="setup-choice-check">{active && <Check size={12} strokeWidth={3} />}</span>
                  <span className="setup-choice-icon">
                    <Icon size={18} />
                  </span>
                  <span className="setup-choice-name">
                    {t(item.nameKey as any)}
                    {item.recommended && <em>{t('setup.recommendedChoice')}</em>}
                  </span>
                  <span className="setup-choice-desc">{t(item.descKey as any)}</span>
                  <span className="setup-choice-models">
                    {item.ollamaEnabled
                      ? `Whisper ${item.whisperModel} · ${item.ollamaModel}`
                      : `Whisper ${item.whisperModel} · ${t('setup.noAnalysisAi')}`}
                  </span>
                  <span className="setup-choice-size">
                    <DownloadCloud size={12} />
                    {size > 0
                      ? t('setup.downloadSize', { size: formatBytes(size, settings.language) })
                      : t('setup.alreadyReady')}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="setup-size-hint">{t('setup.profileHint')}</p>
        </div>
      )}

      {step === 'quality' && (
        <div className="setup-step-body">
          <div className="setup-choice-grid is-quality">
            {QUALITY_OPTIONS.map((item) => {
              const Icon = item.icon;
              const active = quality === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`setup-choice-card ${active ? 'is-active' : ''}`}
                  onClick={() => setQuality(item.id)}
                >
                  <span className="setup-choice-check">{active && <Check size={12} strokeWidth={3} />}</span>
                  <span className="setup-choice-icon">
                    <Icon size={18} />
                  </span>
                  <span className="setup-choice-name">
                    {t(item.nameKey as any)}
                    {item.id === 'original' && <em>{t('setup.maxQualityTag')}</em>}
                  </span>
                  <span className="setup-choice-desc">{t(item.descKey as any)}</span>
                  <span className="setup-choice-size is-storage">{t(item.sizeKey as any)}</span>
                </button>
              );
            })}
          </div>
          <div className="setup-quality-note">
            <ShieldCheck size={15} />
            <span>{t('setup.qualityHint')}</span>
          </div>
        </div>
      )}

      {step === 'review' && (
        <div className="setup-step-body">
          <div className="setup-review-grid">
            <div className="setup-review-card">
              <span className="setup-review-label">{t('setup.reviewProfile')}</span>
              <strong>{selectedProfileLabel}</strong>
              <span>
                {profile.ollamaEnabled
                  ? `Whisper ${profile.whisperModel} · ${profile.ollamaModel}`
                  : `Whisper ${profile.whisperModel} · ${t('setup.noAnalysisAi')}`}
              </span>
            </div>
            <div className="setup-review-card">
              <span className="setup-review-label">{t('setup.reviewQuality')}</span>
              <strong>{t(QUALITY_OPTIONS.find((q) => q.id === quality)?.nameKey as any)}</strong>
              <span>{t(QUALITY_OPTIONS.find((q) => q.id === quality)?.sizeKey as any)}</span>
            </div>
            <div className="setup-review-card">
              <span className="setup-review-label">{t('setup.reviewDownload')}</span>
              <strong>{selectedSize > 0 ? formatBytes(selectedSize, settings.language) : t('setup.alreadyReady')}</strong>
              <span>{t('setup.reviewDownloadHint')}</span>
            </div>
          </div>

          <div className="setup-components">
            <div className="setup-components-head">
              <h4>{t('setup.components')}</h4>
              <span>{t('setup.readyCount', { ready: requiredKeys.length - missingKeys.length, total: requiredKeys.length })}</span>
            </div>
            <div className="setup-component-list">
              {requiredKeys.map((key) => {
                const ready = componentReady(key);
                let title = key;
                let desc = '';
                if (key.startsWith('whisperModel:')) {
                  const id = key.slice('whisperModel:'.length);
                  title = `${t('dep.whisperModel')} · ${id}`;
                  desc = t('dep.whisperModel.desc');
                } else if (key.startsWith('ollamaModel:')) {
                  const id = key.slice('ollamaModel:'.length);
                  title = `${t('dep.ollamaModel')} · ${id}`;
                  desc = t('setup.ollamaModelDesc');
                } else {
                  title = t(`dep.${key}` as any);
                  desc = t(`dep.${key}.desc` as any);
                }
                return (
                  <div key={key} className={`setup-component ${ready ? 'is-ready' : ''}`}>
                    <span className={`dep-state ${ready ? 'is-ready' : ''}`}>
                      {ready ? <Check size={13} /> : <DownloadCloud size={13} />}
                    </span>
                    <div className="setup-component-text">
                      <div>{title}</div>
                      <span>{desc}</span>
                    </div>
                    <span className={`setup-tag ${ready ? 'ready' : 'req'}`}>
                      {ready ? t('dep.installed') : t('setup.required')}
                    </span>
                  </div>
                );
              })}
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
            {displayedQueue.map((task) => (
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
                    {task.error ? (
                      <span className="text-danger">{task.error}</span>
                    ) : (
                      task.progressLabel ??
                      (task.status === 'pending'
                        ? t('deps.pending')
                        : task.status === 'done'
                          ? t('deps.done')
                          : '')
                    )}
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
            {info?.version ?? '1.0.0'} · {selectedProfileLabel} · {quality}
          </div>
        </div>
      )}
    </Modal>
  );
}
