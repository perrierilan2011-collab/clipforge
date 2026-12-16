import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Captions,
  Check,
  Copy,
  Crop,
  Film,
  Layers,
  Music,
  Pause,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Save,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import { buildCaptionCues, fontUsesBoldFlag, formatDuration, hexToRgba } from '../../shared/catalog';
import { mediaUrl } from '../../shared/media';
import {
  defaultStudio,
  defaultStudioOverlay,
  normalizeStudio,
  STUDIO_FILTER_PRESETS,
  STUDIO_FONTS,
  STUDIO_OVERLAY_ANIMATIONS,
  STUDIO_TRANSITIONS,
  studioOutputDuration,
  studioOutputToBaseTime,
  studioBaseToOutputTime,
  newStudioId,
} from '../../shared/studio';
import type {
  ClipDetail,
  ClipStudio,
  StudioOverlay,
  StudioSegment,
  WordTiming,
} from '../../shared/types';
import { useApp } from '../state/AppContext';
import { errorText } from '../lib/helpers';
import { ConfirmDialog, Spinner, Toggle } from './ui';

type StudioPanel = 'edit' | 'text' | 'captions' | 'audio' | 'filters';

interface CueDraft {
  id: string;
  start: string;
  end: string;
  text: string;
  originalText: string;
  original: WordTiming[];
}

function buildCueDrafts(captions: WordTiming[], maxWords: number): CueDraft[] {
  if (!captions.length) return [];
  return buildCaptionCues(captions, Math.max(1, maxWords)).map((cue, index) => {
    const original = cue.words.map((word) => ({
      word: word.text,
      start: word.start,
      end: word.end,
    }));
    return {
      id: `cue-${index}-${cue.start.toFixed(2)}`,
      start: cue.start.toFixed(2),
      end: cue.end.toFixed(2),
      text: original.map((word) => word.word).join(' '),
      originalText: original.map((word) => word.word).join(' '),
      original,
    };
  });
}

function rebuildCaptions(drafts: CueDraft[], clipDuration: number): WordTiming[] {
  const duration = Math.max(0.1, clipDuration);
  const out: WordTiming[] = [];
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  for (const cue of drafts) {
    const words = cue.text.trim().split(/\s+/).filter(Boolean);
    if (!words.length || !cue.original.length) continue;
    const origStart = cue.original[0].start;
    const origEnd = Math.max(origStart + 0.05, cue.original[cue.original.length - 1].end);
    let start = Number(cue.start);
    let end = Number(cue.end);
    if (!Number.isFinite(start)) start = origStart;
    if (!Number.isFinite(end)) end = origEnd;
    start = clamp(start, 0, Math.max(0, duration - 0.05));
    end = clamp(end, start + 0.05, duration);
    const sameText = words.join(' ') === cue.original.map((word) => word.word).join(' ');
    const sameRange = Math.abs(start - origStart) < 0.005 && Math.abs(end - origEnd) < 0.005;
    if (sameText && sameRange) {
      out.push(...cue.original.map((word) => ({ ...word })));
      continue;
    }
    const span = Math.max(0.05, end - start);
    if (words.length === cue.original.length) {
      const origSpan = Math.max(0.05, origEnd - origStart);
      words.forEach((word, index) => {
        const orig = cue.original[index];
        const relStart = (orig.start - origStart) / origSpan;
        const relEnd = (orig.end - origStart) / origSpan;
        const wordStart = clamp(start + relStart * span, start, end - 0.01);
        const wordEnd = clamp(start + relEnd * span, wordStart + 0.02, end);
        out.push({ word, start: wordStart, end: wordEnd });
      });
    } else {
      const weights = words.map((word) => Math.max(2, Array.from(word).length));
      const total = weights.reduce((sum, value) => sum + value, 0);
      let cursor = start;
      words.forEach((word, index) => {
        const slot = (weights[index] / total) * span;
        const wordStart = cursor;
        const wordEnd =
          index === words.length - 1 ? end : Math.min(end, Math.max(wordStart + 0.02, wordStart + slot));
        cursor = index === words.length - 1 ? end : wordEnd;
        out.push({ word, start: wordStart, end: Math.max(wordStart + 0.02, wordEnd) });
      });
    }
  }
  return out.sort((a, b) => a.start - b.start || a.end - b.end);
}

function cssFilter(studio: ClipStudio): string {
  const adj = studio.adjustments;
  let brightness = adj.brightness;
  let contrast = adj.contrast;
  let saturation = adj.saturation;
  let extra = '';
  switch (adj.preset) {
    case 'vivid':
      saturation *= 1.28;
      contrast *= 1.06;
      break;
    case 'cinematic':
      contrast *= 1.08;
      saturation *= 0.9;
      brightness -= 0.02;
      break;
    case 'warm':
      extra = ' sepia(0.18) hue-rotate(-6deg)';
      break;
    case 'cool':
      extra = ' hue-rotate(8deg)';
      break;
    case 'mono':
      saturation = 0;
      break;
    case 'vintage':
      extra = ' sepia(0.38) contrast(0.95)';
      saturation *= 0.85;
      break;
    case 'dreamy':
      brightness += 0.03;
      saturation *= 1.1;
      contrast *= 0.96;
      extra = ' blur(0.6px)';
      break;
    default:
      break;
  }
  const temp = adj.temperature ?? 0;
  if (Math.abs(temp) > 0.01) {
    extra += ` sepia(${(Math.max(0, temp) * 0.28).toFixed(3)}) hue-rotate(${(temp * -10).toFixed(1)}deg)`;
  }
  return `brightness(${(1 + brightness).toFixed(3)}) contrast(${contrast.toFixed(3)}) saturate(${saturation.toFixed(3)})${extra}`;
}

function timeText(value: number): string {
  const t = Math.max(0, value);
  const m = Math.floor(t / 60);
  const s = t % 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
}

function ColorRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="color-input studio-color">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} />
        <span className="color-hex">{value}</span>
      </span>
    </label>
  );
}

export function StudioEditor({
  detail,
  onUpdated,
}: {
  detail: ClipDetail;
  onUpdated: (detail: ClipDetail) => void;
}) {
  const { t, settings, pushToast, refreshClips, refreshStats, fonts } = useApp();
  const [studio, setStudio] = useState<ClipStudio>(() =>
    detail.studio
      ? normalizeStudio(detail.studio, detail.studio.sourceDuration || detail.passageEnd - detail.passageStart || detail.duration)
      : defaultStudio(detail.duration),
  );
  const [savedStudioSnapshot, setSavedStudioSnapshot] = useState<string>(() => JSON.stringify(studio));
  const [cueDrafts, setCueDrafts] = useState<CueDraft[]>(() =>
    buildCueDrafts(detail.captions, detail.renderParams?.subtitleStyle?.maxWords ?? settings.subtitleStyle.maxWords),
  );
  const [captionsDirty, setCaptionsDirty] = useState(false);
  const [savingCaptions, setSavingCaptions] = useState(false);
  const [panel, setPanel] = useState<StudioPanel>('edit');
  const [selectedSegment, setSelectedSegment] = useState<string | null>(null);
  const [selectedOverlay, setSelectedOverlay] = useState<string | null>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [applying, setApplying] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [stageSize, setStageSize] = useState({ width: 280, height: 500 });

  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const videoRef2 = useRef<HTMLVideoElement>(null);
  const musicRef = useRef<HTMLAudioElement>(null);
  const rafRef = useRef<number | null>(null);
  const outTimeRef = useRef(0);
  outTimeRef.current = time;

  const baseSrc = detail.studioBasePath ? mediaUrl(detail.studioBasePath, detail.studio?.updatedAt ?? 0) : mediaUrl(detail.filePath, detail.duration);
  const outputDuration = Math.max(0.2, studioOutputDuration(studio));

  useEffect(() => {
    const base = detail.studio
      ? normalizeStudio(detail.studio, detail.studio.sourceDuration || detail.duration)
      : defaultStudio(detail.duration);
    setStudio(base);
    setSavedStudioSnapshot(JSON.stringify(base));
    setTime(0);
    setPlaying(false);
    setSelectedSegment(base.segments[0]?.id ?? null);
    setSelectedOverlay(base.overlays[0]?.id ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail.id, detail.studio?.updatedAt, detail.studioBasePath]);

  const captionSignature = useMemo(
    () => detail.captions.map((caption) => `${caption.start.toFixed(2)}:${caption.end.toFixed(2)}:${caption.word}`).join('|'),
    [detail.captions],
  );
  const captionMaxWords = detail.renderParams?.subtitleStyle?.maxWords ?? settings.subtitleStyle.maxWords;

  useEffect(() => {
    setCueDrafts(buildCueDrafts(detail.captions, captionMaxWords));
    setCaptionsDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail.id, captionSignature, captionMaxWords]);

  const studioDirty = useMemo(() => JSON.stringify(studio) !== savedStudioSnapshot, [studio, savedStudioSnapshot]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ width: Math.round(rect.width), height: Math.round(rect.height) });
      }
    };
    measure();
    const obs = new ResizeObserver(measure);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (selectedSegment && !studio.segments.some((s) => s.id === selectedSegment)) {
      setSelectedSegment(studio.segments[0]?.id ?? null);
    }
  }, [studio.segments, selectedSegment]);

  useEffect(() => {
    if (selectedOverlay && !studio.overlays.some((o) => o.id === selectedOverlay)) {
      setSelectedOverlay(studio.overlays[0]?.id ?? null);
    }
  }, [studio.overlays, selectedOverlay]);

  const clampOut = useCallback((value: number) => Math.min(outputDuration, Math.max(0, value)), [outputDuration]);

  const segmentAtOutput = useCallback(
    (outT: number): { index: number; segment: StudioSegment; segStartOut: number; segEndOut: number } | null => {
      let elapsed = 0;
      for (let i = 0; i < studio.segments.length; i++) {
        const segment = studio.segments[i];
        const segOut = (segment.end - segment.start) / Math.max(0.25, segment.speed);
        if (outT <= elapsed + segOut + 0.0001 || i === studio.segments.length - 1) {
          return { index: i, segment, segStartOut: elapsed, segEndOut: elapsed + segOut };
        }
        elapsed += segOut;
      }
      return null;
    },
    [studio.segments],
  );

  const currentSegmentInfo = segmentAtOutput(time);
  const currentBaseTime = studioOutputToBaseTime(studio, time);

  const syncVideoToOutput = useCallback(
    (outT: number) => {
      const baseT = studioOutputToBaseTime(studio, outT);
      const info = segmentAtOutput(outT);
      const syncOne = (video: HTMLVideoElement | null) => {
        if (!video) return;
        try {
          if (Number.isFinite(video.duration) && video.duration > 0) {
            video.currentTime = Math.min(Math.max(0, baseT), Math.max(0, video.duration - 0.03));
          } else {
            video.currentTime = Math.max(0, baseT);
          }
        } catch {
          // ignore seek errors while metadata loads
        }
        video.playbackRate = Math.min(4, Math.max(0.25, info?.segment.speed ?? 1));
      };
      syncOne(videoRef.current);
      syncOne(videoRef2.current);
      const music = musicRef.current;
      if (music) {
        music.volume = Math.min(1, Math.max(0, studio.audio.musicVolume));
        try {
          music.currentTime = Math.max(0, studio.audio.musicStart + outT);
        } catch {
          // ignore
        }
      }
    },
    [studio, segmentAtOutput],
  );

  const stopPlayback = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    videoRef.current?.pause();
    videoRef2.current?.pause();
    musicRef.current?.pause();
    setPlaying(false);
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const startPlayback = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    let startOut = outTimeRef.current;
    if (startOut >= outputDuration - 0.05) startOut = 0;
    setTime(startOut);
    outTimeRef.current = startOut;
    syncVideoToOutput(startOut);
    video.muted = true;
    if (videoRef2.current) {
      videoRef2.current.muted = true;
      void videoRef2.current.play().catch(() => undefined);
    }
    void video
      .play()
      .then(() => {
        setPlaying(true);
        const music = musicRef.current;
        if (music && studio.audio.musicPath) {
          music.volume = Math.min(1, Math.max(0, studio.audio.musicVolume));
          void music.play().catch(() => undefined);
        }
        const tick = () => {
          const v = videoRef.current;
          if (!v) return;
          const info = segmentAtOutput(outTimeRef.current);
          if (!info) {
            stopPlayback();
            return;
          }
          const speed = Math.max(0.25, info.segment.speed);
          const nextOut = info.segStartOut + (v.currentTime - info.segment.start) / speed;
          if (v.currentTime >= info.segment.end - 0.03 || nextOut >= outputDuration - 0.02) {
            if (nextOut >= outputDuration - 0.02) {
              outTimeRef.current = outputDuration;
              setTime(outputDuration);
              stopPlayback();
              return;
            }
            // jump into the next segment
            outTimeRef.current = info.segEndOut;
            setTime(info.segEndOut);
            syncVideoToOutput(info.segEndOut);
            const nextInfo = segmentAtOutput(info.segEndOut);
            if (nextInfo) v.playbackRate = Math.min(4, Math.max(0.25, nextInfo.segment.speed));
          } else {
            const clamped = Math.max(0, Math.min(outputDuration, nextOut));
            outTimeRef.current = clamped;
            setTime(clamped);
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      })
      .catch(() => setPlaying(false));
  }, [outputDuration, segmentAtOutput, stopPlayback, studio.audio.musicPath, studio.audio.musicVolume, studio.audio.musicStart, syncVideoToOutput]);

  const togglePlay = () => {
    if (playing) stopPlayback();
    else startPlayback();
  };

  const seekOutput = (value: number) => {
    const next = clampOut(value);
    const wasPlaying = playing;
    if (wasPlaying) stopPlayback();
    setTime(next);
    outTimeRef.current = next;
    syncVideoToOutput(next);
  };

  const updateStudio = (patch: Partial<ClipStudio>) => {
    setStudio((prev) => ({ ...prev, ...patch }));
  };

  const updateSelectedSegment = (patch: Partial<StudioSegment>) => {
    if (!selectedSegment) return;
    updateStudio({
      segments: studio.segments.map((seg) => (seg.id === selectedSegment ? { ...seg, ...patch } : seg)),
    });
  };

  const updateSelectedOverlay = (patch: Partial<StudioOverlay>) => {
    if (!selectedOverlay) return;
    updateStudio({
      overlays: studio.overlays.map((ovl) => (ovl.id === selectedOverlay ? { ...ovl, ...patch } : ovl)),
    });
  };

  const splitAtTime = () => {
    const baseT = currentBaseTime;
    const idx = studio.segments.findIndex((seg) => baseT > seg.start + 0.1 && baseT < seg.end - 0.1);
    if (idx < 0) {
      pushToast('info', t('studio.splitHint'));
      return;
    }
    const seg = studio.segments[idx];
    const cut = Math.round(Math.min(seg.end - 0.1, Math.max(seg.start + 0.1, baseT)) * 1000) / 1000;
    const first: StudioSegment = { ...seg, end: cut };
    const second: StudioSegment = { ...seg, id: newStudioId('seg'), start: cut };
    const segments = [...studio.segments];
    segments.splice(idx, 1, first, second);
    updateStudio({ segments });
    setSelectedSegment(second.id);
    setPanel('edit');
  };

  const removeSelectedSegment = () => {
    if (studio.segments.length <= 1) {
      pushToast('warning', t('studio.cannotDeleteLast'));
      return;
    }
    const idx = studio.segments.findIndex((seg) => seg.id === selectedSegment);
    if (idx < 0) return;
    const segments = studio.segments.filter((seg) => seg.id !== selectedSegment);
    updateStudio({ segments });
    setSelectedSegment(segments[Math.max(0, idx - 1)]?.id ?? null);
  };

  const duplicateSelectedSegment = () => {
    const idx = studio.segments.findIndex((seg) => seg.id === selectedSegment);
    if (idx < 0) return;
    const copy: StudioSegment = { ...studio.segments[idx], id: newStudioId('seg') };
    const segments = [...studio.segments];
    segments.splice(idx + 1, 0, copy);
    updateStudio({ segments });
    setSelectedSegment(copy.id);
  };

  const moveSelectedSegment = (direction: -1 | 1) => {
    const idx = studio.segments.findIndex((seg) => seg.id === selectedSegment);
    const target = idx + direction;
    if (idx < 0 || target < 0 || target >= studio.segments.length) return;
    const segments = [...studio.segments];
    const [item] = segments.splice(idx, 1);
    segments.splice(target, 0, item);
    updateStudio({ segments });
  };

  const trimSelectedToPlayhead = (edge: 'start' | 'end') => {
    if (!selectedSegment) return;
    const seg = studio.segments.find((s) => s.id === selectedSegment);
    if (!seg) return;
    const at = Math.round(currentBaseTime * 1000) / 1000;
    if (edge === 'start') {
      if (at >= seg.end - 0.1) {
        pushToast('warning', t('studio.invalidRange'));
        return;
      }
      updateSelectedSegment({ start: Math.max(0, at) });
    } else {
      if (at <= seg.start + 0.1) {
        pushToast('warning', t('studio.invalidRange'));
        return;
      }
      updateSelectedSegment({ end: Math.min(studio.sourceDuration, at) });
    }
  };

  const addOverlay = () => {
    const start = clampOut(time);
    const end = Math.min(outputDuration, Math.max(start + 0.5, start + 3));
    const overlay = defaultStudioOverlay(Math.min(start, Math.max(0, outputDuration - 0.5)), end);
    overlay.end = Math.max(overlay.start + 0.4, Math.min(outputDuration, end));
    updateStudio({ overlays: [...studio.overlays, overlay] });
    setSelectedOverlay(overlay.id);
    setPanel('text');
  };

  const removeOverlay = (id: string) => {
    updateStudio({ overlays: studio.overlays.filter((ovl) => ovl.id !== id) });
  };

  const duplicateOverlay = (id: string) => {
    const source = studio.overlays.find((ovl) => ovl.id === id);
    if (!source) return;
    const copy: StudioOverlay = { ...source, id: newStudioId('ovl'), text: `${source.text} 2` };
    updateStudio({ overlays: [...studio.overlays, copy] });
    setSelectedOverlay(copy.id);
  };

  const pickMusic = async () => {
    try {
      const picked = await window.clipforge.clips.pickStudioAudio(detail.id);
      if (!picked) return;
      updateStudio({
        audio: { ...studio.audio, musicPath: picked.path, musicName: picked.name, musicStart: 0 },
      });
      pushToast('success', t('studio.musicAdded'), picked.name);
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    }
  };

  const applyStudio = async () => {
    stopPlayback();
    setApplying(true);
    try {
      const updated = await window.clipforge.clips.applyStudio(detail.id, {
        ...studio,
        updatedAt: Date.now(),
      });
      onUpdated(updated);
      await refreshClips();
      await refreshStats();
      pushToast('success', t('studio.applied'));
    } catch (err) {
      pushToast('error', t('studio.applyFailed'), errorText(err));
    } finally {
      setApplying(false);
    }
  };

  const resetStudioEdits = async () => {
    stopPlayback();
    setResetting(true);
    try {
      const updated = await window.clipforge.clips.resetStudio(detail.id);
      onUpdated(updated);
      const fresh = defaultStudio(updated.duration);
      setStudio(fresh);
      setSavedStudioSnapshot(JSON.stringify(fresh));
      setTime(0);
      await refreshClips();
      await refreshStats();
      pushToast('success', t('studio.resetDone'));
    } catch (err) {
      pushToast('error', t('common.error'), errorText(err));
    } finally {
      setResetting(false);
      setConfirmReset(false);
    }
  };

  const updateCueDraft = (id: string, patch: Partial<Pick<CueDraft, 'start' | 'end' | 'text'>>) => {
    setCueDrafts((prev) => prev.map((cue) => (cue.id === id ? { ...cue, ...patch } : cue)));
    setCaptionsDirty(true);
  };

  const resetCueDrafts = () => {
    setCueDrafts(buildCueDrafts(detail.captions, captionMaxWords));
    setCaptionsDirty(false);
  };

  const saveCaptions = async () => {
    if (!cueDrafts.length) {
      pushToast('warning', t('studio.noCaptions'));
      return;
    }
    stopPlayback();
    setSavingCaptions(true);
    try {
      const nextCaptions = rebuildCaptions(cueDrafts, detail.duration);
      const updated = await window.clipforge.clips.updateCaptions(
        detail.id,
        nextCaptions,
        studioDirty ? { ...studio, updatedAt: Date.now() } : undefined,
      );
      onUpdated(updated);
      await refreshClips();
      await refreshStats();
      setCaptionsDirty(false);
      pushToast('success', t('studio.captionsSaved'));
    } catch (err) {
      pushToast('error', t('studio.captionsApplyFailed'), errorText(err));
    } finally {
      setSavingCaptions(false);
    }
  };

  const overlayFonts = useMemo(() => {
    const names: string[] = [...STUDIO_FONTS];
    for (const font of fonts.installed) {
      if (!names.includes(font.family)) names.push(font.family);
    }
    return names;
  }, [fonts.installed]);

  const aspect = detail.aspect.replace(':', ' / ');
  const selectedSeg = studio.segments.find((seg) => seg.id === selectedSegment) ?? null;
  const selectedOvl = studio.overlays.find((ovl) => ovl.id === selectedOverlay) ?? null;
  const activeOverlays = studio.overlays.filter((ovl) => time >= ovl.start && time <= ovl.end && ovl.text.trim());
  const fadeAlpha = studio.adjustments.fade && outputDuration > 1.2
    ? Math.max(0, Math.min(1, time < 0.35 ? 1 - time / 0.35 : time > outputDuration - 0.35 ? 1 - (outputDuration - time) / 0.35 : 1))
    : 0;
  const previewDuration = Math.max(0.2, studio.sourceDuration);

  const layoutSplit = studio.layout === 'split-vertical';
  const activeSegment = currentSegmentInfo?.segment ?? null;
  const segZoom = activeSegment?.zoom ?? 1;
  const segOx = activeSegment?.offsetX ?? 0;
  const segOy = activeSegment?.offsetY ?? 0;

  const stageStyle: CSSProperties = {
    aspectRatio: aspect,
    width: detail.aspect === '16:9' ? '100%' : detail.aspect === '1:1' ? 'min(100%, 340px)' : 'min(100%, 270px)',
    maxHeight: 430,
  };
  const videoStyle: CSSProperties = {
    filter: cssFilter(studio),
    transform: `scaleX(${studio.adjustments.flipH ? -1 : 1}) scaleY(${studio.adjustments.flipV ? -1 : 1}) scale(${segZoom}) translate(${(-segOx * 7).toFixed(2)}%, ${(-segOy * 7).toFixed(2)}%)`,
  };

  const trackSegments = useMemo(() => {
    let acc = 0;
    return studio.segments.map((seg) => {
      const out = (seg.end - seg.start) / Math.max(0.25, seg.speed);
      const item = { seg, left: outputDuration > 0 ? (acc / outputDuration) * 100 : 0, width: outputDuration > 0 ? (out / outputDuration) * 100 : 0 };
      acc += out;
      return item;
    });
  }, [studio.segments, outputDuration]);

  return (
    <div className="studio-editor">
      <div className="studio-main">
        <div className="studio-stage-col">
          <div className="studio-stage-shell">
            <div ref={stageRef} className="studio-stage" style={stageStyle}>
              {layoutSplit ? (
                <div className="studio-split-preview">
                  <div className="studio-split-tile">
                    <video
                      ref={videoRef}
                      className="studio-stage-video studio-split-video is-left"
                      src={baseSrc}
                      style={videoStyle}
                      playsInline
                      preload="metadata"
                      onLoadedMetadata={() => {
                        syncVideoToOutput(outTimeRef.current);
                      }}
                    />
                  </div>
                  <div className="studio-split-tile">
                    <video
                      ref={videoRef2}
                      className="studio-stage-video studio-split-video is-right"
                      src={baseSrc}
                      style={videoStyle}
                      playsInline
                      muted
                      preload="metadata"
                      onLoadedMetadata={() => {
                        if (videoRef2.current) videoRef2.current.muted = true;
                        syncVideoToOutput(outTimeRef.current);
                      }}
                    />
                  </div>
                </div>
              ) : (
                <video
                  ref={videoRef}
                  className="studio-stage-video"
                  src={baseSrc}
                  style={videoStyle}
                  playsInline
                  preload="metadata"
                  onLoadedMetadata={() => {
                    syncVideoToOutput(outTimeRef.current);
                  }}
                />
              )}
              {studio.adjustments.vignette && <div className="studio-vignette" />}
              {studio.adjustments.grain && <div className="studio-grain" />}
              {activeOverlays.map((ovl) => {
                const scale = stageSize.height / 1080;
                const fontSize = Math.max(8, ovl.fontSize * scale);
                const outline = ovl.background ? 0 : Math.max(0, ovl.outlineWidth * scale);
                const textStyle: CSSProperties = {
                  position: 'absolute',
                  left: `${ovl.x}%`,
                  top: `${ovl.y}%`,
                  transform: `translate(-50%, -50%) rotate(${ovl.rotation ?? 0}deg)`,
                  fontFamily: `'${ovl.font}', 'Montserrat', 'Segoe UI', sans-serif`,
                  fontSize: `${fontSize}px`,
                  fontWeight: fontUsesBoldFlag(ovl.font, ovl.bold) ? 700 : 400,
                  fontStyle: ovl.italic ? 'italic' : 'normal',
                  color: ovl.color,
                  textTransform: ovl.uppercase ? 'uppercase' : 'none',
                  textAlign: 'center',
                  whiteSpace: 'pre-wrap',
                  maxWidth: '90%',
                  lineHeight: 1.15,
                  WebkitTextStrokeWidth: `${outline}px`,
                  WebkitTextStrokeColor: ovl.outlineColor,
                  paintOrder: 'stroke fill',
                  backgroundColor: ovl.background ? hexToRgba(ovl.backgroundColor, ovl.backgroundOpacity) : 'transparent',
                  padding: ovl.background ? `${fontSize * 0.14}px ${fontSize * 0.32}px` : 0,
                  borderRadius: ovl.background ? Math.max(4, fontSize * 0.2) : 0,
                  pointerEvents: 'none',
                };
                return (
                  <div
                    key={`${ovl.id}-${ovl.animation}-${Math.floor(ovl.start * 10)}`}
                    className={`studio-ovl studio-ovl-anim-${ovl.animation ?? 'none'}`}
                    style={textStyle}
                  >
                    {ovl.text}
                  </div>
                );
              })}
              {studio.adjustments.progressBar && (
                <div className="studio-progress-track">
                  <span
                    style={{
                      width: `${outputDuration > 0 ? Math.min(100, (time / outputDuration) * 100) : 0}%`,
                    }}
                  />
                </div>
              )}
              {fadeAlpha > 0 && <div className="studio-fade" style={{ opacity: fadeAlpha }} />}
              <button
                type="button"
                className="studio-play-btn"
                onClick={togglePlay}
                aria-label={playing ? t('studio.pause') : t('studio.play')}
              >
                {playing ? <Pause size={20} /> : <Play size={20} />}
              </button>
              <span className="studio-stage-badge">
                {detail.aspect} · {formatDuration(outputDuration)}
                {layoutSplit ? ' · Split' : ''}
              </span>
            </div>
          </div>
          <audio
            ref={musicRef}
            src={studio.audio.musicPath ? mediaUrl(studio.audio.musicPath) : undefined}
            loop={studio.audio.musicLoop}
            preload="auto"
          />

          <div className="studio-transport">
            <button type="button" className="icon-btn studio-transport-play" onClick={togglePlay} aria-label={t('studio.play')}>
              {playing ? <Pause size={16} /> : <Play size={16} />}
            </button>
            <input
              type="range"
              min={0}
              max={outputDuration}
              step={0.01}
              value={Math.min(outputDuration, time)}
              onChange={(e) => seekOutput(Number(e.target.value))}
              aria-label={t('studio.timeline')}
            />
            <span className="mono studio-transport-time">
              {timeText(time)} / {timeText(outputDuration)}
            </span>
          </div>

          <div className="studio-timeline">
            <div className="studio-timeline-head">
              <span>{t('studio.timeline')}</span>
              <span className="hint">{t('studio.timelineHint')}</span>
            </div>
            <div className="studio-track">
              {trackSegments.map(({ seg, left, width }, index) => (
                <button
                  key={seg.id}
                  type="button"
                  className={`studio-track-seg ${selectedSegment === seg.id ? 'is-selected' : ''}`}
                  style={{ left: `${left}%`, width: `${Math.max(1.5, width)}%` }}
                  onClick={() => {
                    setSelectedSegment(seg.id);
                    setPanel('edit');
                    const outStart = studioBaseToOutputTime(
                      { ...studio, segments: studio.segments.slice(0, index) },
                      seg.start,
                    );
                    seekOutput(outStart + 0.01);
                  }}
                  title={`${formatDuration(seg.end - seg.start)} · ×${seg.speed}`}
                >
                  <span className="studio-seg-index">{index + 1}</span>
                  <span className="studio-seg-meta">×{seg.speed}</span>
                </button>
              ))}
              <span className="studio-playhead" style={{ left: `${outputDuration > 0 ? Math.min(100, (time / outputDuration) * 100) : 0}%` }} />
            </div>
            <div className="studio-toolbar">
              <button type="button" className="btn btn-outline btn-sm" onClick={splitAtTime} title={t('studio.split')}>
                <Scissors size={14} />
                {t('studio.split')}
              </button>
              <button type="button" className="btn btn-outline btn-sm" onClick={duplicateSelectedSegment} disabled={!selectedSeg} title={t('studio.duplicate')}>
                <Copy size={14} />
                {t('studio.duplicate')}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => moveSelectedSegment(-1)} disabled={!selectedSeg} title={t('studio.moveLeft')}>
                <ArrowUp size={14} />
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => moveSelectedSegment(1)} disabled={!selectedSeg} title={t('studio.moveRight')}>
                <ArrowDown size={14} />
              </button>
              <button type="button" className="btn btn-danger-ghost btn-sm" onClick={removeSelectedSegment} disabled={studio.segments.length <= 1} title={t('studio.deleteSegment')}>
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        </div>

        <aside className="studio-side">
          <div className="studio-side-tabs">
            <button type="button" className={panel === 'edit' ? 'is-active' : ''} onClick={() => setPanel('edit')}>
              <Film size={14} />
              {t('studio.panel.edit')}
            </button>
            <button type="button" className={panel === 'text' ? 'is-active' : ''} onClick={() => setPanel('text')}>
              <Type size={14} />
              {t('studio.panel.text')}
            </button>
            <button type="button" className={panel === 'captions' ? 'is-active' : ''} onClick={() => setPanel('captions')}>
              <Captions size={14} />
              {t('studio.panel.captions')}
            </button>
            <button type="button" className={panel === 'audio' ? 'is-active' : ''} onClick={() => setPanel('audio')}>
              <Volume2 size={14} />
              {t('studio.panel.audio')}
            </button>
            <button type="button" className={panel === 'filters' ? 'is-active' : ''} onClick={() => setPanel('filters')}>
              <SlidersHorizontal size={14} />
              {t('studio.panel.filters')}
            </button>
          </div>

          <div className="studio-side-body" key={panel}>
            {panel === 'edit' && (
              <>
                <div className="studio-block">
                  <div className="studio-block-head">
                    <span>{t('studio.layout')}</span>
                    <Layers size={14} />
                  </div>
                  <div className="studio-layout-grid">
                    <button
                      type="button"
                      className={`studio-layout-card ${studio.layout === 'source' ? 'is-active' : ''}`}
                      onClick={() => updateStudio({ layout: 'source' })}
                    >
                      <Film size={17} />
                      <strong>{t('studio.layout.source')}</strong>
                      <small>{t('studio.layout.sourceDesc')}</small>
                    </button>
                    <button
                      type="button"
                      className={`studio-layout-card ${studio.layout === 'split-vertical' ? 'is-active' : ''}`}
                      onClick={() => updateStudio({ layout: 'split-vertical' })}
                    >
                      <Crop size={17} />
                      <strong>{t('studio.layout.split')}</strong>
                      <small>{t('studio.layout.splitDesc')}</small>
                    </button>
                  </div>
                </div>
                {selectedSeg ? (
                  <div className="studio-block">
                    <div className="studio-block-head">
                      <span>{t('studio.segment', { n: studio.segments.findIndex((s) => s.id === selectedSeg.id) + 1 })}</span>
                      <span className="mono">
                        {formatDuration(selectedSeg.end - selectedSeg.start)} → {formatDuration((selectedSeg.end - selectedSeg.start) / selectedSeg.speed)}
                      </span>
                    </div>
                    <div className="studio-grid-2">
                      <label className="field">
                        <span className="field-label">{t('studio.segmentStart')}</span>
                        <input
                          className="input"
                          type="number"
                          min={0}
                          max={Math.max(0, selectedSeg.end - 0.1)}
                          step={0.1}
                          value={Number(selectedSeg.start.toFixed(2))}
                          onChange={(e) =>
                            updateSelectedSegment({
                              start: Math.min(selectedSeg.end - 0.1, Math.max(0, Number(e.target.value) || 0)),
                            })
                          }
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">{t('studio.segmentEnd')}</span>
                        <input
                          className="input"
                          type="number"
                          min={selectedSeg.start + 0.1}
                          max={previewDuration}
                          step={0.1}
                          value={Number(selectedSeg.end.toFixed(2))}
                          onChange={(e) =>
                            updateSelectedSegment({
                              end: Math.min(studio.sourceDuration, Math.max(selectedSeg.start + 0.1, Number(e.target.value) || selectedSeg.start + 0.1)),
                            })
                          }
                        />
                      </label>
                    </div>
                    <div className="studio-inline-actions">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => trimSelectedToPlayhead('start')}>
                        {t('studio.trimStartHere')}
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => trimSelectedToPlayhead('end')}>
                        {t('studio.trimEndHere')}
                      </button>
                    </div>
                    <div className="slider-row">
                      <div className="slider-head">
                        <span className="field-label">{t('studio.speed')}</span>
                        <span className="slider-value">×{selectedSeg.speed.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0.25}
                        max={4}
                        step={0.05}
                        value={selectedSeg.speed}
                        onChange={(e) => updateSelectedSegment({ speed: Number(e.target.value) })}
                      />
                      <div className="studio-pill-row">
                        {[0.5, 1, 1.5, 2, 3].map((value) => (
                          <button
                            key={value}
                            type="button"
                            className={`studio-pill ${Math.abs(selectedSeg.speed - value) < 0.01 ? 'is-active' : ''}`}
                            onClick={() => updateSelectedSegment({ speed: value })}
                          >
                            ×{value}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="slider-row">
                      <div className="slider-head">
                        <span className="field-label">{t('studio.segmentVolume')}</span>
                        <span className="slider-value">{Math.round(selectedSeg.volume * 100)} %</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={2}
                        step={0.05}
                        value={selectedSeg.volume}
                        onChange={(e) => updateSelectedSegment({ volume: Number(e.target.value) })}
                      />
                    </div>
                    <div className="slider-row">
                      <div className="slider-head">
                        <span className="field-label">{t('studio.segmentZoom')}</span>
                        <span className="slider-value">×{selectedSeg.zoom.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={2.5}
                        step={0.01}
                        value={selectedSeg.zoom}
                        onChange={(e) => updateSelectedSegment({ zoom: Number(e.target.value) })}
                      />
                      <div className="studio-pill-row">
                        {[1, 1.15, 1.3, 1.5, 2].map((value) => (
                          <button
                            key={value}
                            type="button"
                            className={`studio-pill ${Math.abs(selectedSeg.zoom - value) < 0.01 ? 'is-active' : ''}`}
                            onClick={() => updateSelectedSegment({ zoom: value })}
                          >
                            ×{value}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="studio-grid-2">
                      <div className="slider-row">
                        <div className="slider-head">
                          <span className="field-label">{t('studio.segmentOffsetX')}</span>
                          <span className="slider-value">{Math.round(selectedSeg.offsetX * 100)} %</span>
                        </div>
                        <input
                          type="range"
                          min={-1}
                          max={1}
                          step={0.02}
                          value={selectedSeg.offsetX}
                          onChange={(e) => updateSelectedSegment({ offsetX: Number(e.target.value) })}
                        />
                      </div>
                      <div className="slider-row">
                        <div className="slider-head">
                          <span className="field-label">{t('studio.segmentOffsetY')}</span>
                          <span className="slider-value">{Math.round(selectedSeg.offsetY * 100)} %</span>
                        </div>
                        <input
                          type="range"
                          min={-1}
                          max={1}
                          step={0.02}
                          value={selectedSeg.offsetY}
                          onChange={(e) => updateSelectedSegment({ offsetY: Number(e.target.value) })}
                        />
                      </div>
                    </div>
                    <label className="field">
                      <span className="field-label">{t('studio.transition')}</span>
                      <select
                        className="input studio-select"
                        value={selectedSeg.transition}
                        onChange={(e) =>
                          updateSelectedSegment({ transition: e.target.value as StudioSegment['transition'] })
                        }
                      >
                        {STUDIO_TRANSITIONS.map((tr) => (
                          <option key={tr.id} value={tr.id}>
                            {t(tr.labelKey as any)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                ) : (
                  <div className="studio-empty">{t('studio.selectSegment')}</div>
                )}
                <div className="studio-block">
                  <div className="studio-block-head">
                    <span>{t('studio.segments')}</span>
                    <span className="hint">{studio.segments.length}</span>
                  </div>
                  <div className="studio-seg-list">
                    {studio.segments.map((seg, index) => (
                      <button
                        key={seg.id}
                        type="button"
                        className={`studio-seg-item ${selectedSegment === seg.id ? 'is-active' : ''}`}
                        onClick={() => {
                          setSelectedSegment(seg.id);
                          seekOutput(studioBaseToOutputTime({ ...studio, segments: studio.segments.slice(0, index) }, seg.start) + 0.01);
                        }}
                      >
                        <span className="studio-seg-num">{index + 1}</span>
                        <span className="mono">
                          {seg.start.toFixed(1)}s → {seg.end.toFixed(1)}s
                        </span>
                        <span className="studio-seg-tags">
                          ×{seg.speed} · {Math.round(seg.volume * 100)}%
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {panel === 'text' && (
              <>
                <div className="studio-block">
                  <div className="studio-block-head">
                    <span>{t('studio.overlays')}</span>
                    <button type="button" className="btn btn-primary btn-sm" onClick={addOverlay}>
                      <Plus size={14} />
                      {t('studio.addText')}
                    </button>
                  </div>
                  {studio.overlays.length === 0 ? (
                    <div className="studio-empty">{t('studio.noOverlays')}</div>
                  ) : (
                    <div className="studio-seg-list">
                      {studio.overlays.map((ovl) => (
                        <div key={ovl.id} className={`studio-ovl-item ${selectedOverlay === ovl.id ? 'is-active' : ''}`}>
                          <button
                            type="button"
                            className="studio-ovl-pick"
                            onClick={() => setSelectedOverlay(ovl.id)}
                          >
                            <Type size={13} />
                            <span className="studio-ovl-label">
                              <strong>{ovl.text || t('studio.textPlaceholder')}</strong>
                              <small className="mono">
                                {timeText(ovl.start)} → {timeText(ovl.end)}
                              </small>
                            </span>
                          </button>
                          <button type="button" className="icon-btn" title={t('studio.duplicate')} onClick={() => duplicateOverlay(ovl.id)}>
                            <Copy size={13} />
                          </button>
                          <button type="button" className="icon-btn" title={t('common.delete')} onClick={() => removeOverlay(ovl.id)}>
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                {selectedOvl && (
                  <div className="studio-block">
                    <div className="studio-block-head">
                      <span>{t('studio.overlaySettings')}</span>
                    </div>
                    <label className="field">
                      <span className="field-label">{t('studio.text')}</span>
                      <textarea
                        className="input textarea"
                        rows={2}
                        maxLength={300}
                        placeholder={t('studio.textPlaceholder')}
                        value={selectedOvl.text}
                        onChange={(e) => updateSelectedOverlay({ text: e.target.value })}
                      />
                    </label>
                    <div className="studio-grid-2">
                      <label className="field">
                        <span className="field-label">{t('studio.textStart')}</span>
                        <input
                          className="input"
                          type="number"
                          min={0}
                          max={Math.max(0, selectedOvl.end - 0.1)}
                          step={0.1}
                          value={Number(selectedOvl.start.toFixed(2))}
                          onChange={(e) =>
                            updateSelectedOverlay({
                              start: Math.max(0, Math.min(selectedOvl.end - 0.1, Number(e.target.value) || 0)),
                            })
                          }
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">{t('studio.textEnd')}</span>
                        <input
                          className="input"
                          type="number"
                          min={selectedOvl.start + 0.1}
                          max={outputDuration}
                          step={0.1}
                          value={Number(selectedOvl.end.toFixed(2))}
                          onChange={(e) =>
                            updateSelectedOverlay({
                              end: Math.min(outputDuration, Math.max(selectedOvl.start + 0.1, Number(e.target.value) || selectedOvl.start + 0.1)),
                            })
                          }
                        />
                      </label>
                    </div>
                    <div className="studio-inline-actions">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => updateSelectedOverlay({ start: Math.round(clampOut(time) * 100) / 100 })}
                      >
                        {t('studio.setFromPlayhead')}
                      </button>
                    </div>
                    <label className="field">
                      <span className="field-label">{t('studio.font')}</span>
                      <select
                        className="input studio-select"
                        value={selectedOvl.font}
                        onChange={(e) => updateSelectedOverlay({ font: e.target.value })}
                        style={{ fontFamily: `'${selectedOvl.font}', sans-serif` }}
                      >
                        {overlayFonts.map((font) => (
                          <option key={font} value={font}>
                            {font}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="slider-row">
                      <div className="slider-head">
                        <span className="field-label">{t('studio.fontSize')}</span>
                        <span className="slider-value">{selectedOvl.fontSize} px</span>
                      </div>
                      <input
                        type="range"
                        min={20}
                        max={180}
                        step={1}
                        value={selectedOvl.fontSize}
                        onChange={(e) => updateSelectedOverlay({ fontSize: Number(e.target.value) })}
                      />
                    </div>
                    <div className="studio-grid-2">
                      <ColorRow label={t('studio.textColor')} value={selectedOvl.color} onChange={(color) => updateSelectedOverlay({ color })} />
                      <ColorRow label={t('studio.outlineColor')} value={selectedOvl.outlineColor} onChange={(outlineColor) => updateSelectedOverlay({ outlineColor })} />
                    </div>
                    <div className="slider-row">
                      <div className="slider-head">
                        <span className="field-label">{t('studio.outlineWidth')}</span>
                        <span className="slider-value">{selectedOvl.outlineWidth} px</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={12}
                        step={0.5}
                        value={selectedOvl.outlineWidth}
                        onChange={(e) => updateSelectedOverlay({ outlineWidth: Number(e.target.value) })}
                      />
                    </div>
                    <div className="studio-grid-2">
                      <div className="toggle-row">
                        <span>{t('subs.bold')}</span>
                        <Toggle checked={selectedOvl.bold} onChange={(bold) => updateSelectedOverlay({ bold })} />
                      </div>
                      <div className="toggle-row">
                        <span>{t('studio.italic')}</span>
                        <Toggle checked={selectedOvl.italic} onChange={(italic) => updateSelectedOverlay({ italic })} />
                      </div>
                      <div className="toggle-row">
                        <span>{t('subs.uppercase')}</span>
                        <Toggle checked={selectedOvl.uppercase} onChange={(uppercase) => updateSelectedOverlay({ uppercase })} />
                      </div>
                      <div className="toggle-row">
                        <span>{t('studio.background')}</span>
                        <Toggle checked={selectedOvl.background} onChange={(background) => updateSelectedOverlay({ background })} />
                      </div>
                    </div>
                    {selectedOvl.background && (
                      <>
                        <ColorRow
                          label={t('subs.backgroundColor')}
                          value={selectedOvl.backgroundColor}
                          onChange={(backgroundColor) => updateSelectedOverlay({ backgroundColor })}
                        />
                        <div className="slider-row">
                          <div className="slider-head">
                            <span className="field-label">{t('subs.backgroundOpacity')}</span>
                            <span className="slider-value">{selectedOvl.backgroundOpacity} %</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            value={selectedOvl.backgroundOpacity}
                            onChange={(e) => updateSelectedOverlay({ backgroundOpacity: Number(e.target.value) })}
                          />
                        </div>
                      </>
                    )}
                    <div className="studio-grid-2">
                      <div className="slider-row">
                        <div className="slider-head">
                          <span className="field-label">{t('studio.positionX')}</span>
                          <span className="slider-value">{selectedOvl.x} %</span>
                        </div>
                        <input
                          type="range"
                          min={2}
                          max={98}
                          step={1}
                          value={selectedOvl.x}
                          onChange={(e) => updateSelectedOverlay({ x: Number(e.target.value) })}
                        />
                      </div>
                      <div className="slider-row">
                        <div className="slider-head">
                          <span className="field-label">{t('studio.positionY')}</span>
                          <span className="slider-value">{selectedOvl.y} %</span>
                        </div>
                        <input
                          type="range"
                          min={2}
                          max={98}
                          step={1}
                          value={selectedOvl.y}
                          onChange={(e) => updateSelectedOverlay({ y: Number(e.target.value) })}
                        />
                      </div>
                    </div>
                    <div className="slider-row">
                      <div className="slider-head">
                        <span className="field-label">{t('studio.rotation')}</span>
                        <span className="slider-value">{selectedOvl.rotation ?? 0}°</span>
                      </div>
                      <input
                        type="range"
                        min={-45}
                        max={45}
                        step={1}
                        value={selectedOvl.rotation ?? 0}
                        onChange={(e) => updateSelectedOverlay({ rotation: Number(e.target.value) })}
                      />
                    </div>
                    <div className="field">
                      <span className="field-label">{t('studio.animation')}</span>
                      <div className="studio-pill-row">
                        {STUDIO_OVERLAY_ANIMATIONS.map((anim) => (
                          <button
                            key={anim.id}
                            type="button"
                            className={`studio-pill ${(selectedOvl.animation ?? 'none') === anim.id ? 'is-active' : ''}`}
                            onClick={() => updateSelectedOverlay({ animation: anim.id })}
                          >
                            {t(anim.labelKey as any)}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            {panel === 'captions' && (
              <>
                <div className="studio-block">
                  <div className="studio-block-head">
                    <span>{t('studio.captionsTitle')}</span>
                    <span className="hint">{cueDrafts.length}</span>
                  </div>
                  {cueDrafts.length === 0 ? (
                    <div className="studio-empty">{t('studio.noCaptions')}</div>
                  ) : (
                    <div className="studio-cue-list">
                      {cueDrafts.map((cue, index) => {
                        const edited = cue.text.trim() !== cue.originalText;
                        return (
                          <div key={cue.id} className={`studio-cue ${edited ? 'is-edited' : ''}`}>
                            <div className="studio-cue-head">
                              <span className="studio-cue-index">{index + 1}</span>
                              <input
                                className="input studio-cue-time"
                                type="number"
                                step={0.1}
                                min={0}
                                max={detail.duration}
                                value={cue.start}
                                aria-label={t('studio.cueStart')}
                                onChange={(e) => updateCueDraft(cue.id, { start: e.target.value })}
                              />
                              <span className="studio-cue-arrow">→</span>
                              <input
                                className="input studio-cue-time"
                                type="number"
                                step={0.1}
                                min={0}
                                max={detail.duration}
                                value={cue.end}
                                aria-label={t('studio.cueEnd')}
                                onChange={(e) => updateCueDraft(cue.id, { end: e.target.value })}
                              />
                              <button
                                type="button"
                                className="icon-btn studio-cue-play"
                                title={t('studio.cuePreview')}
                                onClick={() => {
                                  const target = Number(cue.start);
                                  if (Number.isFinite(target)) seekOutput(target + 0.01);
                                }}
                              >
                                <Play size={12} />
                              </button>
                            </div>
                            <textarea
                              className="input textarea studio-cue-text"
                              rows={2}
                              value={cue.text}
                              aria-label={`${t('studio.cueText')} ${index + 1}`}
                              onChange={(e) => updateCueDraft(cue.id, { text: e.target.value })}
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                {cueDrafts.length > 0 && (
                  <div className="studio-inline-actions">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={resetCueDrafts}
                      disabled={!captionsDirty || savingCaptions}
                    >
                      <RotateCcw size={14} />
                      {t('studio.captionsReset')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => void saveCaptions()}
                      disabled={!captionsDirty || savingCaptions}
                    >
                      {savingCaptions ? <Spinner size={14} /> : <Save size={14} />}
                      {savingCaptions ? t('studio.captionsSaving') : t('studio.captionsApply')}
                    </button>
                  </div>
                )}
                <p className="hint studio-note">{t('studio.captionsHint')}</p>
              </>
            )}

            {panel === 'audio' && (
              <>
                <div className="studio-block">
                  <div className="studio-block-head">
                    <span>{t('studio.originalAudio')}</span>
                    <button
                      type="button"
                      className={`btn btn-sm ${studio.audio.muted ? 'btn-outline' : 'btn-ghost'}`}
                      onClick={() => updateStudio({ audio: { ...studio.audio, muted: !studio.audio.muted } })}
                    >
                      {studio.audio.muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                      {studio.audio.muted ? t('studio.muted') : t('studio.unmuted')}
                    </button>
                  </div>
                  <div className="slider-row">
                    <div className="slider-head">
                      <span className="field-label">{t('studio.originalVolume')}</span>
                      <span className="slider-value">{Math.round(studio.audio.originalVolume * 100)} %</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={0.05}
                      disabled={studio.audio.muted}
                      value={studio.audio.originalVolume}
                      onChange={(e) => updateStudio({ audio: { ...studio.audio, originalVolume: Number(e.target.value) } })}
                    />
                  </div>
                </div>
                <div className="studio-block">
                  <div className="studio-block-head">
                    <span>{t('studio.music')}</span>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => void pickMusic()}>
                      <Music size={14} />
                      {studio.audio.musicPath ? t('studio.changeMusic') : t('studio.addMusic')}
                    </button>
                  </div>
                  {studio.audio.musicPath ? (
                    <>
                      <div className="studio-music-card">
                        <Music size={15} />
                        <div>
                          <strong>{studio.audio.musicName ?? studio.audio.musicPath.split(/[\\/]/).pop()}</strong>
                          <small className="mono">{t('studio.musicReady')}</small>
                        </div>
                        <button
                          type="button"
                          className="icon-btn"
                          title={t('studio.removeMusic')}
                          onClick={() =>
                            updateStudio({
                              audio: { ...studio.audio, musicPath: null, musicName: null, musicStart: 0 },
                            })
                          }
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <div className="slider-row">
                        <div className="slider-head">
                          <span className="field-label">{t('studio.musicVolume')}</span>
                          <span className="slider-value">{Math.round(studio.audio.musicVolume * 100)} %</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.01}
                          value={studio.audio.musicVolume}
                          onChange={(e) => updateStudio({ audio: { ...studio.audio, musicVolume: Number(e.target.value) } })}
                        />
                      </div>
                      <div className="slider-row">
                        <div className="slider-head">
                          <span className="field-label">{t('studio.musicStart')}</span>
                          <span className="slider-value">{studio.audio.musicStart.toFixed(1)} s</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={300}
                          step={0.5}
                          value={Math.min(300, studio.audio.musicStart)}
                          onChange={(e) => updateStudio({ audio: { ...studio.audio, musicStart: Number(e.target.value) } })}
                        />
                      </div>
                      <div className="toggle-row">
                        <span>{t('studio.musicLoop')}</span>
                        <Toggle
                          checked={studio.audio.musicLoop}
                          onChange={(musicLoop) => updateStudio({ audio: { ...studio.audio, musicLoop } })}
                        />
                      </div>
                    </>
                  ) : (
                    <div className="studio-empty">{t('studio.noMusic')}</div>
                  )}
                </div>
                <p className="hint studio-note">{t('studio.musicHint')}</p>
              </>
            )}

            {panel === 'filters' && (
              <>
                <div className="studio-block">
                  <div className="studio-block-head">
                    <span>{t('studio.filters')}</span>
                    <Wand2 size={14} />
                  </div>
                  <div className="studio-filter-grid">
                    {STUDIO_FILTER_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        className={`studio-filter-card ${studio.adjustments.preset === preset.id ? 'is-active' : ''}`}
                        onClick={() =>
                          updateStudio({
                            adjustments: { ...studio.adjustments, preset: preset.id },
                          })
                        }
                      >
                        <span className={`studio-filter-swatch is-${preset.id}`} />
                        {t(preset.labelKey as any)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="studio-block">
                  <div className="studio-block-head">
                    <span>{t('studio.adjustments')}</span>
                  </div>
                  <div className="slider-row">
                    <div className="slider-head">
                      <span className="field-label">{t('studio.brightness')}</span>
                      <span className="slider-value">{Math.round(studio.adjustments.brightness * 200)} %</span>
                    </div>
                    <input
                      type="range"
                      min={-0.5}
                      max={0.5}
                      step={0.01}
                      value={studio.adjustments.brightness}
                      onChange={(e) =>
                        updateStudio({
                          adjustments: { ...studio.adjustments, brightness: Number(e.target.value) },
                        })
                      }
                    />
                  </div>
                  <div className="slider-row">
                    <div className="slider-head">
                      <span className="field-label">{t('studio.contrast')}</span>
                      <span className="slider-value">{Math.round(studio.adjustments.contrast * 100)} %</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={2}
                      step={0.01}
                      value={studio.adjustments.contrast}
                      onChange={(e) =>
                        updateStudio({
                          adjustments: { ...studio.adjustments, contrast: Number(e.target.value) },
                        })
                      }
                    />
                  </div>
                  <div className="slider-row">
                    <div className="slider-head">
                      <span className="field-label">{t('studio.saturation')}</span>
                      <span className="slider-value">{Math.round(studio.adjustments.saturation * 100)} %</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2.5}
                      step={0.01}
                      value={studio.adjustments.saturation}
                      onChange={(e) =>
                        updateStudio({
                          adjustments: { ...studio.adjustments, saturation: Number(e.target.value) },
                        })
                      }
                    />
                  </div>
                  <div className="slider-row">
                    <div className="slider-head">
                      <span className="field-label">{t('studio.temperature')}</span>
                      <span className="slider-value">
                        {studio.adjustments.temperature > 0.02
                          ? `+${Math.round(studio.adjustments.temperature * 100)} %`
                          : `${Math.round(studio.adjustments.temperature * 100)} %`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.02}
                      value={studio.adjustments.temperature ?? 0}
                      onChange={(e) =>
                        updateStudio({
                          adjustments: { ...studio.adjustments, temperature: Number(e.target.value) },
                        })
                      }
                    />
                  </div>
                  <div className="studio-grid-2">
                    <div className="toggle-row">
                      <span>{t('studio.flipH')}</span>
                      <Toggle
                        checked={studio.adjustments.flipH}
                        onChange={(flipH) => updateStudio({ adjustments: { ...studio.adjustments, flipH } })}
                      />
                    </div>
                    <div className="toggle-row">
                      <span>{t('studio.flipV')}</span>
                      <Toggle
                        checked={studio.adjustments.flipV}
                        onChange={(flipV) => updateStudio({ adjustments: { ...studio.adjustments, flipV } })}
                      />
                    </div>
                    <div className="toggle-row">
                      <span>{t('studio.vignette')}</span>
                      <Toggle
                        checked={studio.adjustments.vignette}
                        onChange={(vignette) => updateStudio({ adjustments: { ...studio.adjustments, vignette } })}
                      />
                    </div>
                    <div className="toggle-row">
                      <span>{t('studio.fade')}</span>
                      <Toggle
                        checked={studio.adjustments.fade}
                        onChange={(fade) => updateStudio({ adjustments: { ...studio.adjustments, fade } })}
                      />
                    </div>
                    <div className="toggle-row">
                      <span>{t('studio.grain')}</span>
                      <Toggle
                        checked={studio.adjustments.grain}
                        onChange={(grain) => updateStudio({ adjustments: { ...studio.adjustments, grain } })}
                      />
                    </div>
                    <div className="toggle-row">
                      <span>{t('studio.progressBar')}</span>
                      <Toggle
                        checked={studio.adjustments.progressBar}
                        onChange={(progressBar) => updateStudio({ adjustments: { ...studio.adjustments, progressBar } })}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm btn-block"
                    onClick={() =>
                      updateStudio({
                        adjustments: {
                          preset: 'none',
                          brightness: 0,
                          contrast: 1,
                          saturation: 1,
                          flipH: false,
                          flipV: false,
                          vignette: false,
                          fade: false,
                          temperature: 0,
                          grain: false,
                          progressBar: false,
                        },
                      })
                    }
                  >
                    <RotateCcw size={14} />
                    {t('studio.resetFilters')}
                  </button>
                </div>
              </>
            )}
          </div>
        </aside>
      </div>

      <div className="studio-footer">
        <div className="studio-footer-info">
          {currentSegmentInfo && (
            <span className="chip chip-neutral">
              {t('studio.segment', { n: currentSegmentInfo.index + 1 })} · {t('studio.baseTime')} {timeText(currentBaseTime)}
            </span>
          )}
          <span className="hint">{t('studio.renderingHint')}</span>
        </div>
        <div className="studio-footer-actions">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setConfirmReset(true)}
            disabled={applying || resetting || !detail.studioBasePath}
          >
            {resetting ? <Spinner size={15} /> : <RotateCcw size={15} />}
            {t('studio.reset')}
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void applyStudio()} disabled={applying || resetting}>
            {applying ? <Spinner size={16} /> : <Save size={16} />}
            {applying ? t('studio.applying') : t('studio.apply')}
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmReset}
        title={t('studio.resetConfirm')}
        message={t('studio.resetConfirmDesc')}
        danger
        busy={resetting}
        confirmLabel={t('studio.reset')}
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => void resetStudioEdits()}
      />
    </div>
  );
}
