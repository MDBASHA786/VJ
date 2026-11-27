export type DataSourceLabel =
  | 'LIVE DATA'
  | 'CACHED DATA'
  | 'STALE DATA'
  | 'SIMULATED RESULT'
  | 'USER PROVIDED'
  | 'AI-GENERATED ANALYSIS'
  | 'UNAVAILABLE'
  | 'UNCONFIGURED';

const TAG_CLASS: Record<DataSourceLabel, string> = {
  'LIVE DATA': 'data-tag data-tag-live',
  'CACHED DATA': 'data-tag data-tag-cached',
  'STALE DATA': 'data-tag data-tag-stale',
  'SIMULATED RESULT': 'data-tag data-tag-sim',
  'USER PROVIDED': 'data-tag data-tag-user',
  'AI-GENERATED ANALYSIS': 'data-tag data-tag-ai',
  UNAVAILABLE: 'data-tag data-tag-unavail',
  UNCONFIGURED: 'data-tag data-tag-unavail',
};

export default function DataSourceTag({ label }: { label: DataSourceLabel | string }) {
  const cls = TAG_CLASS[label as DataSourceLabel] ?? 'data-tag data-tag-unavail';
  return <span className={cls}>{label}</span>;
}
