import { useState } from 'react';
import {
  Settings,
  Download,
  Plus,
  Tag,
  Clock,
  FileJson,
  FileText,
  Loader2,
  CheckCircle,
} from 'lucide-react';
import { useSession, useCreateSession, useExportSession } from '../hooks/useApi';

export function SettingsPage() {
  const { data: session, isLoading: sessionLoading } = useSession();
  const createSessionMutation = useCreateSession();
  const exportSessionMutation = useExportSession();

  const [newSessionName, setNewSessionName] = useState('');
  const [newSessionTags, setNewSessionTags] = useState('');
  const [exportFormat, setExportFormat] = useState<'json' | 'markdown'>('json');

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSessionName.trim()) return;

    try {
      const tags = newSessionTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      await createSessionMutation.mutateAsync({ name: newSessionName, tags });
      setNewSessionName('');
      setNewSessionTags('');
    } catch (error) {
      console.error('Failed to create session:', error);
    }
  };

  const handleExport = async () => {
    try {
      const content = await exportSessionMutation.mutateAsync(exportFormat);
      // Create download
      const blob = new Blob([content], {
        type: exportFormat === 'json' ? 'application/json' : 'text/markdown',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `research-session.${exportFormat === 'json' ? 'json' : 'md'}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Export failed:', error);
    }
  };

  return (
    <div className="p-6 lg:p-8 max-w-4xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-slate-900 mb-2 flex items-center gap-3">
          <Settings className="text-slate-600" />
          Settings
        </h1>
        <p className="text-slate-600">
          Manage your research sessions and application preferences.
        </p>
      </div>

      {/* Current Session */}
      <section className="card mb-6">
        <h2 className="text-lg font-semibold text-slate-800 mb-4 flex items-center gap-2">
          <Clock size={20} />
          Current Session
        </h2>

        {sessionLoading ? (
          <div className="flex items-center gap-2 text-slate-500">
            <Loader2 size={16} className="animate-spin" />
            Loading session...
          </div>
        ) : session ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-sm text-slate-500">Session Name</label>
                <p className="font-medium text-slate-800">{session.name}</p>
              </div>
              <div>
                <label className="text-sm text-slate-500">Session ID</label>
                <p className="font-mono text-sm text-slate-600">{session.id}</p>
              </div>
              <div>
                <label className="text-sm text-slate-500">Created</label>
                <p className="text-slate-800">
                  {new Date(session.createdAt).toLocaleString()}
                </p>
              </div>
              <div>
                <label className="text-sm text-slate-500">Total Queries</label>
                <p className="text-slate-800">{session.queryCount}</p>
              </div>
            </div>

            {session.tags && session.tags.length > 0 && (
              <div>
                <label className="text-sm text-slate-500 mb-2 block">Tags</label>
                <div className="flex flex-wrap gap-2">
                  {session.tags.map((tag, i) => (
                    <span key={i} className="badge badge-blue">
                      <Tag size={12} className="mr-1" />
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="text-slate-500 py-4 text-center">
            No active session. Create one below to start tracking your research.
          </div>
        )}
      </section>

      {/* Create New Session */}
      <section className="card mb-6">
        <h2 className="text-lg font-semibold text-slate-800 mb-4 flex items-center gap-2">
          <Plus size={20} />
          Create New Session
        </h2>

        <form onSubmit={handleCreateSession} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Session Name *
            </label>
            <input
              type="text"
              value={newSessionName}
              onChange={(e) => setNewSessionName(e.target.value)}
              placeholder="e.g., Patent Infringement Research"
              className="input"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Tags (comma-separated)
            </label>
            <input
              type="text"
              value={newSessionTags}
              onChange={(e) => setNewSessionTags(e.target.value)}
              placeholder="e.g., patents, litigation, AI"
              className="input"
            />
          </div>

          <button
            type="submit"
            disabled={!newSessionName.trim() || createSessionMutation.isPending}
            className="btn-primary flex items-center gap-2"
          >
            {createSessionMutation.isPending ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Plus size={16} />
            )}
            Create Session
          </button>

          {createSessionMutation.isSuccess && (
            <div className="flex items-center gap-2 text-green-600">
              <CheckCircle size={16} />
              Session created successfully!
            </div>
          )}

          {createSessionMutation.isError && (
            <div className="text-red-600">
              Error: {createSessionMutation.error.message}
            </div>
          )}
        </form>
      </section>

      {/* Export Session */}
      <section className="card mb-6">
        <h2 className="text-lg font-semibold text-slate-800 mb-4 flex items-center gap-2">
          <Download size={20} />
          Export Session
        </h2>

        <p className="text-sm text-slate-600 mb-4">
          Export your current research session including all queries, results, and context.
        </p>

        <div className="flex items-center gap-4">
          <div className="flex gap-2">
            <button
              onClick={() => setExportFormat('json')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg border-2 transition-colors ${
                exportFormat === 'json'
                  ? 'border-blue-500 bg-blue-50 text-blue-700'
                  : 'border-slate-200 text-slate-600 hover:border-slate-300'
              }`}
            >
              <FileJson size={18} />
              JSON
            </button>
            <button
              onClick={() => setExportFormat('markdown')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg border-2 transition-colors ${
                exportFormat === 'markdown'
                  ? 'border-blue-500 bg-blue-50 text-blue-700'
                  : 'border-slate-200 text-slate-600 hover:border-slate-300'
              }`}
            >
              <FileText size={18} />
              Markdown
            </button>
          </div>

          <button
            onClick={handleExport}
            disabled={!session || exportSessionMutation.isPending}
            className="btn-primary flex items-center gap-2"
          >
            {exportSessionMutation.isPending ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Download size={16} />
            )}
            Export
          </button>
        </div>

        {exportSessionMutation.isError && (
          <div className="mt-4 text-red-600">
            Error: {exportSessionMutation.error.message}
          </div>
        )}
      </section>

      {/* About */}
      <section className="card">
        <h2 className="text-lg font-semibold text-slate-800 mb-4">About</h2>
        <div className="space-y-3 text-sm text-slate-600">
          <p>
            <strong>Legal Research Agent</strong> is an AI-powered tool that searches across
            9 specialized MCP servers to provide comprehensive legal research capabilities.
          </p>
          <div className="grid grid-cols-2 gap-4 pt-3 border-t border-slate-100">
            <div>
              <span className="text-slate-500">Version:</span>{' '}
              <span className="font-medium">1.0.0</span>
            </div>
            <div>
              <span className="text-slate-500">MCP Servers:</span>{' '}
              <span className="font-medium">9</span>
            </div>
          </div>
          <div className="pt-3 border-t border-slate-100">
            <h4 className="font-medium text-slate-700 mb-2">Data Sources:</h4>
            <ul className="grid grid-cols-2 md:grid-cols-3 gap-1">
              <li>USPTO Patents</li>
              <li>Lens.org Global Patents</li>
              <li>SEC EDGAR</li>
              <li>CourtListener</li>
              <li>OpenAlex Academic</li>
              <li>Federal Register</li>
              <li>Congress.gov</li>
              <li>Microsoft 365</li>
              <li>Research Context</li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
