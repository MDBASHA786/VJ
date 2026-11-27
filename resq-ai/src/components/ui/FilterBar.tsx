import type { ReactNode } from 'react';
import { Search } from 'lucide-react';
import '../../styles/components.css';

interface FilterBarProps {
  searchPlaceholder?: string;
  searchValue?:       string;
  onSearchChange?:    (v: string) => void;
  children?:          ReactNode; // extra filter controls (selects, buttons)
}

export default function FilterBar({
  searchPlaceholder = 'Search…',
  searchValue = '',
  onSearchChange,
  children,
}: FilterBarProps) {
  return (
    <div className="filter-bar">
      <div className="search-input-wrap">
        <Search size={15} className="search-input-icon" />
        <input
          type="search"
          className="search-input"
          placeholder={searchPlaceholder}
          value={searchValue}
          onChange={(e) => onSearchChange?.(e.target.value)}
          aria-label="Search"
        />
      </div>
      {children}
    </div>
  );
}
