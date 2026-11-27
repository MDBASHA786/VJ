import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import '../../styles/components.css';

interface Column<T> {
  key:      string;
  header:   string;
  render?:  (row: T) => ReactNode;
  width?:   string;
}

interface DataTableProps<T> {
  columns:  Column<T>[];
  data:     T[];
  keyField: keyof T;
  emptyIcon?:  LucideIcon;
  emptyTitle?: string;
  emptyDesc?:  string;
}

export default function DataTable<T extends Record<string, unknown>>({
  columns, data, keyField, emptyIcon: EmptyIcon, emptyTitle, emptyDesc,
}: DataTableProps<T>) {
  if (data.length === 0) {
    return (
      <div className="data-table-wrap">
        <div className="empty-state">
          {EmptyIcon && (
            <div className="empty-state-icon">
              <EmptyIcon size={28} strokeWidth={1.5} />
            </div>
          )}
          <p className="empty-state-title">{emptyTitle ?? 'No records found'}</p>
          {emptyDesc && <p className="empty-state-desc">{emptyDesc}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="data-table-wrap">
      <table className="data-table" role="table">
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.key} style={col.width ? { width: col.width } : undefined}>
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row) => (
            <tr key={String(row[keyField])}>
              {columns.map((col) => (
                <td key={col.key}>
                  {col.render
                    ? col.render(row)
                    : String(row[col.key] ?? '—')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
