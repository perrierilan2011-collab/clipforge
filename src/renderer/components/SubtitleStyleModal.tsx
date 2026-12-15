import { useEffect, useRef, useState } from 'react';
import { Captions, Check, Eye, Save, Sparkles, X } from 'lucide-react';
import {
  allSubtitlePresets,
  DEFAULT_SUBTITLE_STYLE,
  newCustomPresetId,
  type SubtitlePresetView,
} from '../../shared/catalog';
import type { AspectRatio, CustomSubtitlePreset, SubtitleStyle } from '../../shared/types';
import { useApp } from '../state/AppContext';
import { errorText } from '../lib/helpers';
import { ConfirmDialog, Modal, Segmented, Spinner } from './ui';
import { PresetGrid, SubtitleEditor, SubtitlePreview } from './SubtitlePreview';

export interface SubtitleStyleModalProps {
  open: boolean;
  initialStyle: SubtitleStyle;
  aspect?: AspectRatio;
  backgroundImage?: string | null;
  onClose: () => void;
  /** Called when the user applies the draft. May throw to keep the modal open. */
  onApply: (style: SubtitleStyle) => Promise<void> | void;
}

export function SubtitleStyleModal({
  open,
  initialStyle,
  aspect = '9:16',
  backgroundImage = null,
  onClose,
  onApply,
}: SubtitleStyleModalProps) {
  const { t, settings, saveSettings, pushToast } = useApp();
  const [draft, setDraft] = useState<SubtitleStyle>({ ...initialStyle });
  const [previewAspect, setPreviewAspect] = useState<AspectRatio>(aspect);
  const [busy, setBusy] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [showPresetForm, setShowPresetForm] = useState(false);
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetToDelete, setPresetToDelete] = useState<SubtitlePresetView | null>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open && !wasOpen.current) {
      setDraft({ ...initialStyle });
      setPreviewAspect(aspect);
      setPresetName('');
      setShowPresetForm(false);
      setPresetToDelete(null);
    }
    wasOpen.current = open;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const presets = allSubtitlePresets(settings);

  const choosePreset = (preset: SubtitlePresetView) => {
    setDraft({ ...preset.style, preset: preset.id });
  };

  const createPreset = async () => {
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
      pushToast('success', t('subs.presetSaved'), name);
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    } finally {
      setSavingPreset(false);
    }
  };

  const deletePreset = async (preset: SubtitlePresetView) => {
    setPresetToDelete(null);
    const remaining = (settings.customPresets ?? []).filter((item) => item.id !== preset.id);
    const next = await saveSettings({ customPresets: remaining }, { silent: true });
    if (!next) return;
    if (draft.preset === preset.id) setDraft({ ...DEFAULT_SUBTITLE_STYLE });
    pushToast('success', t('subs.presetDeleted'));
  };

  const apply = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onApply({ ...draft });
      pushToast('success', t('subs.applied'));
      onClose();
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Modal
        open={open}
        title={t('subs.customizeTitle')}
        subtitle={t('subs.customizeDesc')}
        icon={<Captions size={20} />}
        size="xl"
        bodyClassName="subs-modal-body"
        onClose={busy ? () => undefined : onClose}
        footer={
          <>
            <span className="subs-modal-hint">{t('subs.projectHint')}</span>
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
              <X size={15} />
              {t('common.cancel')}
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void apply()} disabled={busy}>
              {busy ? <Spinner size={16} /> : <Check size={16} />}
              {t('common.apply')}
            </button>
          </>
        }
      >
        <div className="subs-modal-layout">
          <div className="subs-modal-main">
            <section className="subs-modal-section">
              <div className="subs-modal-section-head">
                <h4>
                  <Sparkles size={15} />
                  {t('subs.presets')}
                </h4>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setShowPresetForm((value) => !value)}
                >
                  <Save size={14} />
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
                      if (e.key === 'Enter') void createPreset();
                      if (e.key === 'Escape') setShowPresetForm(false);
                    }}
                  />
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => void createPreset()} disabled={!presetName.trim() || savingPreset}>
                    {savingPreset ? <Spinner size={14} /> : <Save size={14} />}
                    {t('common.save')}
                  </button>
                </div>
              )}
              <PresetGrid
                presets={presets}
                activePreset={draft.preset}
                onSelect={choosePreset}
                onDelete={(preset) => setPresetToDelete(preset)}
              />
            </section>

            <section className="subs-modal-section">
              <div className="subs-modal-section-head">
                <h4>
                  <Captions size={15} />
                  {t('subs.editor')}
                </h4>
              </div>
              <SubtitleEditor style={draft} onChange={setDraft} />
            </section>
          </div>

          <aside className="subs-modal-side">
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
                  value={previewAspect}
                  onChange={setPreviewAspect}
                />
              </div>
              <div className={`subs-preview-stage aspect-${previewAspect.replace(':', '-')}`}>
                <SubtitlePreview
                  style={draft}
                  aspect={previewAspect}
                  height={previewAspect === '9:16' ? 430 : previewAspect === '1:1' ? 300 : 330}
                  backgroundImage={backgroundImage}
                />
              </div>
              <p className="subs-apply-note">{t('subs.projectHint')}</p>
            </div>
          </aside>
        </div>
      </Modal>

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
    </>
  );
}
