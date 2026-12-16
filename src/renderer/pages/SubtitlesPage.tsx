import { useEffect, useMemo, useState } from 'react';
import { Captions, Eye, Plus, RotateCcw, Save, Sparkles } from 'lucide-react';
import {
  allSubtitlePresets,
  DEFAULT_SUBTITLE_STYLE,
  newCustomPresetId,
  type SubtitlePresetView,
} from '../../shared/catalog';
import type { AspectRatio, CustomSubtitlePreset, SubtitleStyle } from '../../shared/types';
import { useApp } from '../state/AppContext';
import { ConfirmDialog, PageHeader, Segmented, Spinner } from '../components/ui';
import { PresetGrid, SubtitleEditor, SubtitlePreview } from '../components/SubtitlePreview';

export function SubtitlesPage() {
  const { t, settings, saveSettings, pushToast } = useApp();
  const [draft, setDraft] = useState<SubtitleStyle>({ ...settings.subtitleStyle });
  const [aspect, setAspect] = useState<AspectRatio>('9:16');
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [showPresetForm, setShowPresetForm] = useState(false);
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetToDelete, setPresetToDelete] = useState<SubtitlePresetView | null>(null);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiResult, setAiResult] = useState<{ name: string; engine: 'ollama' | 'local'; note?: string } | null>(null);

  // Re-sync when the stored style changes (e.g. after reset from another page).
  useEffect(() => {
    setDraft({ ...settings.subtitleStyle });
  }, [settings.subtitleStyle]);

  const dirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(settings.subtitleStyle),
    [draft, settings.subtitleStyle],
  );

  const presets = allSubtitlePresets(settings);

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

  const savePreset = async () => {
    const name = presetName.trim();
    if (!name || savingPreset) return;
    setSavingPreset(true);
    try {
      const id = newCustomPresetId();
      const style: SubtitleStyle = { ...draft, preset: id };
      const preset: CustomSubtitlePreset = { id, name: name.slice(0, 40), style, createdAt: Date.now() };
      const next = await saveSettings(
        { customPresets: [...(settings.customPresets ?? []), preset] },
        { silent: true },
      );
      if (!next) return;
      setDraft(style);
      setPresetName('');
      setShowPresetForm(false);
    } finally {
      setSavingPreset(false);
    }
  };

  const generateAiStyle = async () => {
    if (aiBusy) return;
    setAiBusy(true);
    try {
      const prompt = aiPrompt.trim();
      const result = await window.clipforge.subtitles.generateStyle({
        title: prompt || 'ClipForge',
        text: prompt,
        aspect,
        locale: settings.language,
      });
      setDraft({ ...result.style });
      setAiResult({ name: result.name, engine: result.engine, note: result.note });
      if (result.engine === 'ollama') {
        pushToast('success', t('subs.aiReady'), result.name);
      } else {
        pushToast('warning', t('subs.aiFallback'), result.note || result.name);
      }
    } catch (err) {
      pushToast('error', t('subs.aiFailed'), err instanceof Error ? err.message : String(err));
    } finally {
      setAiBusy(false);
    }
  };

  const deletePreset = async (preset: SubtitlePresetView) => {
    setPresetToDelete(null);
    const remaining = (settings.customPresets ?? []).filter((item) => item.id !== preset.id);
    const resetGlobal = settings.subtitleStyle.preset === preset.id;
    const next = await saveSettings(
      {
        customPresets: remaining,
        ...(resetGlobal ? { subtitleStyle: { ...DEFAULT_SUBTITLE_STYLE } } : {}),
      },
      { silent: true },
    );
    if (!next) return;
    if (draft.preset === preset.id) setDraft({ ...DEFAULT_SUBTITLE_STYLE });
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
          <section className={`subs-ai-panel subs-ai-page ${aiBusy ? 'is-busy' : ''}`}>
            <div className="subs-ai-copy">
              <span className="subs-ai-badge">
                <Sparkles size={13} />
                {t('subs.aiBadge')}
              </span>
              <strong>{t('subs.aiTitle')}</strong>
              <p>{t('subs.aiDesc')}</p>
              {aiResult && (
                <small className={`subs-ai-result is-${aiResult.engine}`}>
                  {aiResult.engine === 'ollama' ? t('subs.aiEngineOllama') : t('subs.aiEngineLocal')} · {aiResult.name}
                  {aiResult.note ? ` — ${aiResult.note}` : ''}
                </small>
              )}
            </div>
            <div className="subs-ai-prompt-row">
              <input
                className="input"
                value={aiPrompt}
                placeholder={t('subs.aiPromptPlaceholder')}
                maxLength={400}
                onChange={(e) => setAiPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void generateAiStyle();
                }}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm subs-ai-btn"
                onClick={() => void generateAiStyle()}
                disabled={aiBusy || saving}
              >
                {aiBusy ? <Spinner size={14} /> : <Sparkles size={14} />}
                {aiBusy ? t('subs.aiGenerating') : t('subs.aiGenerate')}
              </button>
            </div>
          </section>

          <section className="section-block">
            <div className="section-head">
              <h2>
                <Sparkles size={17} /> {t('subs.presets')}
              </h2>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setShowPresetForm((value) => !value)}
              >
                <Plus size={14} />
                {t('subs.savePreset')}
              </button>
            </div>
            {showPresetForm && (
              <div className="preset-save-row">
                <input
                  className="input"
                  placeholder={t('subs.presetNamePlaceholder')}
                  value={presetName}
                  maxLength={40}
                  autoFocus
                  onChange={(e) => setPresetName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void savePreset();
                    if (e.key === 'Escape') setShowPresetForm(false);
                  }}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => void savePreset()}
                  disabled={!presetName.trim() || savingPreset}
                >
                  {savingPreset ? <Spinner size={14} /> : <Save size={14} />}
                  {t('common.save')}
                </button>
              </div>
            )}
            <PresetGrid
              presets={presets}
              activePreset={draft.preset}
              onSelect={(preset) => setDraft({ ...preset.style, preset: preset.id })}
              onDelete={(preset) => setPresetToDelete(preset)}
            />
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

      <ConfirmDialog
        open={!!presetToDelete}
        title={t('subs.deletePreset')}
        message={
          presetToDelete
            ? t('subs.deletePresetConfirm', { name: presetToDelete.name ?? '' })
            : undefined
        }
        confirmLabel={t('common.delete')}
        danger
        onCancel={() => setPresetToDelete(null)}
        onConfirm={() => {
          if (presetToDelete) void deletePreset(presetToDelete);
        }}
      />
    </div>
  );
}
