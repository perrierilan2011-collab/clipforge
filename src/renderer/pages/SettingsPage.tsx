import { useEffect, useMemo, useState } from 'react';
import {
  Boxes,
  BrainCircuit,
  Check,
  ClipboardPaste,
  DownloadCloud,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Info,
  Languages,
  MonitorCog,
  RefreshCw,
  Search,
  Settings2,
  Sparkles,
  Trash2,
  TriangleAlert,
  Type,
  UserRound,
  Wand2,
  Zap,
} from 'lucide-react';
import {
  ASPECTS,
  formatBytes,
  HW_ACCELS,
  HW_ENCODER_NAMES,
  OLLAMA_MODELS,
  QUALITIES,
  WHISPER_LANGUAGES,
  WHISPER_MODELS,
} from '../../shared/catalog';
import type { UpdateResult, WhisperModelId } from '../../shared/types';
import { useApp } from '../state/AppContext';
import { errorText } from '../lib/helpers';
import {
  Chip,
  ConfirmDialog,
  PageHeader,
  ProgressBar,
  Segmented,
  Select,
  Spinner,
  StatusBadge,
  Toggle,
} from '../components/ui';
import { AccountPanel } from '../components/AccountPanel';

type SettingsTab = 'general' | 'account' | 'storage' | 'ai' | 'performance' | 'fonts' | 'components' | 'updates';

const TABS: { id: SettingsTab; labelKey: string; icon: typeof Settings2 }[] = [
  { id: 'general', labelKey: 'settings.tab.general', icon: Settings2 },
  { id: 'account', labelKey: 'settings.tab.account', icon: UserRound },
  { id: 'storage', labelKey: 'settings.tab.storage', icon: HardDrive },
  { id: 'ai', labelKey: 'settings.tab.ai', icon: BrainCircuit },
  { id: 'performance', labelKey: 'settings.tab.performance', icon: Zap },
  { id: 'fonts', labelKey: 'settings.tab.fonts', icon: Type },
  { id: 'components', labelKey: 'settings.tab.components', icon: Boxes },
  { id: 'updates', labelKey: 'settings.tab.updates', icon: RefreshCw },
];

export function SettingsPage() {
  const {
    t,
    settings,
    saveSettings,
    services,
    deps,
    stats,
    info,
    queue,
    pushToast,
    refreshStats,
    refreshDeps,
    fonts,
    refreshFonts,
    setSetupOpen,
    startServices,
    stopServices,
  } = useApp();
  const [tab, setTab] = useState<SettingsTab>('general');
  const [port, setPort] = useState(String(settings.ollamaPort));
  const [temperature, setTemperature] = useState(settings.ollamaTemperature);
  const [feed, setFeed] = useState(settings.updateFeedUrl);
  const [updateResult, setUpdateResult] = useState<UpdateResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [hwBusy, setHwBusy] = useState(false);
  const [removingModel, setRemovingModel] = useState<string | null>(null);
  const [cleaningModels, setCleaningModels] = useState(false);
  const [fontQuery, setFontQuery] = useState('');
  const [allFontsConfirm, setAllFontsConfirm] = useState(false);

  useEffect(() => {
    setPort(String(settings.ollamaPort));
    setTemperature(settings.ollamaTemperature);
    setFeed(settings.updateFeedUrl);
  }, [settings.ollamaPort, settings.ollamaTemperature, settings.updateFeedUrl]);

  useEffect(() => {
    if (tab === 'components') void refreshDeps();
    if (tab === 'fonts') void refreshFonts();
  }, [tab, refreshDeps, refreshFonts]);

  const activeWhisper = deps.whisperModels.find((m) => m.id === settings.whisperModel);
  const activeOllama = deps.ollamaModels.find((m) => m.id === settings.ollamaModel);
  const unusedModels = useMemo(() => {
    const keys: { key: string; label: string }[] = [];
    for (const model of deps.whisperModels) {
      if (model.installed && model.id !== settings.whisperModel) {
        keys.push({ key: `whisperModel:${model.id}`, label: `Whisper · ${model.label}` });
      }
    }
    for (const model of deps.ollamaModels) {
      if (model.installed && model.id !== settings.ollamaModel) {
        keys.push({ key: `ollamaModel:${model.id}`, label: model.label });
      }
    }
    return keys;
  }, [deps.whisperModels, deps.ollamaModels, settings.whisperModel, settings.ollamaModel]);
  const filteredFonts = useMemo(() => {
    const q = fontQuery.trim().toLowerCase();
    if (!q) return fonts.installed;
    return fonts.installed.filter(
      (font) => font.family.toLowerCase().includes(q) || font.category.toLowerCase().includes(q),
    );
  }, [fonts.installed, fontQuery]);
  const FONT_CATALOG_URL = 'https://perrierilan2011-collab.github.io/clipforge/fonts.html';
  const FONT_GROUPS_UI: { group: string; labelKey: string; descKey: string }[] = [
    { group: 'popular', labelKey: 'fonts.group.popular', descKey: 'fonts.group.popularDesc' },
    { group: 'category:Sans Serif', labelKey: 'fonts.group.sans', descKey: 'fonts.group.sansDesc' },
    { group: 'category:Display', labelKey: 'fonts.group.display', descKey: 'fonts.group.displayDesc' },
    { group: 'category:Serif', labelKey: 'fonts.group.serif', descKey: 'fonts.group.serifDesc' },
    { group: 'category:Handwriting', labelKey: 'fonts.group.handwriting', descKey: 'fonts.group.handwritingDesc' },
    { group: 'category:Monospace', labelKey: 'fonts.group.mono', descKey: 'fonts.group.monoDesc' },
  ];
  const removeModel = async (key: string, label: string) => {
    setRemovingModel(key);
    try {
      await window.clipforge.deps.removeModel(key);
      await refreshDeps();
      pushToast('success', t('settings.modelRemoved'), label);
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    } finally {
      setRemovingModel(null);
    }
  };
  const cleanUnusedModels = async () => {
    if (!unusedModels.length) return;
    setCleaningModels(true);
    try {
      for (const item of unusedModels) {
        await window.clipforge.deps.removeModel(item.key);
      }
      await refreshDeps();
      pushToast('success', t('settings.modelsCleaned', { count: unusedModels.length }));
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    } finally {
      setCleaningModels(false);
    }
  };
  const installFonts = async (selection: { group?: string; ids?: string[] }) => {
    try {
      await window.clipforge.fonts.install(selection);
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    }
  };
  const importClipboardFonts = async () => {
    try {
      await window.clipforge.fonts.installClipboard();
      pushToast('info', t('toast.fontsQueued'), t('toast.fontsQueuedBody'));
    } catch (err) {
      pushToast('error', t('fonts.clipboardEmpty'), errorText(err));
    }
  };
  const removeFont = async (id: string, family: string) => {
    try {
      await window.clipforge.fonts.remove(id);
      await refreshFonts();
      pushToast('success', t('fonts.removed'), family);
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    }
  };
  const requiredComponents = deps.components.filter((c) => c.required);
  const readyComponents = deps.components.filter((c) => c.status === 'ready').length;

  const requiredKeys = useMemo(() => {
    const keys = ['ffmpeg', 'ytdlp', 'python', 'whisper', `whisperModel:${settings.whisperModel}`];
    if (settings.ollamaEnabled) keys.push('ollama', `ollamaModel:${settings.ollamaModel}`);
    return keys;
  }, [settings.whisperModel, settings.ollamaModel, settings.ollamaEnabled]);

  const missingKeys = useMemo(() => {
    const keys: string[] = [];
    for (const comp of deps.components) {
      const needed = comp.required || (comp.id === 'ollama' && settings.ollamaEnabled);
      if (comp.status !== 'ready' && needed) keys.push(comp.id);
    }
    if (!activeWhisper?.installed) keys.push(`whisperModel:${settings.whisperModel}`);
    if (settings.ollamaEnabled && !activeOllama?.installed) keys.push(`ollamaModel:${settings.ollamaModel}`);
    return keys;
  }, [deps, settings.ollamaEnabled, settings.whisperModel, settings.ollamaModel, activeWhisper, activeOllama]);

  const install = async (keys: string[]) => {
    try {
      await window.clipforge.deps.install(keys);
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    }
  };

  const installTaskFor = (key: string) => deps.installQueue.find((task) => task.key === key);

  const savePort = async () => {
    const value = Number(port);
    if (!Number.isFinite(value) || value < 1024 || value > 65535) {
      pushToast('warning', t('settings.portInvalid'));
      setPort(String(settings.ollamaPort));
      return;
    }
    if (value !== settings.ollamaPort) await saveSettings({ ollamaPort: value }, { silent: true });
  };

  const saveTemperature = async (value: number) => {
    setTemperature(value);
    await saveSettings({ ollamaTemperature: value }, { silent: true });
  };

  const pickClipsDir = async () => {
    try {
      const dir = await window.clipforge.settings.pickClipsDir();
      if (dir) {
        await saveSettings({ clipsDir: dir }, { toastTitle: t('toast.settingsSaved') });
        await refreshStats();
      }
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    }
  };

  const cleanup = async () => {
    setCleaning(true);
    try {
      const result = await window.clipforge.system.cleanup();
      await refreshStats();
      setCleanupOpen(false);
      pushToast('success', t('settings.cleanupDone', { size: formatBytes(result.freed, settings.language) }));
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    } finally {
      setCleaning(false);
    }
  };

  const detectHw = async () => {
    setHwBusy(true);
    try {
      const encoder = await window.clipforge.services.detectHw();
      pushToast('success', t('settings.hwDetected', { encoder }));
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    } finally {
      setHwBusy(false);
    }
  };

  const checkUpdates = async () => {
    setChecking(true);
    try {
      if (feed.trim() !== settings.updateFeedUrl) {
        await saveSettings({ updateFeedUrl: feed.trim() }, { silent: true });
      }
      const result = await window.clipforge.system.checkUpdates();
      setUpdateResult(result);
      if (result.status === 'available') {
        pushToast('info', t('notify.updateAvailable'), result.latestVersion);
      }
    } catch (err) {
      setUpdateResult({
        status: 'error',
        currentVersion: info?.version ?? '1.0.0',
        message: errorText(err),
      });
    } finally {
      setChecking(false);
    }
  };

  const running = queue.filter((task) => task.status === 'running').length;
  const diskPct = stats && stats.diskTotalBytes > 0 ? (stats.dataDirBytes / stats.diskTotalBytes) * 100 : 0;

  return (
    <div className="page settings-page">
      <PageHeader title={t('settings.title')} subtitle={t('settings.subtitle')} />

      <div className="settings-layout">
        <aside className="settings-tabs">
          {TABS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`settings-tab ${tab === item.id ? 'is-active' : ''}`}
                onClick={() => setTab(item.id)}
              >
                <Icon size={17} />
                {(t as (k: string) => string)(item.labelKey)}
                {item.id === 'components' && deps.installing && <span className="tab-dot" />}
              </button>
            );
          })}
          <div className="settings-tabs-foot">
            <Info size={14} />
            <span>ClipForge {info?.version ?? '1.0.0'}</span>
          </div>
        </aside>

        <div className="settings-content">
          {tab === 'general' && (
            <>
              <section className="settings-section">
                <h3>{t('settings.language')}</h3>
                <p>{t('settings.languageDesc')}</p>
                <div className="language-grid">
                  {[
                    { id: 'fr', label: t('settings.language.fr'), flag: 'FR' },
                    { id: 'en', label: t('settings.language.en'), flag: 'EN' },
                  ].map((lang) => (
                    <button
                      key={lang.id}
                      type="button"
                      className={`language-card ${settings.language === lang.id ? 'is-active' : ''}`}
                      onClick={() => void saveSettings({ language: lang.id as 'fr' | 'en' }, { silent: true })}
                    >
                      <span className="language-flag">{lang.flag}</span>
                      <span>{lang.label}</span>
                      {settings.language === lang.id && <Check size={15} />}
                    </button>
                  ))}
                  <div className="language-note">
                    <Languages size={15} />
                    {t('app.tagline')}
                  </div>
                </div>
              </section>

              <section className="settings-section">
                <div className="setting-row">
                  <div>
                    <h4>{t('settings.launchAtLogin')}</h4>
                    <p>{t('settings.launchAtLoginDesc')}</p>
                  </div>
                  <Toggle
                    checked={settings.launchAtLogin}
                    onChange={(v) => void saveSettings({ launchAtLogin: v }, { silent: true })}
                  />
                </div>
                <div className="setting-row">
                  <div>
                    <h4>{t('settings.notifications')}</h4>
                    <p>{t('settings.notificationsDesc')}</p>
                  </div>
                  <Toggle
                    checked={settings.notifications}
                    onChange={(v) => void saveSettings({ notifications: v }, { silent: true })}
                  />
                </div>
              </section>

              <section className="settings-section settings-info-card">
                <div className="info-card-icon">
                  <MonitorCog size={20} />
                </div>
                <div>
                  <h4>{t('settings.trayTitle')}</h4>
                  <p>{t('settings.trayDesc')}</p>
                </div>
              </section>

              <section className="settings-section">
                <div className="setting-row">
                  <div>
                    <h4>{t('settings.setupAssistant')}</h4>
                    <p>{t('settings.setupAssistantDesc')}</p>
                  </div>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setSetupOpen(true)}>
                    <Wand2 size={15} />
                    {t('settings.openWizard')}
                  </button>
                </div>
                <div className="setting-row">
                  <div>
                    <h4>{t('settings.openLogs')}</h4>
                    <p className="mono text-dim">{info?.logsDir}</p>
                  </div>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void window.clipforge.app.openPath('logs')}>
                    <FolderOpen size={15} />
                    {t('common.open')}
                  </button>
                </div>
                <div className="setting-row">
                  <div>
                    <h4>{t('settings.dataDir')}</h4>
                    <p className="mono text-dim">{info?.userData}</p>
                  </div>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void window.clipforge.app.openPath('userData')}>
                    <FolderOpen size={15} />
                    {t('settings.openDataDir')}
                  </button>
                </div>
              </section>
            </>
          )}

          {tab === 'storage' && (
            <>
              <section className="settings-section">
                <h3>{t('settings.clipsDir')}</h3>
                <p>{t('settings.clipsDirDesc')}</p>
                <div className="path-row">
                  <input className="input mono" value={settings.clipsDir} readOnly />
                  <button type="button" className="btn btn-outline" onClick={() => void pickClipsDir()}>
                    <FolderOpen size={15} />
                    {t('common.browse')}
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={() => void window.clipforge.app.openPath('clips')}>
                    {t('common.open')}
                  </button>
                </div>
              </section>

              <section className="settings-section">
                <h3>{t('settings.exportDefaults')}</h3>
                <div className="setting-row">
                  <div>
                    <h4>{t('settings.exportQuality')}</h4>
                    <p>{t('settings.exportQualityDesc')}</p>
                  </div>
                  <Segmented
                    options={QUALITIES.map((q) => ({ value: q.id, label: t(q.labelKey as any) }))}
                    value={settings.exportQuality}
                    onChange={(quality) => void saveSettings({ exportQuality: quality }, { silent: true })}
                  />
                </div>
                <div className="setting-row">
                  <div>
                    <h4>{t('settings.defaultAspect')}</h4>
                  </div>
                  <Segmented
                    options={ASPECTS.map((a) => ({ value: a.id, label: a.label }))}
                    value={settings.defaultAspect}
                    onChange={(aspect) => void saveSettings({ defaultAspect: aspect, defaultFormat: aspect }, { silent: true })}
                  />
                </div>
                <div className="setting-row">
                  <div>
                    <h4>{t('settings.keepSource')}</h4>
                    <p>{t('settings.keepSourceDesc')}</p>
                  </div>
                  <Toggle
                    checked={settings.keepSourceFiles}
                    onChange={(v) => void saveSettings({ keepSourceFiles: v }, { silent: true })}
                  />
                </div>
              </section>

              <section className="settings-section">
                <h3>{t('settings.diskTitle')}</h3>
                <div className="disk-card">
                  <div className="disk-head">
                    <span>{t('settings.diskUsedByApp')}</span>
                    <strong>{formatBytes(stats?.dataDirBytes ?? 0, settings.language)}</strong>
                  </div>
                  <ProgressBar value={diskPct} height={8} />
                  <div className="disk-meta">
                    <span>{t('settings.diskFree')} : {formatBytes(stats?.diskFreeBytes ?? 0, settings.language)}</span>
                    <span>{formatBytes(stats?.tempBytes ?? 0, settings.language)} {t('settings.diskTemp').toLowerCase()}</span>
                  </div>
                  <div className="disk-actions">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => void window.clipforge.app.openPath('userData')}>
                      <FolderOpen size={15} />
                      {t('settings.openDataDir')}
                    </button>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setCleanupOpen(true)}>
                      <Trash2 size={15} />
                      {t('settings.cleanup')}
                    </button>
                  </div>
                  <p className="hint">{t('settings.cleanupDesc')}</p>
                </div>
              </section>
            </>
          )}

          {tab === 'ai' && (
            <>
              <section className="settings-section">
                <div className="setting-row">
                  <div>
                    <h3>{t('settings.aiCleanup')}</h3>
                    <p>{t('settings.aiCleanupDesc')}</p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => void cleanUnusedModels()}
                    disabled={unusedModels.length === 0 || cleaningModels}
                  >
                    {cleaningModels ? <Spinner size={14} /> : <Trash2 size={14} />}
                    {t('settings.aiCleanupAction', { count: unusedModels.length })}
                  </button>
                </div>
                <p className="hint">{t('settings.aiRemoveHint')}</p>
              </section>

              <section className="settings-section">
                <h3>{t('settings.aiWhisper')}</h3>
                <p>{t('settings.aiWhisperDesc')}</p>
                <div className="model-grid">
                  {deps.whisperModels.map((model) => {
                    const active = settings.whisperModel === model.id;
                    const task = installTaskFor(`whisperModel:${model.id}`);
                    return (
                      <div key={model.id} className={`model-card ${active ? 'is-active' : ''}`}>
                        <div className="model-head">
                          <strong>{model.label}</strong>
                          {model.recommended && <Chip tone="violet">{t('dep.recommended')}</Chip>}
                          {active && <Chip tone="green">{t('deps.activeModel')}</Chip>}
                        </div>
                        <p>{t(model.description as any)}</p>
                        <div className="model-meta">
                          <span>{formatBytes(model.sizeBytes, settings.language)}</span>
                          <span className={model.installed ? 'text-success' : 'text-dim'}>
                            {model.installed ? t('settings.modelInstalled') : t('settings.modelMissing')}
                          </span>
                        </div>
                        {task && task.status === 'running' && <ProgressBar value={task.progress} height={5} />}
                        <div className="model-actions">
                          {model.installed ? (
                            <button
                              type="button"
                              className={`btn btn-sm ${active ? 'btn-success-soft' : 'btn-outline'}`}
                              disabled={active}
                              onClick={() => void saveSettings({ whisperModel: model.id as WhisperModelId }, { toastTitle: t('toast.settingsSaved') })}
                            >
                              {active ? <Check size={14} /> : null}
                              {active ? t('deps.inUse') : t('deps.useModel')}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => void install([`whisperModel:${model.id}`])}
                              disabled={!!task && (task.status === 'running' || task.status === 'pending')}
                            >
                              {task && (task.status === 'running' || task.status === 'pending') ? <Spinner size={14} /> : <DownloadCloud size={14} />}
                              {t('deps.downloadModel')}
                            </button>
                          )}
                          <button
                            type="button"
                            className="icon-btn model-folder-btn"
                            title={t('settings.openModelFolder')}
                            aria-label={t('settings.openModelFolder')}
                            onClick={() => void window.clipforge.deps.openModel('whisper', model.id)}
                          >
                            <FolderOpen size={15} />
                          </button>
                          {model.installed && !active && (
                            <button
                              type="button"
                              className="icon-btn model-folder-btn"
                              title={t('settings.removeModel')}
                              aria-label={t('settings.removeModel')}
                              disabled={removingModel === `whisperModel:${model.id}`}
                              onClick={() => void removeModel(`whisperModel:${model.id}`, model.label)}
                            >
                              {removingModel === `whisperModel:${model.id}` ? <Spinner size={14} /> : <Trash2 size={15} />}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="settings-two-col">
                  <label className="field">
                    <span className="field-label">{t('settings.whisperLanguage')}</span>
                    <Select
                      value={settings.whisperLanguage}
                      options={WHISPER_LANGUAGES.map((lang) => ({ value: lang.id, label: lang.label }))}
                      onChange={(value) => void saveSettings({ whisperLanguage: value }, { silent: true })}
                      ariaLabel={t('settings.whisperLanguage')}
                    />
                    <span className="hint">{t('settings.whisperLanguageDesc')}</span>
                  </label>
                  <label className="field">
                    <span className="field-label">{t('settings.whisperDevice')}</span>
                    <Select
                      value={settings.whisperDevice}
                      options={[
                        { value: 'auto', label: t('settings.device.auto') },
                        { value: 'cpu', label: t('settings.device.cpu') },
                        { value: 'cuda', label: t('settings.device.cuda') },
                      ]}
                      onChange={(value) => void saveSettings({ whisperDevice: value as any }, { silent: true })}
                      ariaLabel={t('settings.whisperDevice')}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">{t('settings.whisperCompute')}</span>
                    <Select
                      value={settings.whisperCompute}
                      options={[
                        { value: 'auto', label: t('settings.compute.auto') },
                        { value: 'int8', label: t('settings.compute.int8') },
                        { value: 'float16', label: t('settings.compute.float16') },
                        { value: 'int8_float16', label: t('settings.compute.int8_float16') },
                      ]}
                      onChange={(value) => void saveSettings({ whisperCompute: value as any }, { silent: true })}
                      ariaLabel={t('settings.whisperCompute')}
                    />
                  </label>
                </div>
              </section>

              <section className="settings-section">
                <div className="setting-row">
                  <div>
                    <h3>{t('settings.aiOllama')}</h3>
                    <p>{t('settings.aiOllamaDesc')}</p>
                  </div>
                  <Toggle
                    checked={settings.ollamaEnabled}
                    onChange={(v) => {
                      void saveSettings({ ollamaEnabled: v }, { silent: true });
                      if (!v) pushToast('info', t('services.fallbackHeuristic'));
                    }}
                  />
                </div>

                {settings.ollamaEnabled && (
                  <>
                    <div className="settings-two-col">
                      <label className="field">
                        <span className="field-label">{t('settings.ollamaPort')}</span>
                        <input
                          className="input"
                          type="number"
                          min={1024}
                          max={65535}
                          value={port}
                          onChange={(e) => setPort(e.target.value)}
                          onBlur={() => void savePort()}
                        />
                        <span className="hint">{t('settings.ollamaPortDesc')}</span>
                      </label>
                      <label className="field">
                        <span className="field-label">{t('settings.temperature')}</span>
                        <div className="slider-head">
                          <span className="hint">{t('settings.temperatureDesc')}</span>
                          <span className="slider-value">{temperature.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1.5}
                          step={0.05}
                          value={temperature}
                          onChange={(e) => setTemperature(Number(e.target.value))}
                          onMouseUp={(e) => void saveTemperature(Number((e.target as HTMLInputElement).value))}
                          onTouchEnd={(e) => void saveTemperature(Number((e.target as HTMLInputElement).value))}
                        />
                      </label>
                    </div>

                    <div className="model-grid">
                      {deps.ollamaModels.map((model) => {
                        const active = settings.ollamaModel === model.id;
                        const task = installTaskFor(`ollamaModel:${model.id}`);
                        return (
                          <div key={model.id} className={`model-card ${active ? 'is-active' : ''}`}>
                            <div className="model-head">
                              <strong>{model.label}</strong>
                              {model.recommended && <Chip tone="violet">{t('dep.recommended')}</Chip>}
                              {active && <Chip tone="green">{t('deps.activeModel')}</Chip>}
                            </div>
                            <p>{t(model.description as any)}</p>
                            <div className="model-meta">
                              <span>{formatBytes(model.sizeBytes, settings.language)}</span>
                              <span className={model.installed ? 'text-success' : 'text-dim'}>
                                {model.installed ? t('settings.modelInstalled') : t('settings.modelMissing')}
                              </span>
                            </div>
                            {task && task.status === 'running' && <ProgressBar value={task.progress} height={5} />}
                            <div className="model-actions">
                              {model.installed ? (
                                <button
                                  type="button"
                                  className={`btn btn-sm ${active ? 'btn-success-soft' : 'btn-outline'}`}
                                  disabled={active}
                                  onClick={() => void saveSettings({ ollamaModel: model.id }, { toastTitle: t('toast.settingsSaved') })}
                                >
                                  {active ? t('deps.inUse') : t('deps.useModel')}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-outline btn-sm"
                                  onClick={() => void install([`ollamaModel:${model.id}`])}
                                  disabled={!!task && (task.status === 'running' || task.status === 'pending')}
                                >
                                  {task && (task.status === 'running' || task.status === 'pending') ? <Spinner size={14} /> : <DownloadCloud size={14} />}
                                  {t('deps.downloadModel')}
                                </button>
                              )}
                              <button
                                type="button"
                                className="icon-btn model-folder-btn"
                                title={t('settings.openModelFolder')}
                                aria-label={t('settings.openModelFolder')}
                                onClick={() => void window.clipforge.deps.openModel('ollama', model.id)}
                              >
                                <FolderOpen size={15} />
                              </button>
                              {model.installed && !active && (
                                <button
                                  type="button"
                                  className="icon-btn model-folder-btn"
                                  title={t('settings.removeModel')}
                                  aria-label={t('settings.removeModel')}
                                  disabled={removingModel === `ollamaModel:${model.id}`}
                                  onClick={() => void removeModel(`ollamaModel:${model.id}`, model.label)}
                                >
                                  {removingModel === `ollamaModel:${model.id}` ? <Spinner size={14} /> : <Trash2 size={15} />}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}

                <div className="ai-status-row">
                  <div>
                    <span className="field-label">{t('settings.aiStatus')}</span>
                    <div className="ai-status-chips">
                      <Chip tone={activeWhisper?.installed ? 'green' : 'red'}>
                        Whisper · {settings.whisperModel}
                      </Chip>
                      <Chip tone={settings.ollamaEnabled ? (activeOllama?.installed ? 'green' : 'amber') : 'neutral'}>
                        Ollama · {settings.ollamaEnabled ? settings.ollamaModel : t('common.none')}
                      </Chip>
                      <Chip tone={services.ollama.state === 'ready' ? 'green' : 'amber'}>
                        {services.ollama.state === 'ready' ? t('services.ready') : t('services.ollamaOptional')}
                      </Chip>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => void window.clipforge.services.refresh()}
                  >
                    <RefreshCw size={15} />
                    {t('common.refresh')}
                  </button>
                </div>
              </section>
            </>
          )}

          {tab === 'performance' && (
            <>
              <section className="settings-section">
                <h3>{t('settings.hwTitle')}</h3>
                <div className="setting-row">
                  <div>
                    <h4>{t('settings.hwAccel')}</h4>
                    <p>{t('settings.hwAccelDesc')}</p>
                  </div>
                  <Select
                    value={settings.hwAccel}
                    options={HW_ACCELS.map((hw) => ({ value: hw.id, label: t(hw.labelKey as any) }))}
                    onChange={(value) => void saveSettings({ hwAccel: value as any }, { silent: true })}
                    className="hw-accel-select"
                    ariaLabel={t('settings.hwAccel')}
                  />
                </div>
                <div className="hw-detect-row">
                  <div className="hw-detected">
                    <span className="hw-dot" />
                    {services.hwEncoder
                      ? t('settings.hwDetected', { encoder: services.hwEncoder })
                      : t('settings.hwNone')}
                  </div>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => void detectHw()} disabled={hwBusy}>
                    {hwBusy ? <Spinner size={14} /> : <MonitorCog size={15} />}
                    {hwBusy ? t('settings.hwTesting') : t('settings.hwDetect')}
                  </button>
                </div>
                <div className="hw-list">
                  {HW_ACCELS.filter((hw) => hw.id !== 'auto').map((hw) => (
                    <div key={hw.id} className="hw-item">
                      <span>{t(hw.labelKey as any)}</span>
                      <span className="mono text-dim">{hw.encoder ?? 'libx264'}</span>
                      <Chip tone={services.hwEncoder === hw.encoder ? 'green' : 'neutral'}>
                        {services.hwEncoder === hw.encoder ? t('services.ready') : t('common.unknown')}
                      </Chip>
                    </div>
                  ))}
                </div>
              </section>

              <section className="settings-section">
                <div className="setting-row">
                  <div>
                    <h4>{t('settings.concurrent')}</h4>
                    <p>{t('settings.concurrentDesc')}</p>
                  </div>
                  <Segmented
                    options={[1, 2, 3, 4].map((n) => ({ value: String(n), label: `${n}` }))}
                    value={String(settings.concurrentJobs)}
                    onChange={(value) => void saveSettings({ concurrentJobs: Number(value) }, { silent: true })}
                  />
                </div>
                <div className="setting-row">
                  <div>
                    <h4>{t('settings.autoResume')}</h4>
                    <p>{t('settings.autoResumeDesc')}</p>
                  </div>
                  <Toggle
                    checked={settings.autoResume}
                    onChange={(v) => void saveSettings({ autoResume: v }, { silent: true })}
                  />
                </div>
              </section>

              <section className="settings-section">
                <div className="setting-row">
                  <div>
                    <h4>{t('services.title')}</h4>
                    <p>{services.status === 'running' ? t('services.desc.running') : t('services.desc.stopped')}</p>
                  </div>
                  <div className="row-actions">
                    <StatusBadge status={services.status} />
                    {services.status === 'running' ? (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void stopServices()} disabled={running > 0}>
                        {t('services.stop')}
                      </button>
                    ) : (
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => void startServices()}>
                        {t('services.start')}
                      </button>
                    )}
                  </div>
                </div>
                {services.status === 'running' && (
                  <div className="hw-list">
                    <div className="hw-item">
                      <span>{t('services.videoEngine')}</span>
                      <span className="text-dim">{services.ffmpeg.detail}</span>
                      <Chip tone="green">{t('services.ready')}</Chip>
                    </div>
                    <div className="hw-item">
                      <span>{t('services.transcription')}</span>
                      <span className="text-dim">{services.whisper.detail}</span>
                      <Chip tone={services.whisper.state === 'ready' ? 'green' : 'amber'}>{services.whisper.state === 'ready' ? t('services.ready') : t('services.warning')}</Chip>
                    </div>
                    <div className="hw-item">
                      <span>{t('services.aiAnalysis')}</span>
                      <span className="text-dim">{services.ollama.detail}</span>
                      <Chip tone={services.ollama.state === 'ready' ? 'green' : 'amber'}>{services.ollama.state === 'ready' ? t('services.ready') : t('services.warning')}</Chip>
                    </div>
                  </div>
                )}
              </section>
            </>
          )}

          {tab === 'components' && (
            <>
              <section className="settings-section">
                <div className="deps-overview">
                  <div className="deps-overview-icon">
                    <Boxes size={22} />
                  </div>
                  <div className="deps-overview-text">
                    <h3>{t('deps.title')}</h3>
                    <p>{t('deps.subtitle')}</p>
                    <div className="deps-progress">
                      <span>{t('deps.readyOf', { ready: readyComponents, total: deps.components.length })}</span>
                      <ProgressBar value={deps.components.length ? (readyComponents / deps.components.length) * 100 : 0} height={5} />
                    </div>
                  </div>
                  <div className="deps-actions">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => void install(missingKeys)}
                      disabled={deps.installing || missingKeys.length === 0}
                    >
                      {deps.installing ? <Spinner size={15} /> : <DownloadCloud size={15} />}
                      {deps.installing ? t('dep.installing') : t('deps.installMissing')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => void install(requiredKeys)}
                      disabled={deps.installing}
                    >
                      {t('deps.repair')}
                    </button>
                  </div>
                </div>
                <p className="hint">{t('deps.repairHint')}</p>

                {deps.installQueue.length > 0 && (
                  <div className="install-panel">
                    <div className="install-panel-head">
                      <h4>{deps.installing ? t('deps.installingTitle') : t('deps.installDone')}</h4>
                      {deps.installing && (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void window.clipforge.deps.cancel()}>
                          {t('deps.cancel')}
                        </button>
                      )}
                    </div>
                    {deps.installQueue.map((task) => (
                      <div key={task.key} className={`install-row is-${task.status}`}>
                        <span className="install-state">
                          {task.status === 'done' ? <Check size={15} /> : task.status === 'running' ? <Spinner size={15} /> : task.status === 'error' ? <TriangleAlert size={15} /> : <span className="install-dot" />}
                        </span>
                        <div className="install-info">
                          <div className="install-label">
                            {task.label}
                            <span className="install-pct">{task.status === 'running' ? `${Math.round(task.progress)} %` : ''}</span>
                          </div>
                          <ProgressBar value={task.status === 'done' ? 100 : task.progress} height={4} tone={task.status === 'error' ? 'red' : task.status === 'done' ? 'green' : 'violet'} />
                          {task.error && <div className="install-detail text-danger">{task.error}</div>}
                          {!task.error && task.progressLabel && <div className="install-detail">{task.progressLabel}</div>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="settings-section">
                <h3>{t('deps.title')}</h3>
                <div className="component-list">
                  {deps.components.map((comp) => {
                    const task = installTaskFor(comp.id);
                    return (
                      <div key={comp.id} className="component-row">
                        <div className={`component-state ${comp.status}`}>
                          {comp.status === 'ready' ? <Check size={15} /> : <DownloadCloud size={15} />}
                        </div>
                        <div className="component-info">
                          <div className="component-name">
                            {t(`dep.${comp.id}` as any)}
                            {comp.required ? <Chip tone="violet">{t('dep.required')}</Chip> : <Chip tone="neutral">{t('dep.optional')}</Chip>}
                          </div>
                          <div className="component-desc">{t(`dep.${comp.id}.desc` as any)}</div>
                          {comp.version && <div className="component-version mono">{comp.version}</div>}
                          {task && task.status === 'running' && <ProgressBar value={task.progress} height={4} />}
                        </div>
                        <div className="component-actions">
                          <Chip tone={comp.status === 'ready' ? 'green' : 'amber'}>
                            {comp.status === 'ready' ? t('dep.installed') : t('dep.missing')}
                          </Chip>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => void install([comp.id])}
                            disabled={!!task && (task.status === 'running' || task.status === 'pending')}
                          >
                            {task && (task.status === 'running' || task.status === 'pending') ? <Spinner size={14} /> : <DownloadCloud size={14} />}
                            {comp.status === 'ready' ? t('dep.reinstall') : t('dep.install')}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="settings-section">
                <h3>{t('deps.whisperModels')}</h3>
                <div className="model-rows">
                  {deps.whisperModels.map((model) => {
                    const task = installTaskFor(`whisperModel:${model.id}`);
                    return (
                      <div key={model.id} className="model-row">
                        <div className="model-row-name">
                          <strong>{model.label}</strong>
                          <span>{formatBytes(model.sizeBytes, settings.language)}</span>
                          {model.recommended && <Chip tone="violet">{t('dep.recommended')}</Chip>}
                          {settings.whisperModel === model.id && <Chip tone="green">{t('deps.activeModel')}</Chip>}
                        </div>
                        <div className="model-row-actions">
                          <Chip tone={model.installed ? 'green' : 'neutral'}>
                            {model.installed ? t('dep.installed') : t('dep.missing')}
                          </Chip>
                          {model.installed ? (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              disabled={settings.whisperModel === model.id}
                              onClick={() => void saveSettings({ whisperModel: model.id as any }, { silent: true })}
                            >
                              {t('deps.useModel')}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => void install([`whisperModel:${model.id}`])}
                              disabled={!!task && (task.status === 'running' || task.status === 'pending')}
                            >
                              {task && (task.status === 'running' || task.status === 'pending') ? <Spinner size={14} /> : <DownloadCloud size={14} />}
                              {t('deps.downloadModel')}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {settings.ollamaEnabled && (
                <section className="settings-section">
                  <h3>{t('deps.ollamaModels')}</h3>
                  <div className="model-rows">
                    {deps.ollamaModels.map((model) => {
                      const task = installTaskFor(`ollamaModel:${model.id}`);
                      return (
                        <div key={model.id} className="model-row">
                          <div className="model-row-name">
                            <strong>{model.label}</strong>
                            <span>{formatBytes(model.sizeBytes, settings.language)}</span>
                            {model.recommended && <Chip tone="violet">{t('dep.recommended')}</Chip>}
                            {settings.ollamaModel === model.id && <Chip tone="green">{t('deps.activeModel')}</Chip>}
                          </div>
                          <div className="model-row-actions">
                            <Chip tone={model.installed ? 'green' : 'neutral'}>
                              {model.installed ? t('dep.installed') : t('dep.missing')}
                            </Chip>
                            {model.installed ? (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                disabled={settings.ollamaModel === model.id}
                                onClick={() => void saveSettings({ ollamaModel: model.id }, { silent: true })}
                              >
                                {t('deps.useModel')}
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                onClick={() => void install([`ollamaModel:${model.id}`])}
                                disabled={!!task && (task.status === 'running' || task.status === 'pending')}
                              >
                                {task && (task.status === 'running' || task.status === 'pending') ? <Spinner size={14} /> : <DownloadCloud size={14} />}
                                {t('deps.downloadModel')}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}

          {tab === 'fonts' && (
            <>
              <section className="settings-section">
                <div className="font-lib-overview">
                  <div className="font-lib-icon">
                    <Type size={22} />
                  </div>
                  <div className="font-lib-overview-text">
                    <h4>{t('fonts.title')}</h4>
                    <p>{t('fonts.desc')}</p>
                  </div>
                  <div className="font-lib-stats">
                    <div className="font-lib-stat">
                      <span>{t('fonts.installedLabel')}</span>
                      <strong>{fonts.installed.length}</strong>
                    </div>
                    <div className="font-lib-stat">
                      <span>{t('fonts.catalogLabel')}</span>
                      <strong>{fonts.catalogCount}</strong>
                    </div>
                  </div>
                </div>
                <div className="font-lib-actions">
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => void importClipboardFonts()} disabled={fonts.state.installing}>
                    <ClipboardPaste size={15} />
                    {t('fonts.importClipboard')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => void window.clipforge.app.openExternal(FONT_CATALOG_URL)}
                  >
                    <ExternalLink size={15} />
                    {t('fonts.openCatalog')}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void window.clipforge.fonts.openFolder()}>
                    <FolderOpen size={15} />
                    {t('fonts.openFolder')}
                  </button>
                </div>
                <p className="hint">{t('fonts.clipboardHint')}</p>

                {fonts.state.installing && (
                  <div className="font-lib-progress">
                    <div className="font-lib-progress-head">
                      <strong>{t('fonts.installingTitle')}</strong>
                      <span className="mono">
                        {fonts.state.completed + fonts.state.failed} / {fonts.state.total}
                      </span>
                    </div>
                    <ProgressBar
                      value={fonts.state.total > 0 ? ((fonts.state.completed + fonts.state.failed) / fonts.state.total) * 100 : 0}
                      height={6}
                    />
                    <div className="font-lib-progress-meta">
                      <span>
                        {fonts.state.currentFamily
                          ? t('fonts.installingCurrent', { family: fonts.state.currentFamily })
                          : t('fonts.installingPreparing')}
                      </span>
                      <span>
                        {formatBytes(fonts.state.downloadedBytes, settings.language)} / {formatBytes(fonts.state.totalBytes, settings.language)}
                      </span>
                    </div>
                    <div className="font-lib-actions">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void window.clipforge.fonts.cancel()}>
                        {t('deps.cancel')}
                      </button>
                    </div>
                  </div>
                )}
                <div className="font-lib-quick">
                  {FONT_GROUPS_UI.map((item) => (
                    <button
                      key={item.group}
                      type="button"
                      className="font-lib-quick-btn"
                      disabled={fonts.state.installing}
                      onClick={() => void installFonts({ group: item.group })}
                    >
                      <strong>{t(item.labelKey as any)}</strong>
                      <span>{t(item.descKey as any)}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    className="font-lib-quick-btn"
                    disabled={fonts.state.installing}
                    onClick={() => setAllFontsConfirm(true)}
                  >
                    <strong>{t('fonts.group.all')}</strong>
                    <span>{t('fonts.group.allDesc')}</span>
                  </button>
                </div>
              </section>

              <section className="settings-section">
                <h3>{t('fonts.installedTitle')}</h3>
                <div className="font-lib-search-row">
                  <input
                    className="input"
                    type="search"
                    value={fontQuery}
                    onChange={(e) => setFontQuery(e.target.value)}
                    placeholder={t('fonts.searchInstalled')}
                    aria-label={t('fonts.searchInstalled')}
                  />
                  <span className="hint">
                    <Search size={12} /> {filteredFonts.length}
                  </span>
                </div>
                {fonts.installed.length === 0 ? (
                  <div className="font-lib-empty">{t('fonts.emptyInstalled')}</div>
                ) : filteredFonts.length === 0 ? (
                  <div className="font-lib-empty">{t('fonts.noMatch')}</div>
                ) : (
                  <div className="font-lib-list">
                    {filteredFonts.map((font) => (
                      <div key={font.id} className="font-lib-row">
                        <span className="font-lib-sample" style={{ fontFamily: `'${font.family}', sans-serif` }}>
                          Aa
                        </span>
                        <span className="font-lib-info">
                          <strong style={{ fontFamily: `'${font.family}', sans-serif` }}>{font.family}</strong>
                          <small>
                            {font.category} · {formatBytes(font.sizeBytes, settings.language)}
                          </small>
                        </span>
                        <button
                          type="button"
                          className="icon-btn model-folder-btn"
                          title={t('fonts.remove')}
                          aria-label={t('fonts.remove')}
                          onClick={() => void removeFont(font.id, font.family)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}

          {tab === 'account' && <AccountPanel />}

          {tab === 'updates' && (
            <>
              <section className="settings-section">
                <h3>{t('settings.updatesTitle')}</h3>
                <div className="update-version-card">
                  <div className="update-version-icon">
                    <Sparkles size={22} />
                  </div>
                  <div>
                    <span>{t('settings.currentVersion')}</span>
                    <strong>ClipForge {info?.version ?? '1.0.0'}</strong>
                  </div>
                  <Chip tone="green">{info?.isPackaged ? 'Windows' : 'DEV'}</Chip>
                </div>
                <label className="field">
                  <span className="field-label">{t('settings.updateFeed')}</span>
                  <input
                    className="input"
                    placeholder="https://exemple.com/clipforge-update.json"
                    value={feed}
                    onChange={(e) => setFeed(e.target.value)}
                  />
                  <span className="hint">{t('settings.updateFeedDesc')}</span>
                </label>
                <div className="update-actions">
                  <button type="button" className="btn btn-primary" onClick={() => void checkUpdates()} disabled={checking}>
                    {checking ? <Spinner size={16} /> : <RefreshCw size={16} />}
                    {checking ? t('settings.checking') : t('settings.checkUpdates')}
                  </button>
                </div>
                {updateResult && (
                  <div className={`update-result status-${updateResult.status}`}>
                    {updateResult.status === 'available' ? (
                      <>
                        <div className="update-result-head">
                          <Sparkles size={17} />
                          <strong>{t('settings.updateAvailable', { version: updateResult.latestVersion ?? '' })}</strong>
                        </div>
                        {updateResult.notes && (
                          <div className="update-notes">
                            <span>{t('settings.updateNotes')}</span>
                            <p>{updateResult.notes}</p>
                          </div>
                        )}
                        {updateResult.downloadUrl && (
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => void window.clipforge.app.openExternal(updateResult.downloadUrl!)}
                          >
                            <ExternalLink size={15} />
                            {t('settings.updateDownload')}
                          </button>
                        )}
                      </>
                    ) : updateResult.status === 'up-to-date' ? (
                      <div className="update-result-head">
                        <Check size={17} />
                        {t('settings.updateUpToDate')}
                      </div>
                    ) : updateResult.status === 'disabled' ? (
                      <div className="update-result-head">
                        <Info size={17} />
                        {t('settings.updateDisabled')}
                      </div>
                    ) : (
                      <div className="update-result-head">
                        <TriangleAlert size={17} />
                        {t('settings.updateError', { message: updateResult.message ?? '' })}
                      </div>
                    )}
                  </div>
                )}
              </section>

              <section className="settings-section">
                <h3>{t('settings.about')}</h3>
                <p>{t('settings.aboutDesc')}</p>
                <div className="about-grid">
                  <div>
                    <span>{t('settings.dataDir')}</span>
                    <span className="mono">{info?.userData}</span>
                  </div>
                  <div>
                    <span>{t('settings.clipsDir')}</span>
                    <span className="mono">{info?.clipsDir}</span>
                  </div>
                  <div>
                    <span>Runtime</span>
                    <span className="mono">{info?.runtimeDir}</span>
                  </div>
                </div>
              </section>
            </>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={allFontsConfirm}
        title={t('fonts.installAllConfirm')}
        message={t('fonts.installAllConfirmDesc')}
        busy={false}
        confirmLabel={t('fonts.group.all')}
        onCancel={() => setAllFontsConfirm(false)}
        onConfirm={() => {
          setAllFontsConfirm(false);
          void installFonts({ group: 'all' });
        }}
      />
      <ConfirmDialog
        open={cleanupOpen}
        title={t('settings.cleanupConfirm')}
        message={t('settings.cleanupConfirmDesc')}
        danger
        busy={cleaning}
        confirmLabel={t('settings.cleanup')}
        onCancel={() => setCleanupOpen(false)}
        onConfirm={() => void cleanup()}
      />
    </div>
  );
}
