import { useMemo, useState } from 'react';
import { Clapperboard, Plus, Search } from 'lucide-react';
import type { AspectRatio, Clip } from '../../shared/types';
import { useApp } from '../state/AppContext';
import { ClipCard } from '../components/ClipCard';
import { Chip, EmptyState, PageHeader, Select } from '../components/ui';

type SortMode = 'recent' | 'name' | 'duration';

const SORTS: { id: SortMode; labelKey: string }[] = [
  { id: 'recent', labelKey: 'clips.sort.recent' },
  { id: 'name', labelKey: 'clips.sort.name' },
  { id: 'duration', labelKey: 'clips.sort.duration' },
];

const FORMATS: (AspectRatio | 'all')[] = ['all', '9:16', '16:9', '1:1'];

function sortClips(clips: Clip[], mode: SortMode): Clip[] {
  const copy = [...clips];
  if (mode === 'name') return copy.sort((a, b) => a.name.localeCompare(b.name));
  if (mode === 'duration') return copy.sort((a, b) => b.duration - a.duration);
  return copy.sort((a, b) => b.createdAt - a.createdAt);
}

export function ClipsPage() {
  const { t, clips, navigate } = useApp();
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortMode>('recent');
  const [format, setFormat] = useState<AspectRatio | 'all'>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const result = clips.filter((clip) => {
      if (format !== 'all' && clip.aspect !== format) return false;
      if (!q) return true;
      const haystack = `${clip.name} ${clip.title} ${clip.hook} ${clip.hashtags.join(' ')}`.toLowerCase();
      return haystack.includes(q);
    });
    return sortClips(result, sort);
  }, [clips, search, sort, format]);

  return (
    <div className="page clips-page">
      <PageHeader
        title={t('clips.title')}
        subtitle={t('clips.subtitle')}
        actions={
          <button type="button" className="btn btn-primary" onClick={() => navigate('new')}>
            <Plus size={16} />
            {t('home.newProject')}
          </button>
        }
      />

      {clips.length > 0 && (
        <div className="toolbar">
          <div className="filter-pills">
            {FORMATS.map((f) => (
              <button
                key={f}
                type="button"
                className={`filter-pill ${format === f ? 'is-active' : ''}`}
                onClick={() => setFormat(f)}
              >
                {f === 'all' ? t('clips.filter.allFormats') : f}
              </button>
            ))}
            <Chip tone="violet">{t('clips.count', { n: clips.length })}</Chip>
          </div>
          <div className="toolbar-right">
            <Select
              value={sort}
              options={SORTS.map((s) => ({ value: s.id, label: (t as (k: string) => string)(s.labelKey) }))}
              onChange={setSort}
              size="sm"
              className="clips-sort-select"
              ariaLabel={t('clips.sort.recent')}
            />
            <div className="search-box">
              <Search size={16} />
              <input
                className="input search-input"
                placeholder={t('clips.searchPlaceholder')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>
      )}

      {clips.length === 0 ? (
        <EmptyState
          icon={<Clapperboard size={28} />}
          title={t('clips.empty')}
          description={t('clips.emptyDesc')}
          action={
            <button type="button" className="btn btn-primary" onClick={() => navigate('new')}>
              <Plus size={16} />
              {t('home.newProject')}
            </button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState icon={<Search size={26} />} title={t('clips.noResults')} />
      ) : (
        <div className="clips-grid">
          {filtered.map((clip) => (
            <ClipCard key={clip.id} clip={clip} />
          ))}
        </div>
      )}
    </div>
  );
}
