import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Layout } from './components/Layout';
import { SearchInterface } from './components/SearchInterface';
import { HealthDashboard } from './components/HealthDashboard';
import { SettingsPage } from './components/SettingsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      staleTime: 30000,
      refetchOnWindowFocus: false,
    },
  },
});

type Page = 'search' | 'health' | 'settings';

function AppContent() {
  const [currentPage, setCurrentPage] = useState<Page>('search');

  const renderPage = () => {
    switch (currentPage) {
      case 'search':
        return <SearchInterface />;
      case 'health':
        return <HealthDashboard />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <SearchInterface />;
    }
  };

  return (
    <Layout currentPage={currentPage} onNavigate={setCurrentPage}>
      {renderPage()}
    </Layout>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AppContent />
    </QueryClientProvider>
  );
}

export default App;
