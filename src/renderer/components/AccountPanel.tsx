import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Globe,
  KeyRound,
  LoaderCircle,
  LogIn,
  LogOut,
  Mail,
  Puzzle,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
  UserRound,
} from 'lucide-react';
import type { AccountState, AccountSyncResult } from '../../shared/types';
import { useApp } from '../state/AppContext';
import { errorText } from '../lib/helpers';
import { Chip } from './ui';

type FormMode = 'signin' | 'signup';

export function AccountPanel() {
  const { t, pushToast, refreshSocial } = useApp();
  const [state, setState] = useState<AccountState | null>(null);
  const [mode, setMode] = useState<FormMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error' | 'info'; text: string } | null>(null);
  const [syncResult, setSyncResult] = useState<AccountSyncResult | null>(null);

  useEffect(() => {
    let alive = true;
    void window.clipforge.account
      .state()
      .then((next) => {
        if (alive) setState(next);
      })
      .catch(() => undefined);
    const off = window.clipforge.on('account:update', (next) => {
      setState(next);
      if (!next.browserPending) setBusy(false);
    });
    return () => {
      alive = false;
      off();
    };
  }, []);

  const syncNow = async (silent = false) => {
    setSyncing(true);
    try {
      const result = await window.clipforge.account.syncExtension();
      setSyncResult(result);
      if (!result.ok) {
        if (!silent) setNotice({ kind: 'error', text: t('account.syncFailed', { message: result.message ?? '' }) });
        return;
      }
      if (result.imported.length > 0 || result.updated.length > 0) {
        await refreshSocial();
        if (!silent) {
          setNotice({ kind: 'ok', text: t('account.syncDone', { n: result.imported.length + result.updated.length }) });
        }
      } else if (result.pending.length > 0) {
        if (!silent) setNotice({ kind: 'info', text: t('account.syncPending', { n: result.pending.length }) });
      } else if (!silent) {
        setNotice({ kind: 'info', text: t('account.syncNothing') });
      }
    } catch (err) {
      if (!silent) setNotice({ kind: 'error', text: t('account.syncFailed', { message: errorText(err) }) });
    } finally {
      setSyncing(false);
    }
  };

  // Pull extension connections as soon as the signed-in account is shown.
  useEffect(() => {
    if (state?.signedIn) void syncNow(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.signedIn, state?.user?.id]);

  const submit = async () => {
    if (busy) return;
    setNotice(null);
    setBusy(true);
    try {
      const action = mode === 'signin' ? window.clipforge.account.signIn : window.clipforge.account.signUp;
      const result = await action(email.trim(), password);
      if (!result.ok) {
        setNotice({ kind: 'error', text: result.message ?? t('account.errGeneric') });
        return;
      }
      if (result.needsConfirmation) {
        setNotice({ kind: 'info', text: t('account.confirmEmail') });
        setPassword('');
        return;
      }
      setPassword('');
      const next = await window.clipforge.account.state();
      setState(next);
      setNotice({ kind: 'ok', text: t('account.welcome', { email: next.user?.email ?? email.trim() }) });
      pushToast('success', t('account.title'), t('account.welcome', { email: next.user?.email ?? email.trim() }));
    } catch (err) {
      setNotice({ kind: 'error', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  };

  const browserSignIn = async () => {
    setNotice(null);
    setBusy(true);
    try {
      const result = await window.clipforge.account.startBrowserSignIn();
      if (!result.ok) {
        setBusy(false);
        setNotice({ kind: 'error', text: result.message ?? t('account.errGeneric') });
        return;
      }
      const next = await window.clipforge.account.state();
      setState(next);
    } catch (err) {
      setBusy(false);
      setNotice({ kind: 'error', text: errorText(err) });
    }
  };

  const cancelBrowser = async () => {
    await window.clipforge.account.cancelBrowserSignIn();
    setBusy(false);
    setState(await window.clipforge.account.state());
  };

  const signOut = async () => {
    setBusy(true);
    try {
      await window.clipforge.account.signOut();
      setSyncResult(null);
      setNotice({ kind: 'info', text: t('account.signedOut') });
      setState(await window.clipforge.account.state());
    } catch (err) {
      setNotice({ kind: 'error', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  };

  if (!state) {
    return (
      <section className="settings-section account-section">
        <div className="account-loading">
          <LoaderCircle size={16} className="spin" />
          {t('common.loading')}
        </div>
      </section>
    );
  }

  const initial = (state.user?.name || state.user?.email || '?').slice(0, 1).toUpperCase();

  return (
    <>
      <section className="settings-section account-hero">
        <div className="account-hero-head">
          <span className="account-hero-icon">
            <UserRound size={22} />
          </span>
          <div>
            <h3>{t('account.title')}</h3>
            <p>{t('account.subtitle')}</p>
          </div>
          {state.signedIn && <Chip tone="green">{t('account.linked')}</Chip>}
        </div>

        {!state.configured && (
          <div className="account-callout is-warning">
            <TriangleAlert size={17} />
            <div>
              <strong>{t('account.unconfiguredTitle')}</strong>
              <p>{t('account.unconfiguredDesc')}</p>
            </div>
          </div>
        )}

        {state.signedIn && state.user ? (
          <div className="account-profile">
            <div className="account-profile-main">
              {state.user.avatarUrl ? (
                <img className="account-avatar" src={state.user.avatarUrl} alt="" referrerPolicy="no-referrer" />
              ) : (
                <span className="account-avatar account-avatar-fallback">{initial}</span>
              )}
              <div className="account-profile-text">
                <span className="account-profile-label">{t('account.signedInAs')}</span>
                <strong>{state.user.email}</strong>
                {state.user.name && <small>{state.user.name}</small>}
              </div>
              <div className="account-profile-actions">
                <button type="button" className="btn btn-primary" disabled={syncing} onClick={() => void syncNow(false)}>
                  {syncing ? <LoaderCircle size={15} className="spin" /> : <RefreshCw size={15} />}
                  {syncing ? t('account.syncing') : t('account.sync')}
                </button>
                <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void signOut()}>
                  <LogOut size={15} />
                  {t('account.signOut')}
                </button>
              </div>
            </div>

            {syncResult && syncResult.ok && (syncResult.imported.length > 0 || syncResult.updated.length > 0) && (
              <div className="account-sync-lines">
                {syncResult.imported.length > 0 && (
                  <span><Check size={13} /> {t('account.syncImported', { names: syncResult.imported.join(', ') })}</span>
                )}
                {syncResult.updated.length > 0 && (
                  <span><RefreshCw size={13} /> {t('account.syncUpdated', { names: syncResult.updated.join(', ') })}</span>
                )}
              </div>
            )}

            {syncResult && syncResult.ok && syncResult.pending.length > 0 && (
              <div className="account-pending">
                <strong>{t('account.pendingTitle')}</strong>
                <ul>
                  {syncResult.pending.map((item, index) => (
                    <li key={`${item.platform}-${item.name}-${index}`}>
                      <span className="account-pending-name">{item.name}</span>
                      <span className="account-pending-missing">
                        {t('account.pendingMissing', { fields: item.missing.join(', ') })}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <div className="account-signin">
            <div className="account-form">
              <div className="account-form-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signin'}
                  className={mode === 'signin' ? 'is-active' : ''}
                  onClick={() => {
                    setMode('signin');
                    setNotice(null);
                  }}
                >
                  {t('account.signIn')}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signup'}
                  className={mode === 'signup' ? 'is-active' : ''}
                  onClick={() => {
                    setMode('signup');
                    setNotice(null);
                  }}
                >
                  {t('account.signUp')}
                </button>
              </div>
              <form
                className="account-fields"
                onSubmit={(event) => {
                  event.preventDefault();
                  void submit();
                }}
              >
                <label className="field">
                  <span className="field-label"><Mail size={13} /> {t('account.email')}</span>
                  <input
                    type="email"
                    autoComplete="email"
                    value={email}
                    placeholder="vous@exemple.fr"
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span className="field-label"><KeyRound size={13} /> {t('account.password')}</span>
                  <input
                    type="password"
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    value={password}
                    placeholder={t('account.passwordHint')}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </label>
                <button type="submit" className="btn btn-primary account-submit" disabled={busy || !state.configured}>
                  {busy && !state.browserPending ? <LoaderCircle size={15} className="spin" /> : <LogIn size={15} />}
                  {mode === 'signin' ? t('account.signIn') : t('account.signUp')}
                </button>
              </form>

              <div className="account-divider"><span>{t('account.or')}</span></div>

              {state.browserPending ? (
                <div className="account-browser-wait">
                  <LoaderCircle size={15} className="spin" />
                  <span>{t('account.browserWaiting')}</span>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void cancelBrowser()}>
                    {t('account.browserCancel')}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-outline account-browser-btn"
                  disabled={busy || !state.configured}
                  onClick={() => void browserSignIn()}
                >
                  <Globe size={15} />
                  {t('account.browserSignIn')}
                </button>
              )}

              {notice && (
                <div className={`account-notice is-${notice.kind}`} role="status">
                  {notice.kind === 'error' ? <TriangleAlert size={15} /> : notice.kind === 'ok' ? <Check size={15} /> : null}
                  <span>{notice.text}</span>
                </div>
              )}
            </div>

            <div className="account-links">
              <button type="button" className="account-link" onClick={() => void window.clipforge.account.openSite('account')}>
                <Globe size={15} />
                <span>{t('account.openSite')}</span>
                <ArrowUpRight size={14} />
              </button>
              <button type="button" className="account-link" onClick={() => void window.clipforge.account.openSite('extension')}>
                <Puzzle size={15} />
                <span>{t('account.openExtension')}</span>
                <ArrowUpRight size={14} />
              </button>
            </div>
          </div>
        )}
      </section>

      {notice && state.signedIn && (
        <div className={`account-notice is-${notice.kind} account-notice-standalone`} role="status">
          {notice.kind === 'error' ? <TriangleAlert size={15} /> : notice.kind === 'ok' ? <Check size={15} /> : null}
          <span>{notice.text}</span>
        </div>
      )}

      <section className="settings-section">
        <h3>{t('account.howTitle')}</h3>
        <div className="account-steps">
          <div className="account-step">
            <span className="account-step-num">1</span>
            <div>
              <strong>{t('account.how1Title')}</strong>
              <p>{t('account.how1Desc')}</p>
            </div>
          </div>
          <div className="account-step">
            <span className="account-step-num">2</span>
            <div>
              <strong>{t('account.how2Title')}</strong>
              <p>{t('account.how2Desc')}</p>
            </div>
          </div>
          <div className="account-step">
            <span className="account-step-num">3</span>
            <div>
              <strong>{t('account.how3Title')}</strong>
              <p>{t('account.how3Desc')}</p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
