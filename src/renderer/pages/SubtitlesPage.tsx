import { useEffect, useMemo, useState } from 'react';
import { Captions, Eye, RotateCcw, Save, Sparkles } from 'lucide-react';
import { DEFAULT_SUBTITLE_STYLE } from '../../shared/catalog';
import type { AspectRatio, SubtitleStyle } from '../../shared/types';
import { useApp } from '../state/AppContext';
import { PageHeader, Segmented, Spinner } from '../components/ui';
import { PresetGrid, SubtitleEditor, SubtitlePreview } from '../components/SubtitlePreview';

export function SubtitlesPage() {
  const { t, settings, saveSettings, info } = useApp();
  const [draft, setDraft] = useState<SubtitleStyle>({ ...settings.subtitleStyle });
  const [aspect, setAspect] = useState<AspectRatio>('9:16');
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);

  // Re-sync when the stored style changes (e.g. after reset from another page).
  useEffect(() => {
    setDraft({ ...settings.subtitleStyle });
  }, [settings.subtitleStyle]);

  const dirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(settings.subtitleStyle),
    [draft, settings.subtitleStyle],
  );

  const save = async () => {
    setSaving(true);
    try {
      await saveSettings({ subtitleStyle: draft }, { toastTitle: t('subs.saved') });
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    setResetting(true);
    try {
      setDraft({ ...DEFAULT_SUBTITLE_STYLE });
      await saveSettings({ subtitleStyle: { ...DEFAULT_SUBTITLE_STYLE } }, { toastTitle: t('subs.resetDone') });
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="page subs-page">
      <PageHeader
        title={t('subs.title')}
        subtitle={t('subs.subtitle')}
        actions={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => void reset()} disabled={resetting}>
              {resetting ? <Spinner size={15} /> : <RotateCcw size={15} />}
              {t('subs.reset')}
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={saving || !dirty}>
              {saving ? <Spinner size={16} /> : <Save size={16} />}
              {t('subs.save')}
            </button>
          </>
        }
      />

      <div className="subs-layout">
        <div className="subs-main">
          <section className="section-block">
            <div className="section-head">
              <h2>
                <Sparkles size={17} /> {t('subs.presets')}
              </h2>
            </div>
            <PresetGrid activePreset={draft.preset} onSelect={(style) => setDraft({ ...style })} />
          </section>

          <section className="section-block">
            <div className="section-head">
              <h2>
                <Captions size={17} /> {t('subs.editor')}
              </h2>
              {dirty && <span className="unsaved-dot">{t('common.saving').replace('…', '')}</span>}
            </div>
            <div className="card subs-editor-card">
              <SubtitleEditor style={draft} onChange={setDraft} />
            </div>
          </section>
        </div>

        <aside className="subs-side">
          <div className="subs-preview-card">
            <div className="subs-preview-head">
              <h3>
                <Eye size={16} /> {t('subs.preview')}
              </h3>
              <Segmented
                size="sm"
                options={[
                  { value: '9:16', label: '9:16' },
                  { value: '16:9', label: '16:9' },
                  { value: '1:1', label: '1:1' },
                ]}
                value={aspect}
                onChange={setAspect}
              />
            </div>
            <div className={`subs-preview-stage aspect-${aspect.replace(':', '-')}`}>
              <SubtitlePreview style={draft} aspect={aspect} height={aspect === '9:16' ? 470 : aspect === '1:1' ? 320 : 360} />
            </div>
            <p className="subs-apply-note">{t('subs.applyNote')}</p>
            <div className="subs-save-row">
              <button type="button" className="btn btn-primary btn-block" onClick={() => void save()} disabled={saving || !dirty}>
                {saving ? <Spinner size={16} /> : <Save size={16} />}
                {t('subs.save')}
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
