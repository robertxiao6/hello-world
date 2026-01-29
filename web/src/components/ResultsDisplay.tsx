import { useState } from 'react';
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
  ExternalLink,
  Clock,
  ChevronRight,
  Lightbulb,
  BookOpen,
  AlertCircle,
} from 'lucide-react';
import { SERVER_INFO } from '../types';
import type { ResearchResponse, DataSource, SourceResults, ResultItem } from '../types';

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

interface ResultsDisplayProps {
  results: ResearchResponse;
}

export function ResultsDisplay({ results }: ResultsDisplayProps) {
  const [activeTab, setActiveTab] = useState<DataSource | 'all'>('all');

  const { totalResults, sources, synthesis, citations, keyEntities, timeline } = results.results;

  // Filter sources based on active tab
  const displaySources = activeTab === 'all'
    ? sources
    : sources.filter(s => s.source === activeTab);

  return (
    <div className="animate-fadeIn">
      {/* Summary Header */}
      <div className="card mb-6">
        <div className="flex flex-wrap items-center gap-4 mb-4">
          <h2 className="text-xl font-semibold text-slate-900">
            Results for "{results.query}"
          </h2>
          <span className="badge badge-blue">
            {totalResults.toLocaleString()} results
          </span>
          <span className="text-sm text-slate-500 flex items-center gap-1">
            <Clock size={14} />
            {(results.processingTime / 1000).toFixed(2)}s
          </span>
        </div>

        {/* Synthesis */}
        {synthesis && (
          <div className="p-4 bg-blue-50 rounded-lg border border-blue-100 mb-4">
            <div className="flex items-start gap-2">
              <Lightbulb className="text-blue-600 mt-0.5 flex-shrink-0" size={18} />
              <div>
                <h3 className="font-medium text-blue-900 mb-1">AI Summary</h3>
                <p className="text-blue-800 text-sm">{synthesis}</p>
              </div>
            </div>
          </div>
        )}

        {/* Key Entities */}
        {keyEntities && keyEntities.length > 0 && (
          <div className="mb-4">
            <h3 className="text-sm font-medium text-slate-700 mb-2">Key Entities</h3>
            <div className="flex flex-wrap gap-2">
              {keyEntities.slice(0, 10).map((entity, i) => (
                <span
                  key={i}
                  className={`badge ${
                    entity.type === 'person' ? 'badge-blue' :
                    entity.type === 'organization' ? 'badge-green' :
                    entity.type === 'patent' ? 'badge-yellow' :
                    'badge-gray'
                  }`}
                >
                  {entity.name}
                  <span className="ml-1 opacity-60">({entity.mentions})</span>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Suggestions */}
        {results.suggestions && results.suggestions.length > 0 && (
          <div className="p-3 bg-amber-50 rounded-lg border border-amber-100">
            <div className="flex items-start gap-2">
              <AlertCircle className="text-amber-600 mt-0.5 flex-shrink-0" size={16} />
              <div className="text-sm text-amber-800">
                <strong>Suggestions:</strong> {results.suggestions.join('. ')}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Related Queries */}
      {results.relatedQueries && results.relatedQueries.length > 0 && (
        <div className="mb-6">
          <h3 className="text-sm font-medium text-slate-700 mb-2">Related Searches</h3>
          <div className="flex flex-wrap gap-2">
            {results.relatedQueries.map((q, i) => (
              <button
                key={i}
                className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-full hover:border-blue-400 hover:text-blue-600 transition-colors"
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Source Tabs */}
      <div className="border-b border-slate-200 mb-6">
        <nav className="flex gap-1 overflow-x-auto pb-px">
          <TabButton
            active={activeTab === 'all'}
            onClick={() => setActiveTab('all')}
            count={totalResults}
          >
            All Sources
          </TabButton>
          {sources.map((source) => {
            const info = SERVER_INFO[source.source];
            const Icon = iconMap[info?.icon as keyof typeof iconMap] || FileText;
            return (
              <TabButton
                key={source.source}
                active={activeTab === source.source}
                onClick={() => setActiveTab(source.source)}
                count={source.count}
                icon={Icon}
                color={info?.color}
              >
                {info?.displayName || source.source}
              </TabButton>
            );
          })}
        </nav>
      </div>

      {/* Results List */}
      <div className="space-y-4">
        {displaySources.map((source) => (
          <SourceResultsCard key={source.source} source={source} showHeader={activeTab === 'all'} />
        ))}
      </div>

      {/* Timeline */}
      {timeline && timeline.length > 0 && (
        <div className="mt-8">
          <h3 className="text-lg font-semibold text-slate-900 mb-4">Timeline</h3>
          <div className="relative pl-8 border-l-2 border-slate-200">
            {timeline.slice(0, 10).map((event, i) => (
              <div key={i} className="mb-6 relative">
                <div className="absolute -left-[25px] w-4 h-4 bg-blue-500 rounded-full border-4 border-white" />
                <div className="text-sm text-slate-500 mb-1">{event.date}</div>
                <div className="font-medium text-slate-800">{event.title}</div>
                {event.description && (
                  <p className="text-sm text-slate-600 mt-1">{event.description}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Citations */}
      {citations && citations.length > 0 && (
        <div className="mt-8">
          <h3 className="text-lg font-semibold text-slate-900 mb-4 flex items-center gap-2">
            <BookOpen size={20} />
            Citations
          </h3>
          <div className="space-y-2">
            {citations.slice(0, 10).map((citation, i) => (
              <div key={i} className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <p className="text-sm text-slate-700">{citation.text}</p>
                {citation.url && (
                  <a
                    href={citation.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-blue-600 hover:underline mt-1 inline-flex items-center gap-1"
                  >
                    View source <ExternalLink size={12} />
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface TabButtonProps {
  active: boolean;
  onClick: () => void;
  count: number;
  icon?: React.ComponentType<{ size?: number; className?: string }>;
  color?: string;
  children: React.ReactNode;
}

function TabButton({ active, onClick, count, icon: Icon, color, children }: TabButtonProps) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
        active
          ? 'border-blue-500 text-blue-600'
          : 'border-transparent text-slate-600 hover:text-slate-800 hover:border-slate-300'
      }`}
    >
      {Icon && (
        <span style={!active && color ? { color } : undefined}>
          <Icon size={16} className={active ? 'text-blue-500' : ''} />
        </span>
      )}
      <span>{children}</span>
      <span className={`text-xs px-1.5 py-0.5 rounded ${active ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-500'}`}>
        {count}
      </span>
    </button>
  );
}

interface SourceResultsCardProps {
  source: SourceResults;
  showHeader: boolean;
}

function SourceResultsCard({ source, showHeader }: SourceResultsCardProps) {
  const info = SERVER_INFO[source.source];
  const Icon = iconMap[info?.icon as keyof typeof iconMap] || FileText;

  if (source.error) {
    return (
      <div className="card border-red-200 bg-red-50">
        <div className="flex items-center gap-2 text-red-700">
          <AlertCircle size={18} />
          <span className="font-medium">{info?.displayName || source.source}</span>
          <span className="text-sm">- Error: {source.error}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      {showHeader && (
        <div className="flex items-center gap-3 mb-4 pb-3 border-b border-slate-100">
          <div
            className="w-10 h-10 rounded-lg flex items-center justify-center"
            style={{ backgroundColor: `${info?.color}15` }}
          >
            <Icon size={20} style={{ color: info?.color }} />
          </div>
          <div>
            <h3 className="font-semibold text-slate-800">{info?.displayName || source.source}</h3>
            <p className="text-sm text-slate-500">{source.count} results</p>
          </div>
        </div>
      )}

      <div className="space-y-3">
        {source.items.slice(0, 10).map((item) => (
          <ResultItemCard key={item.id} item={item} />
        ))}
        {source.items.length > 10 && (
          <button className="w-full py-2 text-sm text-blue-600 hover:text-blue-800 flex items-center justify-center gap-1">
            View all {source.count} results
            <ChevronRight size={16} />
          </button>
        )}
      </div>
    </div>
  );
}

function ResultItemCard({ item }: { item: ResultItem }) {
  return (
    <div className="p-4 bg-slate-50 rounded-lg hover:bg-slate-100 transition-colors">
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="badge badge-gray">{item.type}</span>
            {item.date && (
              <span className="text-xs text-slate-500">{item.date}</span>
            )}
            {item.relevanceScore && (
              <span className="text-xs text-green-600">
                {Math.round(item.relevanceScore * 100)}% match
              </span>
            )}
          </div>
          <h4 className="font-medium text-slate-800 mb-1 line-clamp-2">
            {item.title}
          </h4>
          {item.summary && (
            <p className="text-sm text-slate-600 line-clamp-2">{item.summary}</p>
          )}
        </div>
        {item.url && (
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-shrink-0 p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
          >
            <ExternalLink size={18} />
          </a>
        )}
      </div>
    </div>
  );
}
