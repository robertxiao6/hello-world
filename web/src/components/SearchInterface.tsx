import { useState } from 'react';
import {
  Search,
  Loader2,
  Filter,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Clock,
} from 'lucide-react';
import { useResearch } from '../hooks/useApi';
import type { DataSource, ResearchResponse } from '../types';
import { SourceSelector } from './SourceSelector';
import { ResultsDisplay } from './ResultsDisplay';

export function SearchInterface() {
  const [query, setQuery] = useState('');
  const [selectedSources, setSelectedSources] = useState<DataSource[]>([]);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [maxResults, setMaxResults] = useState(50);
  const [results, setResults] = useState<ResearchResponse | null>(null);
  const [searchHistory, setSearchHistory] = useState<string[]>([]);

  const researchMutation = useResearch();

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;

    try {
      const response = await researchMutation.mutateAsync({
        query: query.trim(),
        sources: selectedSources.length > 0 ? selectedSources : undefined,
        options: {
          maxResults,
          includeRelated: true,
          saveToSession: true,
        },
      });
      setResults(response);
      setSearchHistory((prev) => [query, ...prev.filter((q) => q !== query)].slice(0, 10));
    } catch (error) {
      console.error('Search failed:', error);
    }
  };

  const handleQuickSearch = (q: string) => {
    setQuery(q);
    setTimeout(() => {
      document.getElementById('search-form')?.dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true })
      );
    }, 0);
  };

  const exampleQueries = [
    'patent infringement cases involving machine learning',
    'SEC 10-K filings for Tesla 2024',
    'federal regulations on cryptocurrency',
    'PTAB inter partes review statistics',
    'recent Supreme Court patent decisions',
  ];

  return (
    <div className="p-6 lg:p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-slate-900 mb-2">
          Legal Research Assistant
        </h1>
        <p className="text-slate-600">
          Search across patents, SEC filings, court records, academic papers, and more.
        </p>
      </div>

      {/* Search Form */}
      <form id="search-form" onSubmit={handleSearch} className="mb-8">
        <div className="card">
          {/* Main Search Input */}
          <div className="relative">
            <Search
              className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
              size={20}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Enter your research query..."
              className="w-full pl-12 pr-4 py-4 text-lg border border-slate-200 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-200 outline-none transition-all"
              disabled={researchMutation.isPending}
            />
            {researchMutation.isPending && (
              <Loader2
                className="absolute right-4 top-1/2 -translate-y-1/2 text-blue-500 animate-spin"
                size={20}
              />
            )}
          </div>

          {/* Source Selector */}
          <div className="mt-4">
            <SourceSelector
              selected={selectedSources}
              onChange={setSelectedSources}
            />
          </div>

          {/* Advanced Options Toggle */}
          <button
            type="button"
            onClick={() => setShowAdvanced(!showAdvanced)}
            className="mt-4 flex items-center gap-2 text-sm text-slate-600 hover:text-slate-800"
          >
            <Filter size={16} />
            <span>Advanced Options</span>
            {showAdvanced ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          {/* Advanced Options */}
          {showAdvanced && (
            <div className="mt-4 p-4 bg-slate-50 rounded-lg border border-slate-200 animate-fadeIn">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Max Results per Source
                  </label>
                  <input
                    type="number"
                    value={maxResults}
                    onChange={(e) => setMaxResults(parseInt(e.target.value) || 50)}
                    min={1}
                    max={200}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:border-blue-500 focus:ring-1 focus:ring-blue-200 outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Search Button */}
          <div className="mt-6 flex items-center gap-4">
            <button
              type="submit"
              disabled={!query.trim() || researchMutation.isPending}
              className="btn-primary flex items-center gap-2"
            >
              {researchMutation.isPending ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  <span>Searching...</span>
                </>
              ) : (
                <>
                  <Sparkles size={18} />
                  <span>Search All Sources</span>
                </>
              )}
            </button>

            {selectedSources.length > 0 && (
              <span className="text-sm text-slate-500">
                Searching {selectedSources.length} source
                {selectedSources.length !== 1 ? 's' : ''}
              </span>
            )}
          </div>
        </div>
      </form>

      {/* Example Queries (show when no results) */}
      {!results && !researchMutation.isPending && (
        <div className="mb-8">
          <h3 className="text-sm font-medium text-slate-700 mb-3">
            Example Queries
          </h3>
          <div className="flex flex-wrap gap-2">
            {exampleQueries.map((q, i) => (
              <button
                key={i}
                onClick={() => handleQuickSearch(q)}
                className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-full hover:border-blue-400 hover:text-blue-600 transition-colors"
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Recent Searches */}
      {searchHistory.length > 0 && !results && (
        <div className="mb-8">
          <h3 className="text-sm font-medium text-slate-700 mb-3 flex items-center gap-2">
            <Clock size={14} />
            Recent Searches
          </h3>
          <div className="flex flex-wrap gap-2">
            {searchHistory.map((q, i) => (
              <button
                key={i}
                onClick={() => handleQuickSearch(q)}
                className="px-3 py-1.5 text-sm bg-slate-100 text-slate-600 rounded-full hover:bg-slate-200 transition-colors"
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Error State */}
      {researchMutation.isError && (
        <div className="mb-8 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700">
          <strong>Error:</strong> {researchMutation.error.message}
        </div>
      )}

      {/* Results */}
      {results && <ResultsDisplay results={results} />}
    </div>
  );
}
