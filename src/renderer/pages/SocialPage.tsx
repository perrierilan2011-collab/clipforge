import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  Check,
  ChevronLeft,
  Clock3,
  Copy,
  ExternalLink,
  Facebook,
  FolderPlus,
  Instagram,
  Linkedin,
  MessageCircle,
  MessagesSquare,
  Music2,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Share2,
  ShieldCheck,
  TestTube2,
  Trash2,
  Twitter,
  Users,
  Webhook,
  Youtube,
} from 'lucide-react';
import {
  defaultSocialFields,
  getSocialPlatform,
  SOCIAL_PLATFORMS,
  socialFieldLabel,
  socialGuideUrl,
  socialText,
} from '../../shared/social';
import type {
  SocialAccount,
  SocialAccountInput,
  SocialFolder,
  SocialFolderInput,
  SocialJobStatus,
  SocialJobView,
  SocialPlatformDefinition,
  SocialPlatformId,
  SocialSettings,
} from '../../shared/types';
import { mediaUrl } from '../../shared/media';
import { useApp } from '../state/AppContext';
import { errorText, formatDate } from '../lib/helpers';
import {
  Chip,
  ConfirmDialog,
  EmptyState,
  Modal,
  PageHeader,
  Segmented,
  Select,
  Spinner,
  Toggle,
} from '../components/ui';

const PLATFORM_ICONS: Record<SocialPlatformId, typeof Share2> = {
  youtube: Youtube,
  tiktok: Music2,
  instagram: Instagram,
  facebook: Facebook,
  x: Twitter,
  threads: MessageCircle,
  linkedin: Linkedin,
  discord: MessagesSquare,
  telegram: Send,
  webhook: Webhook,
};

type SocialTab = 'accounts' | 'folders' | 'jobs' | 'settings';
type JobFilter = 'all' | SocialJobStatus;

function PlatformIcon({ platform, size = 20 }: { platform: SocialPlatformId; size?: number }) {
  const Icon = PLATFORM_ICONS[platform] ?? Share2;
  return <Icon size={size} />;
}

function platformStyle(platform: SocialPlatformId): CSSProperties {
  const definition = getSocialPlatform(platform);
  const color = definition?.color ?? '#8B5CF6';
  return {
    background: `linear-gradient(145deg, ${color}2e, ${color}12)`,
    borderColor: `${color}55`,
    color,
  };
}

function delayLabel(seconds: number, t: (key: any, vars?: any) => string): string {
  if (seconds >= 3600) {
    const hours = seconds / 3600;
    return `${Number.isInteger(hours) ? hours : hours.toFixed(1)} ${t('social.hours')}`;
  }
  if (seconds >= 60) {
    const minutes = seconds / 60;
    return `${Number.isInteger(minutes) ? minutes : minutes.toFixed(1)} ${t('social.minutes')}`;
  }
  return `${seconds} ${t('social.seconds')}`;
}

function dateTimeLabel(timestamp: number | null, language: 'fr' | 'en'): string {
  if (!timestamp) return '—';
  try {
    return new Date(timestamp).toLocaleString(language === 'en' ? 'en-US' : 'fr-FR', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(timestamp).toISOString().slice(0, 16).replace('T', ' ');
  }
}

function jobTone(status: SocialJobStatus): 'green' | 'violet' | 'amber' | 'red' | 'neutral' {
  switch (status) {
    case 'published':
      return 'green';
    case 'publishing':
      return 'violet';
    case 'scheduled':
      return 'amber';
    case 'failed':
      return 'red';
    default:
      return 'neutral';
  }
}

export function SocialPage() {
  const {
    t,
    settings,
    social,
    projects,
    refreshSocial,
    refreshProjects,
    saveSettings,
    pushToast,
    navigate,
  } = useApp();
  const [tab, setTab] = useState<SocialTab>('accounts');
  const [accountModal, setAccountModal] = useState<{ open: boolean; account?: SocialAccount; platform?: SocialPlatformId }>({ open: false });
  const [folderModal, setFolderModal] = useState<{ open: boolean; folder?: SocialFolder }>({ open: false });
  const [deleteAccount, setDeleteAccount] = useState<SocialAccount | null>(null);
  const [deleteFolder, setDeleteFolder] = useState<SocialFolder | null>(null);
  const [busy, setBusy] = useState(false);
  const [jobFilter, setJobFilter] = useState<JobFilter>('all');
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{ id: string; ok: boolean; message: string } | null>(null);
  const [draftSettings, setDraftSettings] = useState<SocialSettings>(settings.socialSettings);

  useEffect(() => {
    setDraftSettings(settings.socialSettings);
  }, [settings.socialSettings]);

  const accounts = social?.accounts ?? [];
  const folders = social?.folders ?? [];
  const jobs = social?.jobs ?? [];
  const pendingJobs = jobs.filter((job) => job.status === 'scheduled' || job.status === 'publishing').length;
  const publishedJobs = jobs.filter((job) => job.status === 'published').length;
  const activeFolders = folders.filter((folder) => folder.enabled).length;

  const accountsById = useMemo(() => new Map(accounts.map((account) => [account.id, account])), [accounts]);
  const platformById = useMemo(
    () => new Map(SOCIAL_PLATFORMS.map((platform) => [platform.id, platform])),
    [],
  );

  const filteredJobs = useMemo(() => {
    const filtered = jobFilter === 'all' ? jobs : jobs.filter((job) => job.status === jobFilter);
    return [...filtered].sort((a, b) => {
      const weight = (status: SocialJobStatus) => (status === 'publishing' ? 0 : status === 'scheduled' ? 1 : 2);
      const diff = weight(a.status) - weight(b.status);
      if (diff !== 0) return diff;
      if (a.status === 'scheduled' && b.status === 'scheduled') return a.scheduledAt - b.scheduledAt;
      return b.createdAt - a.createdAt;
    });
  }, [jobs, jobFilter]);

  const nextScheduled = jobs
    .filter((job) => job.status === 'scheduled')
    .sort((a, b) => a.scheduledAt - b.scheduledAt)[0];

  const refresh = async () => {
    await Promise.all([refreshSocial(), refreshProjects()]);
  };

  const toggleAccount = async (account: SocialAccount) => {
    try {
      await window.clipforge.social.setAccountEnabled(account.id, !account.enabled);
      await refreshSocial();
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    }
  };

  const toggleFolder = async (folder: SocialFolder) => {
    try {
      await window.clipforge.social.saveFolder({ ...folder, enabled: !folder.enabled });
      await refreshSocial();
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    }
  };

  const testAccount = async (account: SocialAccount) => {
    setTestingId(account.id);
    setTestResult(null);
    try {
      const result = await window.clipforge.social.testAccount(account.id);
      setTestResult({ id: account.id, ...result });
      await refreshSocial();
    } catch (err) {
      setTestResult({ id: account.id, ok: false, message: errorText(err) });
    } finally {
      setTestingId(null);
    }
  };

  const removeAccount = async () => {
    if (!deleteAccount) return;
    setBusy(true);
    try {
      await window.clipforge.social.deleteAccount(deleteAccount.id);
      await refreshSocial();
      pushToast('success', t('social.toast.accountDeleted'));
      setDeleteAccount(null);
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const removeFolder = async () => {
    if (!deleteFolder) return;
    setBusy(true);
    try {
      await window.clipforge.social.deleteFolder(deleteFolder.id);
      await Promise.all([refreshSocial(), refreshProjects()]);
      pushToast('success', t('social.toast.folderDeleted'));
      setDeleteFolder(null);
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const saveGlobalSettings = async () => {
    const saved = await saveSettings(
      { socialSettings: draftSettings },
      { toastTitle: t('social.settingsSaved') },
    );
    if (saved) await refreshSocial();
  };

  const pageActions = (
    <>
      <button type="button" className="btn btn-ghost" onClick={() => void refresh()}>
        <RefreshCw size={15} />
        {t('common.refresh')}
      </button>
      {tab === 'accounts' && (
        <button type="button" className="btn btn-primary" onClick={() => setAccountModal({ open: true })}>
          <Plus size={16} />
          {t('social.addAccount')}
        </button>
      )}
      {tab === 'folders' && (
        <button type="button" className="btn btn-primary" onClick={() => setFolderModal({ open: true })}>
          <FolderPlus size={16} />
          {t('social.addFolder')}
        </button>
      )}
    </>
  );

  return (
    <div className="page social-page">
      <PageHeader title={t('social.title')} subtitle={t('social.subtitle')} actions={pageActions} />

      <div className="social-stats">
        <div className="social-stat">
          <span className="social-stat-icon is-violet"><Users size={18} /></span>
          <div>
            <strong>{accounts.length}</strong>
            <span>{t('social.stat.accounts')}</span>
          </div>
        </div>
        <div className="social-stat">
          <span className="social-stat-icon is-blue"><Share2 size={18} /></span>
          <div>
            <strong>{activeFolders}</strong>
            <span>{t('social.stat.folders')}</span>
          </div>
        </div>
        <div className="social-stat">
          <span className="social-stat-icon is-amber"><CalendarClock size={18} /></span>
          <div>
            <strong>{pendingJobs}</strong>
            <span>{t('social.stat.scheduled')}</span>
          </div>
        </div>
        <div className="social-stat">
          <span className="social-stat-icon is-green"><Check size={18} /></span>
          <div>
            <strong>{publishedJobs}</strong>
            <span>{t('social.stat.published')}</span>
          </div>
        </div>
      </div>

      <div className="social-toolbar">
        <Segmented<SocialTab>
          value={tab}
          onChange={setTab}
          options={[
            { value: 'accounts', label: t('social.tab.accounts'), icon: <Users size={15} /> },
            { value: 'folders', label: t('social.tab.folders'), icon: <Share2 size={15} /> },
            { value: 'jobs', label: t('social.tab.jobs'), icon: <CalendarClock size={15} /> },
            { value: 'settings', label: t('social.tab.settings'), icon: <ShieldCheck size={15} /> },
          ]}
        />
        <Chip tone="violet">{t('social.accountsUnlimited')}</Chip>
      </div>

      {tab === 'accounts' && (
        <section className="section-block">
          <div className="section-head">
            <div>
              <h2>{t('social.accountsTitle')}</h2>
              <p className="section-sub">{t('social.accountsDesc')}</p>
            </div>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setAccountModal({ open: true })}>
              <Plus size={15} />
              {t('social.addAccount')}
            </button>
          </div>
          {accounts.length === 0 ? (
            <EmptyState
              icon={<Share2 size={28} />}
              title={t('social.noAccounts')}
              description={t('social.noAccountsDesc')}
              action={
                <button type="button" className="btn btn-primary" onClick={() => setAccountModal({ open: true })}>
                  <Plus size={16} />
                  {t('social.accountsEmptyAction')}
                </button>
              }
            />
          ) : (
            <div className="social-accounts-grid">
              {accounts.map((account) => {
                const platform = platformById.get(account.platform);
                return (
                  <div key={account.id} className={`social-account-card ${account.enabled ? '' : 'is-paused'}`}>
                    <div className="social-account-head">
                      <span className="social-platform-icon" style={platformStyle(account.platform)}>
                        <PlatformIcon platform={account.platform} />
                      </span>
                      <div className="social-account-title">
                        <strong>{account.name}</strong>
                        <span>{platform?.name ?? account.platform}</span>
                      </div>
                      <Toggle
                        checked={account.enabled}
                        onChange={() => void toggleAccount(account)}
                        label={t('social.accountEnabled')}
                      />
                    </div>
                    <div className="social-account-meta">
                      <Chip tone={account.enabled ? 'green' : 'neutral'}>
                        {account.enabled ? t('social.accountActive') : t('social.accountPaused')}
                      </Chip>
                      <span>{t('social.accountConfigured', { n: account.configuredFields.length })}</span>
                    </div>
                    <div className="social-account-last">
                      {account.lastPublishedAt
                        ? t('social.accountLastPublished', { date: formatDate(account.lastPublishedAt, settings.language) })
                        : t('social.accountNever')}
                    </div>
                    {account.lastError && (
                      <div className="social-account-error" title={account.lastError}>
                        <AlertTriangle size={13} />
                        <span>{t('social.accountError', { error: account.lastError.slice(0, 80) })}</span>
                      </div>
                    )}
                    {testResult?.id === account.id && (
                      <div className={`social-test-result ${testResult.ok ? 'is-ok' : 'is-error'}`}>
                        {testResult.ok ? <Check size={13} /> : <AlertTriangle size={13} />}
                        <span>{testResult.message}</span>
                      </div>
                    )}
                    <div className="social-account-actions">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => void testAccount(account)}
                        disabled={testingId === account.id}
                      >
                        {testingId === account.id ? <Spinner size={14} /> : <TestTube2 size={14} />}
                        {testingId === account.id ? t('social.testing') : t('social.test')}
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        title={t('social.connectionGuide')}
                        aria-label={t('social.connectionGuide')}
                        onClick={() => void window.clipforge.app.openExternal(socialGuideUrl(account.platform))}
                      >
                        <BookOpen size={15} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setAccountModal({ open: true, account })}
                      >
                        <Pencil size={14} />
                        {t('common.edit')}
                      </button>
                      <button type="button" className="icon-btn is-danger" onClick={() => setDeleteAccount(account)}>
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {tab === 'folders' && (
        <section className="section-block">
          <div className="section-head">
            <div>
              <h2>{t('social.foldersTitle')}</h2>
              <p className="section-sub">{t('social.foldersDesc')}</p>
            </div>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setFolderModal({ open: true })}>
              <FolderPlus size={15} />
              {t('social.addFolder')}
            </button>
          </div>
          {folders.length === 0 ? (
            <EmptyState
              icon={<FolderPlus size={28} />}
              title={t('social.noFolders')}
              description={t('social.noFoldersDesc')}
              action={
                <button type="button" className="btn btn-primary" onClick={() => setFolderModal({ open: true })}>
                  <FolderPlus size={16} />
                  {t('social.addFolder')}
                </button>
              }
            />
          ) : (
            <div className="social-folders-grid">
              {folders.map((folder) => {
                const folderAccounts = folder.accountIds
                  .map((id) => accountsById.get(id))
                  .filter((account): account is SocialAccount => !!account);
                const linkedProjects = projects.filter((project) => project.folderId === folder.id).length;
                return (
                  <div key={folder.id} className={`social-folder-card ${folder.enabled ? '' : 'is-paused'}`}>
                    <div className="social-folder-head">
                      <span className="social-folder-icon"><Share2 size={18} /></span>
                      <div className="social-folder-title">
                        <strong>{folder.name}</strong>
                        <span>{folder.description || t('social.folderProjects', { n: linkedProjects })}</span>
                      </div>
                      <Toggle
                        checked={folder.enabled}
                        onChange={() => void toggleFolder(folder)}
                        label={t('social.folderEnabled')}
                      />
                    </div>
                    <div className="social-folder-accounts">
                      {folderAccounts.length === 0 ? (
                        <span className="social-muted">{t('social.folderNoAccount')}</span>
                      ) : (
                        folderAccounts.map((account) => (
                          <span key={account.id} className="social-account-pill" style={platformStyle(account.platform)}>
                            <PlatformIcon platform={account.platform} size={13} />
                            {account.name}
                          </span>
                        ))
                      )}
                    </div>
                    <div className="social-folder-meta">
                      <Chip tone={folder.autoPublish ? 'green' : 'neutral'}>
                        {folder.autoPublish ? t('project.publishAuto') : t('social.accountPaused')}
                      </Chip>
                      <span>
                        {folder.maxPerDay > 0
                          ? t('social.folderSchedule', { delay: delayLabel(folder.delaySeconds, t), max: folder.maxPerDay })
                          : t('social.folderNoSchedule', { delay: delayLabel(folder.delaySeconds, t) })}
                      </span>
                    </div>
                    <div className="social-folder-projects">
                      <Users size={13} />
                      {t('social.folderProjects', { n: linkedProjects })}
                    </div>
                    <div className="social-account-actions">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFolderModal({ open: true, folder })}>
                        <Pencil size={14} />
                        {t('common.edit')}
                      </button>
                      <button type="button" className="icon-btn is-danger" onClick={() => setDeleteFolder(folder)}>
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {tab === 'jobs' && (
        <section className="section-block">
          <div className="section-head">
            <div>
              <h2>{t('social.jobsTitle')}</h2>
              <p className="section-sub">{t('social.jobsDesc')}</p>
            </div>
            {nextScheduled && (
              <Chip tone="amber">
                {t('social.nextRun', { date: dateTimeLabel(nextScheduled.scheduledAt, settings.language) })}
              </Chip>
            )}
          </div>
          <div className="social-job-filter">
            <Segmented<JobFilter>
              value={jobFilter}
              onChange={setJobFilter}
              options={[
                { value: 'all', label: t('social.jobs.filter.all') },
                { value: 'scheduled', label: t('social.jobs.filter.scheduled') },
                { value: 'publishing', label: t('social.jobs.filter.publishing') },
                { value: 'published', label: t('social.jobs.filter.published') },
                { value: 'failed', label: t('social.jobs.filter.failed') },
                { value: 'cancelled', label: t('social.jobs.filter.cancelled') },
              ]}
            />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void refresh()}>
              <RefreshCw size={14} />
              {t('social.jobsRefresh')}
            </button>
          </div>
          {jobs.length === 0 ? (
            <EmptyState
              icon={<CalendarClock size={28} />}
              title={t('social.noJobs')}
              description={t('social.noJobsDesc')}
            />
          ) : filteredJobs.length === 0 ? (
            <EmptyState icon={<CalendarClock size={26} />} title={t('social.noJobsFilter')} />
          ) : (
            <div className="social-jobs-list">
              {filteredJobs.map((job) => (
                <JobRow
                  key={job.id}
                  job={job}
                  language={settings.language}
                  onRetry={async () => {
                    try {
                      await window.clipforge.social.retryJob(job.id);
                      await refreshSocial();
                    } catch (err) {
                      pushToast('error', t('common.error'), errorText(err));
                    }
                  }}
                  onCancel={async () => {
                    try {
                      await window.clipforge.social.cancelJob(job.id);
                      await refreshSocial();
                    } catch (err) {
                      pushToast('error', t('common.error'), errorText(err));
                    }
                  }}
                  onOpenClip={() => navigate('clips')}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'settings' && (
        <section className="section-block social-settings-section">
          <div className="settings-card">
            <div className="settings-card-head">
              <div>
                <h2>{t('social.settingsTitle')}</h2>
                <p className="section-sub">{t('social.settingsDesc')}</p>
              </div>
              <button type="button" className="btn btn-primary" onClick={() => void saveGlobalSettings()}>
                <Check size={16} />
                {t('social.settingsSave')}
              </button>
            </div>
            <div className="settings-row">
              <div>
                <strong>{t('social.settingsEnabled')}</strong>
                <span>{t('social.settingsEnabledDesc')}</span>
              </div>
              <Toggle
                checked={draftSettings.enabled}
                onChange={(enabled) => setDraftSettings({ ...draftSettings, enabled })}
                label={t('social.settingsEnabled')}
              />
            </div>
            <div className="social-settings-grid">
              <label className="field">
                <span className="field-label">{t('social.settingsDelay')}</span>
                <div className="input-with-unit">
                  <input
                    className="input"
                    type="number"
                    min={0}
                    max={604800}
                    value={draftSettings.defaultDelaySeconds}
                    onChange={(e) => setDraftSettings({ ...draftSettings, defaultDelaySeconds: Number(e.target.value) })}
                  />
                  <span>{t('common.seconds')}</span>
                </div>
              </label>
              <label className="field">
                <span className="field-label">{t('social.settingsJitter')}</span>
                <div className="input-with-unit">
                  <input
                    className="input"
                    type="number"
                    min={0}
                    max={3600}
                    value={draftSettings.defaultJitterSeconds}
                    onChange={(e) => setDraftSettings({ ...draftSettings, defaultJitterSeconds: Number(e.target.value) })}
                  />
                  <span>{t('common.seconds')}</span>
                </div>
              </label>
              <label className="field">
                <span className="field-label">{t('social.settingsStartDelay')}</span>
                <div className="input-with-unit">
                  <input
                    className="input"
                    type="number"
                    min={0}
                    max={86400}
                    value={draftSettings.defaultStartDelaySeconds}
                    onChange={(e) => setDraftSettings({ ...draftSettings, defaultStartDelaySeconds: Number(e.target.value) })}
                  />
                  <span>{t('common.seconds')}</span>
                </div>
              </label>
              <label className="field">
                <span className="field-label">{t('social.settingsMaxPerDay')}</span>
                <div className="input-with-unit">
                  <input
                    className="input"
                    type="number"
                    min={0}
                    max={1000}
                    value={draftSettings.defaultMaxPerDay}
                    onChange={(e) => setDraftSettings({ ...draftSettings, defaultMaxPerDay: Number(e.target.value) })}
                  />
                  <span>/ {settings.language === 'en' ? 'day' : 'jour'}</span>
                </div>
              </label>
              <label className="field">
                <span className="field-label">{t('social.settingsRetryLimit')}</span>
                <input
                  className="input"
                  type="number"
                  min={0}
                  max={20}
                  value={draftSettings.retryLimit}
                  onChange={(e) => setDraftSettings({ ...draftSettings, retryLimit: Number(e.target.value) })}
                />
              </label>
              <label className="field">
                <span className="field-label">{t('social.settingsRetryDelay')}</span>
                <div className="input-with-unit">
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={1440}
                    value={draftSettings.retryDelayMinutes}
                    onChange={(e) => setDraftSettings({ ...draftSettings, retryDelayMinutes: Number(e.target.value) })}
                  />
                  <span>{t('social.minutes')}</span>
                </div>
              </label>
            </div>
            <div className="settings-row">
              <div>
                <strong>{t('social.settingsNotify')}</strong>
                <span>{t('social.settingsNotifyDesc')}</span>
              </div>
              <Toggle
                checked={draftSettings.notifyOnPublish}
                onChange={(notifyOnPublish) => setDraftSettings({ ...draftSettings, notifyOnPublish })}
                label={t('social.settingsNotify')}
              />
            </div>
            <div className="social-info-note">
              <ShieldCheck size={16} />
              <span>{t('social.settingsInfo')}</span>
            </div>
          </div>
        </section>
      )}

      <AccountModal
        open={accountModal.open}
        account={accountModal.account}
        initialPlatform={accountModal.platform}
        language={settings.language}
        onClose={() => setAccountModal({ open: false })}
        onSaved={async () => {
          setAccountModal({ open: false });
          await refreshSocial();
        }}
        onError={(message) => pushToast('error', t('common.error'), message)}
      />

      <FolderModal
        open={folderModal.open}
        folder={folderModal.folder}
        accounts={accounts}
        language={settings.language}
        defaults={settings.socialSettings}
        onClose={() => setFolderModal({ open: false })}
        onSaved={async () => {
          setFolderModal({ open: false });
          await refreshSocial();
        }}
        onError={(message) => pushToast('error', t('common.error'), message)}
        onRequestAccount={() => {
          setFolderModal({ open: false });
          setAccountModal({ open: true });
        }}
      />

      <ConfirmDialog
        open={!!deleteAccount}
        title={t('social.deleteAccountConfirm')}
        message={t('social.deleteAccountDesc')}
        danger
        busy={busy}
        confirmLabel={t('common.delete')}
        onCancel={() => setDeleteAccount(null)}
        onConfirm={() => void removeAccount()}
      />
      <ConfirmDialog
        open={!!deleteFolder}
        title={t('social.folderDeleteConfirm')}
        message={t('social.folderDeleteDesc')}
        danger
        busy={busy}
        confirmLabel={t('common.delete')}
        onCancel={() => setDeleteFolder(null)}
        onConfirm={() => void removeFolder()}
      />
    </div>
  );
}

function JobRow({
  job,
  language,
  onRetry,
  onCancel,
  onOpenClip,
}: {
  job: SocialJobView;
  language: 'fr' | 'en';
  onRetry: () => Promise<void>;
  onCancel: () => Promise<void>;
  onOpenClip: () => void;
}) {
  const { t } = useApp();
  const [retrying, setRetrying] = useState(false);
  const scheduled = job.status === 'scheduled';
  return (
    <div className={`social-job status-${job.status}`}>
      <div className="social-job-thumb">
        {job.thumbnailPath ? <img src={mediaUrl(job.thumbnailPath)} alt="" /> : <Share2 size={18} />}
      </div>
      <div className="social-job-main">
        <div className="social-job-title">
          <strong>{job.clipTitle || job.clipName}</strong>
          <Chip tone={jobTone(job.status)}>{t(`social.job.status.${job.status}` as any)}</Chip>
        </div>
        <div className="social-job-sub">
          <span className="social-job-account">
            <PlatformIcon platform={job.platform} size={13} />
            {job.accountName}
          </span>
          <span className="social-job-dot" />
          <span>{job.projectTitle}</span>
        </div>
        <div className="social-job-when">
          <Clock3 size={13} />
          {scheduled
            ? t('social.job.scheduledAt', { date: dateTimeLabel(job.scheduledAt, language) })
            : job.status === 'published'
              ? t('social.job.publishedAt', { date: dateTimeLabel(job.finishedAt ?? job.scheduledAt, language) })
              : t('social.job.scheduledAt', { date: dateTimeLabel(job.scheduledAt, language) })}
          {job.attempts > 0 && <span className="social-job-attempts">{t('social.job.attempts', { n: job.attempts })}</span>}
        </div>
        {job.error && (
          <div className="social-job-error" title={job.error}>
            <AlertTriangle size={13} />
            <span>{job.error}</span>
            <button
              type="button"
              className="icon-btn"
              title={t('social.job.copyError')}
              onClick={() => void navigator.clipboard?.writeText(job.error ?? '')}
            >
              <Copy size={13} />
            </button>
          </div>
        )}
      </div>
      <div className="social-job-actions">
        {job.remoteUrl && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void window.clipforge.app.openExternal(job.remoteUrl!)}>
            <ExternalLink size={14} />
            {t('social.job.open')}
          </button>
        )}
        <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenClip}>
          <Share2 size={14} />
          {t('nav.clips')}
        </button>
        {scheduled && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void onCancel()}>
            {t('social.job.cancel')}
          </button>
        )}
        {(job.status === 'failed' || job.status === 'cancelled') && (
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={retrying}
            onClick={async () => {
              setRetrying(true);
              try {
                await onRetry();
              } finally {
                setRetrying(false);
              }
            }}
          >
            {retrying ? <Spinner size={14} /> : <RefreshCw size={14} />}
            {t('social.job.retry')}
          </button>
        )}
      </div>
    </div>
  );
}

function AccountModal({
  open,
  account,
  initialPlatform,
  language,
  onClose,
  onSaved,
  onError,
}: {
  open: boolean;
  account?: SocialAccount;
  initialPlatform?: SocialPlatformId;
  language: 'fr' | 'en';
  onClose: () => void;
  onSaved: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const { t } = useApp();
  const [platform, setPlatform] = useState<SocialPlatformId | null>(account?.platform ?? initialPlatform ?? null);
  const [name, setName] = useState(account?.name ?? '');
  const [fields, setFields] = useState<Record<string, string>>(account?.fields ?? {});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (account) {
      setPlatform(account.platform);
      setName(account.name);
      setFields(account.fields);
    } else {
      setPlatform(initialPlatform ?? null);
      setName('');
      setFields(initialPlatform ? defaultSocialFields(initialPlatform) : {});
    }
    setError(null);
  }, [open, account, initialPlatform]);

  const definition = platform ? getSocialPlatform(platform) : null;

  const choosePlatform = (id: SocialPlatformId) => {
    setPlatform(id);
    setFields(defaultSocialFields(id));
    if (!name.trim()) setName(getSocialPlatform(id)?.name ?? '');
  };

  const save = async () => {
    if (!platform) return;
    setSaving(true);
    setError(null);
    try {
      const input: SocialAccountInput = {
        id: account?.id,
        platform,
        name: name.trim() || getSocialPlatform(platform)?.name || platform,
        fields,
        enabled: account?.enabled ?? true,
      };
      await window.clipforge.social.saveAccount(input);
      await onSaved();
    } catch (err) {
      const message = errorText(err);
      setError(message);
      onError(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={account ? t('social.editAccount') : t('social.choosePlatform')}
      subtitle={!account && !platform ? t('social.choosePlatformDesc') : definition ? socialText(definition.description, language) : undefined}
      icon={<Share2 size={20} />}
      size="lg"
      onClose={onClose}
      footer={
        platform ? (
          <>
            {!account && (
              <button type="button" className="btn btn-ghost" onClick={() => setPlatform(null)}>
                <ChevronLeft size={15} />
                {t('common.back')}
              </button>
            )}
            <div className="modal-foot-spacer" />
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
              {t('common.cancel')}
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={saving}>
              {saving ? <Spinner size={16} /> : <Check size={16} />}
              {account ? t('social.saveAccount') : t('social.createAccount')}
            </button>
          </>
        ) : undefined
      }
    >
      {!platform ? (
        <div className="social-platform-grid">
          {SOCIAL_PLATFORMS.map((item) => {
            const Icon = PLATFORM_ICONS[item.id] ?? Share2;
            return (
              <div key={item.id} className="social-platform-choice-wrap" style={platformStyle(item.id)}>
                <button
                  type="button"
                  className="social-platform-choice"
                  onClick={() => choosePlatform(item.id)}
                >
                  <span className="social-platform-choice-icon"><Icon size={22} /></span>
                  <strong>{item.name}</strong>
                  <span>{socialText(item.tagline, language)}</span>
                </button>
                <button
                  type="button"
                  className="social-platform-guide"
                  title={t('social.connectionGuide')}
                  aria-label={`${item.name} — ${t('social.connectionGuide')}`}
                  onClick={() => void window.clipforge.app.openExternal(socialGuideUrl(item.id))}
                >
                  <BookOpen size={13} />
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="social-account-form">
          <div className="social-account-form-head">
            <span className="social-platform-icon" style={platformStyle(platform)}>
              <PlatformIcon platform={platform} size={24} />
            </span>
            <div>
              <strong>{definition?.name}</strong>
              <span>{socialText(definition?.tagline, language)}</span>
            </div>
            <button
              type="button"
              className="btn btn-outline btn-sm social-guide-btn"
              onClick={() => void window.clipforge.app.openExternal(socialGuideUrl(platform))}
            >
              <BookOpen size={14} />
              {t('social.connectionGuide')}
            </button>
            {definition?.helpUrl && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => void window.clipforge.app.openExternal(definition.helpUrl!)}
              >
                <ExternalLink size={14} />
                {t('social.openHelp')}
              </button>
            )}
          </div>

          <label className="field">
            <span className="field-label">{t('social.accountName')}</span>
            <input
              className="input"
              value={name}
              placeholder={t('social.accountNamePlaceholder')}
              onChange={(event) => setName(event.target.value)}
            />
          </label>

          <div className="social-fields-grid">
            {(definition?.fields ?? []).map((field) => {
              const configured = account?.configuredFields.includes(field.key);
              const value = fields[field.key] ?? '';
              const placeholder =
                field.secret && configured
                  ? t('social.keepSecret')
                  : field.placeholder ?? '';
              return (
                <label key={field.key} className={`field ${field.type === 'textarea' ? 'field-full' : ''}`}>
                  <span className="field-label">
                    {socialFieldLabel(field, language)}
                    {field.required && <span className="social-required">{t('social.fieldRequired')}</span>}
                  </span>
                  {field.type === 'select' ? (
                    <Select
                      value={value || field.options?.[0]?.value || ''}
                      options={(field.options ?? []).map((option) => ({
                        value: option.value,
                        label: socialText(option.label, language),
                      }))}
                      onChange={(next) => setFields({ ...fields, [field.key]: next })}
                      ariaLabel={socialFieldLabel(field, language)}
                    />
                  ) : field.type === 'textarea' ? (
                    <textarea
                      className="input textarea"
                      rows={3}
                      value={value}
                      placeholder={placeholder}
                      onChange={(event) => setFields({ ...fields, [field.key]: event.target.value })}
                    />
                  ) : (
                    <input
                      className="input"
                      type={field.type === 'password' ? 'password' : field.type === 'url' ? 'url' : 'text'}
                      value={value}
                      placeholder={placeholder}
                      onChange={(event) => setFields({ ...fields, [field.key]: event.target.value })}
                    />
                  )}
                  {field.help && <span className="field-hint">{socialText(field.help, language)}</span>}
                </label>
              );
            })}
          </div>

          <div className="social-credentials-note">
            <ShieldCheck size={15} />
            <span>{t('social.credentialsNote')}</span>
          </div>
          {error && (
            <div className="social-form-error">
              <AlertTriangle size={15} />
              <span>{error}</span>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

function FolderModal({
  open,
  folder,
  accounts,
  language,
  defaults,
  onClose,
  onSaved,
  onError,
  onRequestAccount,
}: {
  open: boolean;
  folder?: SocialFolder;
  accounts: SocialAccount[];
  language: 'fr' | 'en';
  defaults: SocialSettings;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onError: (message: string) => void;
  onRequestAccount: () => void;
}) {
  const { t } = useApp();
  const [draft, setDraft] = useState<SocialFolderInput>(() => folderFrom(folder, defaults));
  const [hashtagsText, setHashtagsText] = useState((folder?.extraHashtags ?? []).join(' '));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDraft(folderFrom(folder, defaults));
    setHashtagsText((folder?.extraHashtags ?? []).join(' '));
    setError(null);
  }, [open, folder, defaults]);

  const toggleAccount = (id: string) => {
    const set = new Set(draft.accountIds);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    setDraft({ ...draft, accountIds: Array.from(set) });
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      if (!draft.name.trim()) throw new Error(t('social.folderName'));
      const input: SocialFolderInput = {
        ...draft,
        id: folder?.id,
        extraHashtags: hashtagsText.split(/[\s,]+/).map((value) => value.trim()).filter(Boolean),
      };
      await window.clipforge.social.saveFolder(input);
      await onSaved();
    } catch (err) {
      const message = errorText(err);
      setError(message);
      onError(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={folder ? t('social.folderEdit') : t('social.folderNew')}
      subtitle={t('social.foldersDesc')}
      icon={<FolderPlus size={20} />}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            {t('common.cancel')}
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={saving}>
            {saving ? <Spinner size={16} /> : <Check size={16} />}
            {t('social.folderSave')}
          </button>
        </>
      }
    >
      <div className="social-folder-form">
        <div className="social-fields-grid">
          <label className="field">
            <span className="field-label">{t('social.folderName')}</span>
            <input
              className="input"
              value={draft.name}
              placeholder={t('social.folderNamePlaceholder')}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            />
          </label>
          <label className="field">
            <span className="field-label">{t('social.folderDescription')}</span>
            <input
              className="input"
              value={draft.description}
              placeholder={t('social.folderDescriptionPlaceholder')}
              onChange={(event) => setDraft({ ...draft, description: event.target.value })}
            />
          </label>
        </div>

        <div className="social-form-section">
          <div className="social-form-section-head">
            <div>
              <strong>{t('social.folderAccounts')}</strong>
              <span>{t('social.folderAccountsHint')}</span>
            </div>
            {accounts.length > 0 && (
              <div className="social-select-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setDraft({ ...draft, accountIds: accounts.map((account) => account.id) })}
                >
                  {t('social.folderSelectAll')}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setDraft({ ...draft, accountIds: [] })}
                >
                  {t('social.folderClear')}
                </button>
              </div>
            )}
          </div>
          {accounts.length === 0 ? (
            <div className="social-empty-inline">
              <span>{t('social.folderNoAccount')}</span>
              <button type="button" className="btn btn-outline btn-sm" onClick={onRequestAccount}>
                <Plus size={14} />
                {t('social.addAccount')}
              </button>
            </div>
          ) : (
            <div className="social-account-picks">
              {accounts.map((account) => (
                <label
                  key={account.id}
                  className={`social-account-pick ${draft.accountIds.includes(account.id) ? 'is-selected' : ''}`}
                >
                  <input
                    type="checkbox"
                    checked={draft.accountIds.includes(account.id)}
                    onChange={() => toggleAccount(account.id)}
                  />
                  <span className="social-account-pick-icon" style={platformStyle(account.platform)}>
                    <PlatformIcon platform={account.platform} size={15} />
                  </span>
                  <span>
                    <strong>{account.name}</strong>
                    <small>{getSocialPlatform(account.platform)?.name}</small>
                  </span>
                  <span className="social-check">
                    {draft.accountIds.includes(account.id) && <Check size={13} strokeWidth={3} />}
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="social-toggle-grid">
          <div className="social-toggle-row">
            <div>
              <strong>{t('social.folderEnabled')}</strong>
            </div>
            <Toggle checked={draft.enabled} onChange={(enabled) => setDraft({ ...draft, enabled })} />
          </div>
          <div className="social-toggle-row">
            <div>
              <strong>{t('social.folderAutoPublish')}</strong>
              <span>{t('social.folderAutoPublishDesc')}</span>
            </div>
            <Toggle checked={draft.autoPublish} onChange={(autoPublish) => setDraft({ ...draft, autoPublish })} />
          </div>
        </div>

        <div className="social-form-section">
          <div className="social-form-section-head">
            <div>
              <strong>{t('social.folderDelay')}</strong>
              <span>{t('social.folderDelayDesc')}</span>
            </div>
            <div className="social-quick-values">
              {[60, 300, 900, 3600, 21600].map((seconds) => (
                <button
                  key={seconds}
                  type="button"
                  className={`chip chip-click ${draft.delaySeconds === seconds ? 'chip-violet' : 'chip-neutral'}`}
                  onClick={() => setDraft({ ...draft, delaySeconds: seconds })}
                >
                  {delayLabel(seconds, t)}
                </button>
              ))}
            </div>
          </div>
          <div className="social-fields-grid social-fields-3">
            <label className="field">
              <span className="field-label">{t('social.folderDelay')}</span>
              <div className="input-with-unit">
                <input
                  className="input"
                  type="number"
                  min={0}
                  value={draft.delaySeconds}
                  onChange={(event) => setDraft({ ...draft, delaySeconds: Number(event.target.value) })}
                />
                <span>{t('common.seconds')}</span>
              </div>
            </label>
            <label className="field">
              <span className="field-label">{t('social.folderStartDelay')}</span>
              <div className="input-with-unit">
                <input
                  className="input"
                  type="number"
                  min={0}
                  value={draft.startDelaySeconds}
                  onChange={(event) => setDraft({ ...draft, startDelaySeconds: Number(event.target.value) })}
                />
                <span>{t('common.seconds')}</span>
              </div>
            </label>
            <label className="field">
              <span className="field-label">{t('social.folderJitter')}</span>
              <div className="input-with-unit">
                <input
                  className="input"
                  type="number"
                  min={0}
                  value={draft.jitterSeconds}
                  onChange={(event) => setDraft({ ...draft, jitterSeconds: Number(event.target.value) })}
                />
                <span>{t('common.seconds')}</span>
              </div>
            </label>
          </div>
          <label className="field">
            <span className="field-label">{t('social.folderMaxPerDay')}</span>
            <div className="input-with-unit">
              <input
                className="input"
                type="number"
                min={0}
                value={draft.maxPerDay}
                onChange={(event) => setDraft({ ...draft, maxPerDay: Number(event.target.value) })}
              />
              <span>{draft.maxPerDay === 0 ? t('social.folderUnlimited') : `/ ${language === 'en' ? 'day' : 'jour'}`}</span>
            </div>
            <span className="field-hint">{t('social.folderMaxPerDayDesc')}</span>
          </label>
        </div>

        <div className="social-form-section">
          <div className="social-form-section-head">
            <div>
              <strong>{t('social.folderTemplates')}</strong>
              <span>{t('social.folderTemplateHelp')}</span>
            </div>
          </div>
          <div className="social-fields-grid">
            <label className="field field-full">
              <span className="field-label">{t('social.folderTitleTemplate')}</span>
              <input
                className="input"
                value={draft.titleTemplate}
                onChange={(event) => setDraft({ ...draft, titleTemplate: event.target.value })}
              />
            </label>
            <label className="field field-full">
              <span className="field-label">{t('social.folderCaptionTemplate')}</span>
              <textarea
                className="input textarea"
                rows={4}
                value={draft.captionTemplate}
                onChange={(event) => setDraft({ ...draft, captionTemplate: event.target.value })}
              />
            </label>
            <label className="field field-full">
              <span className="field-label">{t('social.folderExtraHashtags')}</span>
              <input
                className="input"
                value={hashtagsText}
                placeholder={t('social.folderExtraHashtagsPlaceholder')}
                onChange={(event) => setHashtagsText(event.target.value)}
              />
            </label>
          </div>
        </div>

        {error && (
          <div className="social-form-error">
            <AlertTriangle size={15} />
            <span>{error}</span>
          </div>
        )}
      </div>
    </Modal>
  );
}

function folderFrom(folder: SocialFolder | undefined, defaults: SocialSettings): SocialFolderInput {
  if (folder) {
    return {
      id: folder.id,
      name: folder.name,
      description: folder.description,
      accountIds: [...folder.accountIds],
      enabled: folder.enabled,
      autoPublish: folder.autoPublish,
      delaySeconds: folder.delaySeconds,
      jitterSeconds: folder.jitterSeconds,
      startDelaySeconds: folder.startDelaySeconds,
      maxPerDay: folder.maxPerDay,
      titleTemplate: folder.titleTemplate,
      captionTemplate: folder.captionTemplate,
      extraHashtags: [...folder.extraHashtags],
    };
  }
  return {
    name: '',
    description: '',
    accountIds: [],
    enabled: true,
    autoPublish: true,
    delaySeconds: defaults.defaultDelaySeconds,
    jitterSeconds: defaults.defaultJitterSeconds,
    startDelaySeconds: defaults.defaultStartDelaySeconds,
    maxPerDay: defaults.defaultMaxPerDay,
    titleTemplate: '{title}',
    captionTemplate: '{hook}\n\n{hashtags}',
    extraHashtags: [],
  };
}
