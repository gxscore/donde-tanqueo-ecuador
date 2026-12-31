import type { DataSourceType } from '../types';
import { SOURCE_META } from '../utils/format';

interface SourceLabelProps {
  source: DataSourceType | 'GOOGLE_PLACES';
  verified?: boolean;
  className?: string;
}

export function SourceLabel({ source, verified, className = '' }: SourceLabelProps) {
  const meta = SOURCE_META[source] || SOURCE_META.SOURCE_CITIZEN_REPORT;
  return (
    <span
      title={meta.verifiedHint}
      className={`inline-flex items-center gap-1.5 text-xs text-slate-600 ${className}`}
    >
      <span className="font-medium text-slate-700">{meta.label}</span>
      {verified !== undefined && (
        <>
          <span aria-hidden="true">·</span>
          <span className={verified ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
            {verified ? 'Verificado' : 'Por verificar'}
          </span>
        </>
      )}
    </span>
  );
}
