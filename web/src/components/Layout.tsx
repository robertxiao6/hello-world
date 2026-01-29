import type { ReactNode } from 'react';
import {
  Scale,
  Activity,
  Settings,
  Menu,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useAgentStatus } from '../hooks/useApi';

interface LayoutProps {
  children: ReactNode;
  currentPage: 'search' | 'health' | 'settings';
  onNavigate: (page: 'search' | 'health' | 'settings') => void;
}

export function Layout({ children, currentPage, onNavigate }: LayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { data: status } = useAgentStatus();

  const navItems = [
    { id: 'search' as const, label: 'Research', icon: Scale },
    { id: 'health' as const, label: 'System Health', icon: Activity },
    { id: 'settings' as const, label: 'Settings', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Mobile Header */}
      <div className="lg:hidden fixed top-0 left-0 right-0 h-16 bg-white border-b border-slate-200 z-50 flex items-center px-4">
        <button
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="p-2 rounded-lg hover:bg-slate-100"
        >
          {sidebarOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
        <div className="ml-4 flex items-center gap-2">
          <Scale className="text-blue-600" size={24} />
          <span className="font-semibold text-lg">Legal Research Agent</span>
        </div>
      </div>

      {/* Sidebar */}
      <aside
        className={`fixed top-0 left-0 h-full w-64 bg-slate-900 text-white z-40 transform transition-transform duration-200 lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Logo */}
        <div className="h-16 flex items-center px-6 border-b border-slate-700">
          <Scale className="text-blue-400" size={28} />
          <div className="ml-3">
            <div className="font-semibold text-lg">Legal Research</div>
            <div className="text-xs text-slate-400">AI-Powered Agent</div>
          </div>
        </div>

        {/* Status Indicator */}
        <div className="px-4 py-3 border-b border-slate-700">
          <div className="flex items-center gap-2 text-sm">
            <div
              className={`w-2 h-2 rounded-full ${
                status?.initialized ? 'bg-green-400' : 'bg-yellow-400'
              }`}
            />
            <span className="text-slate-300">
              {status?.initialized ? 'Connected' : 'Initializing...'}
            </span>
          </div>
          {status && (
            <div className="mt-1 text-xs text-slate-400">
              {status.servers.connected}/{status.servers.total} servers online
            </div>
          )}
        </div>

        {/* Navigation */}
        <nav className="p-4">
          <ul className="space-y-1">
            {navItems.map((item) => (
              <li key={item.id}>
                <button
                  onClick={() => {
                    onNavigate(item.id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                    currentPage === item.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <item.icon size={20} />
                  <span>{item.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        {/* Footer */}
        <div className="absolute bottom-0 left-0 right-0 p-4 border-t border-slate-700">
          <div className="text-xs text-slate-500 text-center">
            9-Server MCP Stack
            <br />
            v1.0.0
          </div>
        </div>
      </aside>

      {/* Overlay for mobile */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Main Content */}
      <main className="lg:ml-64 min-h-screen pt-16 lg:pt-0">
        {children}
      </main>
    </div>
  );
}
