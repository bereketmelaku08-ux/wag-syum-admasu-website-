import { useCallback, useEffect, useState } from 'react';
import { AdminView } from './components/AdminView';
import { DownloadView } from './components/DownloadView';
import { Header } from './components/Header';
import { HomeView } from './components/HomeView';
import type { ActiveView, ApkItem } from './types';

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [publicApps, setPublicApps] = useState<ApkItem[]>([]);
  const [loadingApps, setLoadingApps] = useState(true);
  const [appsError, setAppsError] = useState<string | null>(null);

  // Admin auth token stored strictly in React memory (never localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminUser, setAdminUser] = useState<string | null>(null);

  const fetchPublicApps = useCallback(async () => {
    setLoadingApps(true);
    setAppsError(null);
    try {
      const res = await fetch('/api/apps');
      if (!res.ok) {
        throw new Error('የአፕሊኬሽኖችን መረጃ ማምጣት አልተቻለም።');
      }
      const data = (await res.json()) as { apps: ApkItem[] };
      setPublicApps(data.apps);
    } catch (err) {
      setAppsError(err instanceof Error ? err.message : 'ስህተት ተፈጥሯል።');
    } finally {
      setLoadingApps(false);
    }
  }, []);

  useEffect(() => {
    void fetchPublicApps();
  }, [fetchPublicApps]);

  function handleNavigate(view: ActiveView) {
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleScrollToGuide() {
    setActiveView('download');
    window.setTimeout(() => {
      const el = document.getElementById('install-guide');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
      }
    }, 60);
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F8F7F4] text-[#16181D]">
      <Header
        activeView={activeView}
        onNavigate={handleNavigate}
        onScrollToGuide={handleScrollToGuide}
        adminUser={adminUser}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        {activeView === 'home' && (
          <HomeView
            publishedCount={publicApps.length}
            loadingApps={loadingApps}
            onNavigate={handleNavigate}
          />
        )}

        {activeView === 'download' && (
          <DownloadView
            apps={publicApps}
            loading={loadingApps}
            error={appsError}
            onRetry={() => void fetchPublicApps()}
            onBack={() => handleNavigate('home')}
            onDownloaded={() => void fetchPublicApps()}
          />
        )}

        {activeView === 'admin' && (
          <AdminView
            token={adminToken}
            adminUser={adminUser}
            onLoginSuccess={(token, user) => {
              setAdminToken(token);
              setAdminUser(user);
            }}
            onLogout={() => {
              setAdminToken(null);
              setAdminUser(null);
            }}
            onBack={() => handleNavigate('home')}
            onPublicCatalogChanged={() => void fetchPublicApps()}
            onOpenDownloadPage={() => handleNavigate('download')}
          />
        )}
      </main>

      <footer className="border-t border-[#E5E2DC] bg-[#F8F7F4]">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-2 px-4 py-6 text-xs text-[#5C616E] sm:flex-row sm:items-center sm:px-6">
          <p>ዋግ ስዩም 2ደረጃ ትምህርት ቤት · ይፋዊ የኤፒኬ (APK) ማውረጃ</p>
          <p>ለአንድሮይድ ስልኮች የተዘጋጀ</p>
        </div>
      </footer>
    </div>
  );
}
