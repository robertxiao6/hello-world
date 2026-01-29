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
  CheckCircle,
  XCircle,
  AlertTriangle,
  RefreshCw,
  Loader2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useHealthStatus, useAgentStatus, useConnectServers, useInitializeAgent } from '../hooks/useApi';
import { SERVER_INFO } from '../types';
import type { DataSource, HealthStatus } from '../types';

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

export function HealthDashboard() {
  const { data: health, isLoading: healthLoading, refetch: refetchHealth } = useHealthStatus();
  const { data: status, isLoading: statusLoading, refetch: refetchStatus } = useAgentStatus();
  const connectMutation = useConnectServers();
  const initMutation = useInitializeAgent();

  const handleRefresh = () => {
    refetchHealth();
    refetchStatus();
  };

  const handleReconnect = async () => {
    try {
      await connectMutation.mutateAsync();
      handleRefresh();
    } catch (error) {
      console.error('Reconnect failed:', error);
    }
  };

  const handleInitialize = async () => {
    try {
      await initMutation.mutateAsync();
      handleRefresh();
    } catch (error) {
      console.error('Initialize failed:', error);
    }
  };

  const isLoading = healthLoading || statusLoading;
  const isOperationPending = connectMutation.isPending || initMutation.isPending;

  return (
    <div className="p-6 lg:p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 mb-2">System Health</h1>
          <p className="text-slate-600">
            Monitor the status of all 9 MCP servers in your legal research stack.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={handleRefresh}
            disabled={isLoading}
            className="btn-secondary flex items-center gap-2"
          >
            <RefreshCw size={16} className={isLoading ? 'animate-spin' : ''} />
            Refresh
          </button>
          <button
            onClick={handleReconnect}
            disabled={isOperationPending}
            className="btn-primary flex items-center gap-2"
          >
            {connectMutation.isPending ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Wifi size={16} />
            )}
            Reconnect All
          </button>
        </div>
      </div>

      {/* Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        <OverviewCard
          title="Total Servers"
          value={status?.servers.total ?? 9}
          icon={<Wifi className="text-blue-500" />}
          color="blue"
        />
        <OverviewCard
          title="Connected"
          value={status?.servers.connected ?? 0}
          icon={<CheckCircle className="text-green-500" />}
          color="green"
        />
        <OverviewCard
          title="Errors"
          value={status?.servers.error ?? 0}
          icon={<XCircle className="text-red-500" />}
          color="red"
        />
        <OverviewCard
          title="Status"
          value={status?.initialized ? 'Ready' : 'Initializing'}
          icon={
            status?.initialized ? (
              <CheckCircle className="text-green-500" />
            ) : (
              <Loader2 className="text-yellow-500 animate-spin" />
            )
          }
          color={status?.initialized ? 'green' : 'yellow'}
        />
      </div>

      {/* Initialize Button (if not initialized) */}
      {status && !status.initialized && (
        <div className="card mb-8 bg-yellow-50 border-yellow-200">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <AlertTriangle className="text-yellow-600" size={24} />
              <div>
                <h3 className="font-semibold text-yellow-800">Agent Not Initialized</h3>
                <p className="text-sm text-yellow-700">
                  Click the button to initialize the legal research agent and connect to all servers.
                </p>
              </div>
            </div>
            <button
              onClick={handleInitialize}
              disabled={isOperationPending}
              className="btn-primary bg-yellow-600 hover:bg-yellow-700"
            >
              {initMutation.isPending ? (
                <Loader2 size={16} className="animate-spin mr-2" />
              ) : null}
              Initialize Agent
            </button>
          </div>
        </div>
      )}

      {/* Server Status Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {Object.entries(SERVER_INFO).map(([key, info]) => {
          const serverHealth = health?.[key as DataSource];
          return (
            <ServerCard
              key={key}
              source={key as DataSource}
              info={info}
              health={serverHealth}
              isLoading={isLoading}
            />
          );
        })}
      </div>

      {/* Error Messages */}
      {(connectMutation.isError || initMutation.isError) && (
        <div className="mt-8 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700">
          <strong>Error:</strong>{' '}
          {connectMutation.error?.message || initMutation.error?.message}
        </div>
      )}
    </div>
  );
}

interface OverviewCardProps {
  title: string;
  value: number | string;
  icon: React.ReactNode;
  color: 'blue' | 'green' | 'red' | 'yellow';
}

function OverviewCard({ title, value, icon, color }: OverviewCardProps) {
  const colorClasses = {
    blue: 'bg-blue-50 border-blue-100',
    green: 'bg-green-50 border-green-100',
    red: 'bg-red-50 border-red-100',
    yellow: 'bg-yellow-50 border-yellow-100',
  };

  return (
    <div className={`card ${colorClasses[color]} border`}>
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-slate-600">{title}</p>
          <p className="text-2xl font-bold text-slate-900">{value}</p>
        </div>
        {icon}
      </div>
    </div>
  );
}

interface ServerCardProps {
  source: DataSource;
  info: (typeof SERVER_INFO)[DataSource];
  health?: HealthStatus;
  isLoading: boolean;
}

function ServerCard({ source, info, health, isLoading }: ServerCardProps) {
  const Icon = iconMap[info.icon as keyof typeof iconMap] || FileText;

  const getStatusIcon = () => {
    if (isLoading) {
      return <Loader2 size={20} className="text-slate-400 animate-spin" />;
    }
    if (!health) {
      return <WifiOff size={20} className="text-slate-400" />;
    }
    switch (health.status) {
      case 'healthy':
        return <CheckCircle size={20} className="text-green-500" />;
      case 'degraded':
        return <AlertTriangle size={20} className="text-yellow-500" />;
      case 'unhealthy':
        return <XCircle size={20} className="text-red-500" />;
      default:
        return <AlertTriangle size={20} className="text-slate-400" />;
    }
  };

  const getStatusBadge = () => {
    if (!health) return <span className="badge badge-gray">Unknown</span>;
    switch (health.status) {
      case 'healthy':
        return <span className="badge badge-green">Healthy</span>;
      case 'degraded':
        return <span className="badge badge-yellow">Degraded</span>;
      case 'unhealthy':
        return <span className="badge badge-red">Unhealthy</span>;
      default:
        return <span className="badge badge-gray">Unknown</span>;
    }
  };

  return (
    <div className="card hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center gap-3">
          <div
            className="w-12 h-12 rounded-xl flex items-center justify-center"
            style={{ backgroundColor: `${info.color}15` }}
          >
            <Icon size={24} style={{ color: info.color }} />
          </div>
          <div>
            <h3 className="font-semibold text-slate-800">{info.displayName}</h3>
            <p className="text-xs text-slate-500">{source}</p>
          </div>
        </div>
        {getStatusIcon()}
      </div>

      <p className="text-sm text-slate-600 mb-4 line-clamp-2">{info.description}</p>

      <div className="flex items-center justify-between pt-3 border-t border-slate-100">
        {getStatusBadge()}
        {health?.responseTime && (
          <span className="text-xs text-slate-500">{health.responseTime}ms</span>
        )}
      </div>

      {health?.error && (
        <div className="mt-3 p-2 bg-red-50 rounded text-xs text-red-600">
          {health.error}
        </div>
      )}

      {health?.lastCheck && (
        <div className="mt-2 text-xs text-slate-400">
          Last checked: {new Date(health.lastCheck).toLocaleTimeString()}
        </div>
      )}
    </div>
  );
}
