import {
  FileText,
  Globe,
  Building2,
  Scale,
  GraduationCap,
  Landmark,
  Vote,
  Mail,
  History,
  Check,
} from 'lucide-react';
import { SERVER_INFO } from '../types';
import type { DataSource } from '../types';

const iconMap = {
  FileText,
  Globe,
  Building2,
  Scale,
  GraduationCap,
  Landmark,
  Vote,
  Mail,
  History,
};

interface SourceSelectorProps {
  selected: DataSource[];
  onChange: (sources: DataSource[]) => void;
}

export function SourceSelector({ selected, onChange }: SourceSelectorProps) {
  const sources = Object.values(SERVER_INFO);

  const toggleSource = (source: DataSource) => {
    if (selected.includes(source)) {
      onChange(selected.filter((s) => s !== source));
    } else {
      onChange([...selected, source]);
    }
  };

  const selectAll = () => {
    onChange(sources.map((s) => s.name));
  };

  const clearAll = () => {
    onChange([]);
  };

  const categoryLabels: Record<string, string> = {
    patents: 'Patents',
    filings: 'SEC Filings',
    courts: 'Courts',
    academic: 'Academic',
    regulatory: 'Regulatory',
    legislative: 'Legislative',
    enterprise: 'Enterprise',
    context: 'Context',
  };

  // Group sources by category
  const groupedSources = sources.reduce(
    (acc, source) => {
      if (!acc[source.category]) {
        acc[source.category] = [];
      }
      acc[source.category].push(source);
      return acc;
    },
    {} as Record<string, typeof sources>
  );

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <label className="text-sm font-medium text-slate-700">
          Data Sources {selected.length > 0 && `(${selected.length} selected)`}
        </label>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={selectAll}
            className="text-xs text-blue-600 hover:text-blue-800"
          >
            Select All
          </button>
          <span className="text-slate-300">|</span>
          <button
            type="button"
            onClick={clearAll}
            className="text-xs text-slate-500 hover:text-slate-700"
          >
            Clear
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {Object.entries(groupedSources).map(([category, categorySources]) => (
          <div key={category}>
            <div className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-2">
              {categoryLabels[category]}
            </div>
            <div className="space-y-2">
              {categorySources.map((source) => {
                const Icon = iconMap[source.icon as keyof typeof iconMap] || FileText;
                const isSelected = selected.includes(source.name);

                return (
                  <button
                    key={source.name}
                    type="button"
                    onClick={() => toggleSource(source.name)}
                    className={`w-full flex items-center gap-3 p-3 rounded-lg border-2 transition-all ${
                      isSelected
                        ? 'border-blue-500 bg-blue-50'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center"
                      style={{ backgroundColor: `${source.color}15` }}
                    >
                      <Icon size={18} style={{ color: source.color }} />
                    </div>
                    <div className="flex-1 text-left">
                      <div className="font-medium text-sm text-slate-800">
                        {source.displayName}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {source.description}
                      </div>
                    </div>
                    {isSelected && (
                      <div className="w-5 h-5 bg-blue-500 rounded-full flex items-center justify-center">
                        <Check size={12} className="text-white" />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
