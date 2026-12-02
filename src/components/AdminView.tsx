import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  FileArchive,
  LogOut,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ApkItem } from '../types';
import { formatBytes, formatShortDate } from '../utils/format';

interface AdminViewProps {
  token: string | null;
  adminUser: string | null;
  onLoginSuccess: (token: string, username: string) => void;
  onLogout: () => void;
  onBack: () => void;
  onPublicCatalogChanged: () => void;
  onOpenDownloadPage: () => void;
}

type UploadPhase = 'idle' | 'selected' | 'uploading' | 'ready_to_publish' | 'published';

export function AdminView({
  token,
  adminUser,
  onLoginSuccess,
  onLogout,
  onBack,
  onPublicCatalogChanged,
  onOpenDownloadPage,
}: AdminViewProps) {
  // Login state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Admin apps list
  const [adminApps, setAdminApps] = useState<ApkItem[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyAppId, setBusyAppId] = useState<string | null>(null);

  // Upload & 1%->100% -> Publish flow state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadPhase, setUploadPhase] = useState<UploadPhase>('idle');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [appName, setAppName] = useState('');
  const [version, setVersion] = useState('1.0');
  const [description, setDescription] = useState('');
  const [uploadPercent, setUploadPercent] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [stagedApp, setStagedApp] = useState<ApkItem | null>(null);
  const [publishingStaged, setPublishingStaged] = useState(false);

  const fetchAdminApps = useCallback(async () => {
    if (!token) return;
    setLoadingList(true);
    setActionError(null);
    try {
      const res = await fetch('/api/admin/apps', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      if (!res.ok) {
        throw new Error('የአፕሊኬሽኖችን ዝርዝር ማምጣት አልተቻለም።');
      }
      const data = (await res.json()) as { apps: ApkItem[] };
      setAdminApps(data.apps);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'ስህተት ተፈጥሯል።');
    } finally {
      setLoadingList(false);
    }
  }, [token, onLogout]);

  useEffect(() => {
    if (token) {
      void fetchAdminApps();
    }
  }, [token, fetchAdminApps]);

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setLoginError(null);
    setLoginLoading(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = (await res.json()) as { token?: string; username?: string; error?: string };
      if (!res.ok || !data.token || !data.username) {
        setLoginError(data.error || 'ዩዘርኔም ወይም ፓስዎርድ ትክክል አይደለም።');
        return;
      }
      setPassword('');
      onLoginSuccess(data.token, data.username);
    } catch {
      setLoginError('ከሰርቨር ጋር መገናኘት አልተቻለም። እባክዎ እንደገና ይሞክሩ።');
    } finally {
      setLoginLoading(false);
    }
  }

  function handleOpenFilePicker() {
    setUploadError(null);
    fileInputRef.current?.click();
  }

  function handleFileSelected(file: File | undefined) {
    setUploadError(null);
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.apk')) {
      setUploadError('እባክዎ ትክክለኛ የ .apk ፋይል ብቻ ከስልክዎ ይምረጡ።');
      return;
    }
    setSelectedFile(file);
    setAppName(file.name.replace(/\.apk$/i, ''));
    setVersion('1.0');
    setDescription('');
    setUploadPercent(0);
    setStagedApp(null);
    setUploadPhase('selected');
  }

  function resetUploadFlow() {
    setSelectedFile(null);
    setAppName('');
    setVersion('1.0');
    setDescription('');
    setUploadPercent(0);
    setUploadError(null);
    setStagedApp(null);
    setUploadPhase('idle');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  async function handleStartUpload() {
    if (!selectedFile || !token) return;
    setUploadError(null);
    setUploadPhase('uploading');
    setUploadPercent(1);

    const resolvedAppName = appName.trim() || selectedFile.name.replace(/\.apk$/i, '');
    const resolvedVersion = version.trim() || '1.0';
    const resolvedDescription = description.trim();

    try {
      const initRes = await fetch('/api/admin/upload-init', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          originalFileName: selectedFile.name,
          sizeBytes: selectedFile.size,
        }),
      });

      if (initRes.status === 401) {
        onLogout();
        throw new Error('የመግቢያ ጊዜው አልፏል። እባክዎ እንደገና ይግቡ።');
      }

      const initData = (await initRes.json()) as {
        mode?: 'direct' | 'local';
        uploadUrl?: string;
        storedFileName?: string;
        error?: string;
      };

      if (!initRes.ok || !initData.mode) {
        throw new Error(initData.error || 'ፋይሉን መጫን አልተቻለም።');
      }

      let uploadedApp: ApkItem;

      if (initData.mode === 'direct' && initData.uploadUrl && initData.storedFileName) {
        const directUploadUrl = initData.uploadUrl;
        const storedFileName = initData.storedFileName;

        await new Promise<void>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          let realUploadFinished = false;
          let realPercent = 1;
          let displayedPercent = 1;
          let uploadErr: string | null = null;

          const ticker = window.setInterval(() => {
            if (uploadErr) {
              window.clearInterval(ticker);
              reject(new Error(uploadErr));
              return;
            }
            const target = realUploadFinished ? 100 : Math.max(realPercent, displayedPercent);
            if (displayedPercent < target) {
              const step = realUploadFinished ? Math.max(3, Math.ceil((100 - displayedPercent) / 5)) : 2;
              displayedPercent = Math.min(target, displayedPercent + step);
              setUploadPercent(displayedPercent);
            }
            if (realUploadFinished && displayedPercent >= 100) {
              window.clearInterval(ticker);
              resolve();
            }
          }, 35);

          xhr.upload.onprogress = (event) => {
            if (event.lengthComputable && event.total > 0) {
              const pct = Math.max(1, Math.min(99, Math.round((event.loaded / event.total) * 99)));
              realPercent = pct;
              if (pct > displayedPercent) {
                displayedPercent = pct;
                setUploadPercent(pct);
              }
            }
          };

          xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
              realUploadFinished = true;
            } else if (xhr.status === 413) {
              uploadErr = 'የፋይሉ መጠን ከ50 MB በላይ ስለሆነ በነጻው የማስቀመጫ እቅድ አልተቀበለውም።';
            } else {
              uploadErr = `ፋይሉን መጫን አልተቻለም (${xhr.status})።`;
            }
          };

          xhr.onerror = () => {
            uploadErr = 'በመጫን ላይ የኔትወርክ ችግር ተፈጥሯል።';
          };

          xhr.open('PUT', directUploadUrl, true);
          xhr.setRequestHeader('x-upsert', 'true');
          xhr.setRequestHeader('Content-Type', 'application/vnd.android.package-archive');
          xhr.send(selectedFile);
        });

        const saveRes = await fetch('/api/admin/apps', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            appName: resolvedAppName,
            originalFileName: selectedFile.name,
            storedFileName,
            version: resolvedVersion,
            description: resolvedDescription,
            sizeBytes: selectedFile.size,
          }),
        });

        const saveData = (await saveRes.json()) as { app?: ApkItem; error?: string };
        if (!saveRes.ok || !saveData.app) {
          throw new Error(saveData.error || 'የአፕሊኬሽኑን መረጃ ማስቀመጥ አልተቻለም።');
        }
        uploadedApp = saveData.app;
      } else {
        const formData = new FormData();
        formData.append('apk', selectedFile);
        formData.append('appName', resolvedAppName);
        formData.append('version', resolvedVersion);
        formData.append('description', resolvedDescription);

        uploadedApp = await new Promise<ApkItem>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          let realUploadFinished = false;
          let realPercent = 1;
          let displayedPercent = 1;
          let serverResult: ApkItem | null = null;
          let serverErr: string | null = null;

          const ticker = window.setInterval(() => {
            if (serverErr) {
              window.clearInterval(ticker);
              reject(new Error(serverErr));
              return;
            }
            const target = realUploadFinished ? 100 : Math.max(realPercent, displayedPercent);
            if (displayedPercent < target) {
              const step = realUploadFinished ? Math.max(3, Math.ceil((100 - displayedPercent) / 5)) : 2;
              displayedPercent = Math.min(target, displayedPercent + step);
              setUploadPercent(displayedPercent);
            }
            if (realUploadFinished && displayedPercent >= 100 && serverResult) {
              window.clearInterval(ticker);
              resolve(serverResult);
            }
          }, 35);

          xhr.upload.onprogress = (event) => {
            if (event.lengthComputable && event.total > 0) {
              const pct = Math.max(1, Math.min(99, Math.round((event.loaded / event.total) * 99)));
              realPercent = pct;
              if (pct > displayedPercent) {
                displayedPercent = pct;
                setUploadPercent(pct);
              }
            }
          };

          xhr.onload = () => {
            if (xhr.status === 401) {
              serverErr = 'የመግቢያ ጊዜው አልፏል። እባክዎ እንደገና ይግቡ።';
              onLogout();
              return;
            }
            try {
              const json = JSON.parse(xhr.responseText) as { app?: ApkItem; error?: string };
              if (xhr.status >= 200 && xhr.status < 300 && json.app) {
                serverResult = json.app;
                realUploadFinished = true;
              } else {
                serverErr = json.error || 'ፋይሉን መጫን አልተቻለም።';
              }
            } catch {
              serverErr = 'የሰርቨር ምላሽ ትክክል አይደለም።';
            }
          };

          xhr.onerror = () => {
            serverErr = 'በመጫን ላይ የኔትወርክ ችግር ተፈጥሯል።';
          };

          xhr.open('POST', '/api/admin/upload');
          xhr.setRequestHeader('Authorization', `Bearer ${token}`);
          xhr.send(formData);
        });
      }

      setStagedApp(uploadedApp);
      setUploadPhase('ready_to_publish');
      await fetchAdminApps();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'ፋይሉን መጫን አልተቻለም።');
      setUploadPhase('selected');
    }
  }

  async function handlePublishStaged() {
    if (!stagedApp || !token) return;
    setPublishingStaged(true);
    setUploadError(null);
    try {
      const res = await fetch(`/api/admin/apps/${encodeURIComponent(stagedApp.id)}/publish`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      const data = (await res.json()) as { app?: ApkItem; error?: string };
      if (!res.ok || !data.app) {
        throw new Error(data.error || 'መልቀቅ አልተቻለም።');
      }
      setStagedApp(data.app);
      setUploadPhase('published');
      await fetchAdminApps();
      onPublicCatalogChanged();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'መልቀቅ አልተቻለም።');
    } finally {
      setPublishingStaged(false);
    }
  }

  async function handleTogglePublish(app: ApkItem) {
    if (!token) return;
    setBusyAppId(app.id);
    setActionError(null);
    const endpoint = app.published
      ? `/api/admin/apps/${encodeURIComponent(app.id)}/unpublish`
      : `/api/admin/apps/${encodeURIComponent(app.id)}/publish`;
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      if (!res.ok) {
        throw new Error('ሁኔታውን መቀየር አልተቻለም።');
      }
      await fetchAdminApps();
      onPublicCatalogChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'ስህተት ተፈጥሯል።');
    } finally {
      setBusyAppId(null);
    }
  }

  async function handleDeleteApp(appId: string) {
    if (!token) return;
    setBusyAppId(appId);
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/apps/${encodeURIComponent(appId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      if (!res.ok) {
        throw new Error('አፕሊኬሽኑን መሰረዝ አልተቻለም።');
      }
      setConfirmDeleteId(null);
      await fetchAdminApps();
      onPublicCatalogChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'ስህተት ተፈጥሯል።');
    } finally {
      setBusyAppId(null);
    }
  }

  // Unauthenticated view: Admin Login Form
  if (!token) {
    return (
      <div className="space-y-8">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-[#E5E2DC] bg-white px-4 py-2 text-sm font-medium text-[#16181D] transition-colors hover:border-[#14532D] hover:text-[#14532D]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>ወደ መነሻ ተመለስ</span>
          </button>
        </div>

        <div className="mx-auto max-w-md rounded-2xl border border-[#E5E2DC] bg-white p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#16181D] text-white">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#16181D]">የአድሚን መግቢያ</h1>
              <p className="text-xs text-[#5C616E]">
                ለተፈቀደለት የትምህርት ቤቱ አድሚን ብቻ
              </p>
            </div>
          </div>

          <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="admin-username" className="block text-sm font-medium text-[#16181D]">
                ዩዘርኔም (Username)
              </label>
              <input
                id="admin-username"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="ዩዘርኔም ያስገቡ"
                className="h-12 w-full rounded-xl border border-[#D6D2C9] bg-[#F8F7F4] px-4 text-sm text-[#16181D] outline-none transition-colors focus:border-[#14532D] focus:bg-white"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="admin-password" className="block text-sm font-medium text-[#16181D]">
                ፓስዎርድ (Password)
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="ፓስዎርድ ያስገቡ"
                  className="h-12 w-full rounded-xl border border-[#D6D2C9] bg-[#F8F7F4] pl-4 pr-12 text-sm text-[#16181D] outline-none transition-colors focus:border-[#14532D] focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'ፓስዎርድ ደብቅ' : 'ፓስዎርድ አሳይ'}
                  className="absolute right-1 top-1 flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-[#5C616E] hover:text-[#16181D]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {loginError && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-900">
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={loginLoading}
              className="mt-2 inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center rounded-xl bg-[#14532D] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0F3F22] disabled:opacity-60"
            >
              {loginLoading ? 'በመግባት ላይ...' : 'ግባ'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Authenticated Admin Panel
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-[#E5E2DC] bg-white px-4 py-2 text-sm font-medium text-[#16181D] transition-colors hover:border-[#14532D] hover:text-[#14532D]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>ወደ መነሻ ተመለስ</span>
        </button>

        <div className="flex items-center gap-3">
          <span className="text-sm font-medium text-[#5C616E]">
            አድሚን: <strong className="text-[#16181D]">{adminUser}</strong>
          </span>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-[#E5E2DC] bg-white px-4 py-2 text-sm font-medium text-[#16181D] transition-colors hover:border-red-300 hover:text-red-700"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>ውጣ</span>
          </button>
        </div>
      </div>

      {/* Main Upload & Publish Card */}
      <section className="rounded-2xl border border-[#E5E2DC] bg-white p-6 sm:p-8">
        <input
          ref={fileInputRef}
          type="file"
          accept=".apk,application/vnd.android.package-archive,application/octet-stream"
          className="hidden"
          onChange={(e) => handleFileSelected(e.target.files?.[0])}
        />

        <div className="space-y-2">
          <h1 className="text-xl font-bold text-[#16181D] sm:text-2xl">
            ፋይል ኤፒኬ አፕሎድ ለማድረግ
          </h1>
          <p className="text-sm text-[#5C616E]">
            ከስልክዎ ኢንተርናል ስቶሬጅ ወይም ኮምፒውተር የ `.apk` ፋይል መርጠው አፕሎድ ያድርጉ፣ 100% ሲደርስ «ልቀቅ» ብለው ፖስት ያድርጉ።
          </p>
        </div>

        {uploadError && (
          <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-900">
            {uploadError}
          </div>
        )}

        {/* Phase 1: Idle -> Pick APK from Internal Storage */}
        {uploadPhase === 'idle' && (
          <div className="mt-6">
            <button
              type="button"
              onClick={handleOpenFilePicker}
              className="flex min-h-[160px] w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-[#CFCAC0] bg-[#F8F7F4] p-6 text-center transition-colors hover:border-[#14532D] hover:bg-[#14532D]/5"
            >
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#14532D] text-white">
                <Upload className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-base font-bold text-[#16181D] sm:text-lg">
                  ፋይል ኤፒኬ አፕሎድ ለማድረግ እዚህ ይንኩ
                </p>
                <p className="text-xs text-[#5C616E] sm:text-sm">
                  ወደ ስልክዎ ኢንተርናል ስቶሬጅ በመግባት `.apk` ፋይል ይምረጡ (እስከ 250 MB)
                </p>
              </div>
            </button>
          </div>
        )}

        {/* Phase 2: File Selected -> Edit metadata & tap Upload */}
        {uploadPhase === 'selected' && selectedFile && (
          <div className="mt-6 space-y-5 rounded-xl border border-[#E5E2DC] bg-[#F8F7F4] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E2DC] pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#14532D]/10 text-[#14532D]">
                  <FileArchive className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#16181D]">{selectedFile.name}</p>
                  <p className="text-xs text-[#5C616E] tabular-nums">
                    መጠን: {formatBytes(selectedFile.size)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleOpenFilePicker}
                className="min-h-[40px] cursor-pointer rounded-lg border border-[#D6D2C9] bg-white px-3 py-1.5 text-xs font-semibold text-[#16181D] hover:border-[#14532D]"
              >
                ፋይል ቀይር
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="apk-app-name" className="block text-xs font-semibold text-[#16181D]">
                  የአፕሊኬሽን ስም
                </label>
                <input
                  id="apk-app-name"
                  type="text"
                  value={appName}
                  onChange={(e) => setAppName(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#D6D2C9] bg-white px-3.5 text-sm text-[#16181D] outline-none focus:border-[#14532D]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="apk-version" className="block text-xs font-semibold text-[#16181D]">
                  ስሪት (Version)
                </label>
                <input
                  id="apk-version"
                  type="text"
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#D6D2C9] bg-white px-3.5 text-sm text-[#16181D] outline-none focus:border-[#14532D]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="apk-description" className="block text-xs font-semibold text-[#16181D]">
                አጭር መግለጫ (አማራጭ)
              </label>
              <input
                id="apk-description"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="ለምሳሌ፡ የዋግ ስዩም 2ደረጃ ትምህርት ቤት የተማሪዎች መተግበሪያ"
                className="h-11 w-full rounded-xl border border-[#D6D2C9] bg-white px-3.5 text-sm text-[#16181D] outline-none focus:border-[#14532D]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleStartUpload}
                className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#14532D] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0F3F22]"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>አፕሎድ</span>
              </button>
              <button
                type="button"
                onClick={resetUploadFlow}
                className="inline-flex min-h-[48px] cursor-pointer items-center justify-center rounded-xl border border-[#D6D2C9] bg-white px-5 py-3 text-sm font-medium text-[#5C616E] hover:text-[#16181D]"
              >
                ሰርዝ
              </button>
            </div>
          </div>
        )}

        {/* Phase 3: Uploading 1% -> 100% */}
        {uploadPhase === 'uploading' && selectedFile && (
          <div className="mt-6 space-y-4 rounded-xl border border-[#E5E2DC] bg-[#F8F7F4] p-6">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#16181D]">
                  {selectedFile.name} በመጫን ላይ...
                </p>
                <p className="text-xs text-[#5C616E]">
                  እባክዎ እስከ 100% እስኪቆጥር ይጠብቁ
                </p>
              </div>
              <span className="font-mono text-2xl font-bold text-[#14532D] tabular-nums">
                {uploadPercent}%
              </span>
            </div>

            <div
              role="progressbar"
              aria-valuenow={uploadPercent}
              aria-valuemin={1}
              aria-valuemax={100}
              className="h-3.5 w-full overflow-hidden rounded-full bg-[#E5E2DC]"
            >
              <div
                className="h-full rounded-full bg-[#14532D] transition-all duration-100"
                style={{ width: `${uploadPercent}%` }}
              />
            </div>
          </div>
        )}

        {/* Phase 4: 100% Complete -> "ልቀቅ" (Publish) */}
        {uploadPhase === 'ready_to_publish' && stagedApp && (
          <div className="mt-6 space-y-5 rounded-xl border border-[#14532D]/30 bg-[#14532D]/5 p-6">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#14532D]" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-base font-bold text-[#16181D] tabular-nums">
                  100% አፕሎድ ተጠናቋል!
                </p>
                <p className="text-sm text-[#4B505B]">
                  <strong>{stagedApp.appName}</strong> ({formatBytes(stagedApp.sizeBytes)}) ተዘጋጅቷል። ተማሪዎች እና ተጠቃሚዎች እንዲያወርዱት «ልቀቅ» የሚለውን ይጫኑ።
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={publishingStaged}
                onClick={handlePublishStaged}
                className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#14532D] px-8 py-3 text-base font-bold text-white transition-colors hover:bg-[#0F3F22] disabled:opacity-60"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>{publishingStaged ? 'በመልቀቅ ላይ...' : 'ልቀቅ'}</span>
              </button>

              <button
                type="button"
                onClick={resetUploadFlow}
                className="inline-flex min-h-[48px] cursor-pointer items-center justify-center rounded-xl border border-[#D6D2C9] bg-white px-5 py-3 text-sm font-medium text-[#16181D] hover:border-[#16181D]"
              >
                በኋላ እለቃለሁ
              </button>
            </div>
          </div>
        )}

        {/* Phase 5: Published Confirmation */}
        {uploadPhase === 'published' && stagedApp && (
          <div className="mt-6 space-y-5 rounded-xl border border-[#14532D]/30 bg-[#14532D]/5 p-6">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#14532D]" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-base font-bold text-[#16181D]">
                  አፕሊኬሽኑ በተሳካ ሁኔታ ተለቋል!
                </p>
                <p className="text-sm text-[#4B505B]">
                  አሁን ማንኛውም ሰው «አፕሊኬሽን ለማውረድ» የሚለውን ካርድ ሲከፍት <strong>{stagedApp.appName}</strong> ዳውንሎድ አድርጎ በስልኩ መጫን ይችላል።
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={resetUploadFlow}
                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#14532D] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0F3F22]"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>ሌላ ኤፒኬ ጫን</span>
              </button>
              <button
                type="button"
                onClick={onOpenDownloadPage}
                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border border-[#D6D2C9] bg-white px-5 py-2.5 text-sm font-semibold text-[#16181D] hover:border-[#14532D]"
              >
                የማውረጃ ገጹን እይ
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Admin Uploaded Applications Management */}
      <section className="rounded-2xl border border-[#E5E2DC] bg-white p-6 sm:p-8">
        <div className="flex items-center justify-between gap-4 border-b border-[#EEECE6] pb-4">
          <h2 className="text-lg font-bold text-[#16181D]">
            የተጫኑ አፕሊኬሽኖች ዝርዝር
          </h2>
          <span className="text-xs font-medium text-[#5C616E] tabular-nums">
            ጠቅላላ: {adminApps.length}
          </span>
        </div>

        {actionError && (
          <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
            {actionError}
          </div>
        )}

        {loadingList ? (
          <p className="py-8 text-center text-sm text-[#5C616E]">ዝርዝሩን በመጫን ላይ...</p>
        ) : adminApps.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#5C616E]">
            እስካሁን ምንም አይነት የኤፒኬ ፋይል አልተጫነም።
          </p>
        ) : (
          <div className="divide-y divide-[#EEECE6]">
            {adminApps.map((app) => (
              <div
                key={app.id}
                className="flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <p className="text-base font-bold text-[#16181D]">{app.appName}</p>
                    <span
                      className={`text-xs font-semibold ${
                        app.published ? 'text-[#14532D]' : 'text-[#92400E]'
                      }`}
                    >
                      · {app.published ? 'ተለቋል (ይታያል)' : 'ያልተለቀቀ (ረቂቅ)'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5C616E] tabular-nums">
                    <span className="font-mono">{app.originalFileName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatBytes(app.sizeBytes)}</span>
                    <span aria-hidden="true">·</span>
                    <span>ስሪት {app.version}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatShortDate(app.uploadedAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{app.downloadCount} ዳውንሎድ</span>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyAppId === app.id}
                    onClick={() => handleTogglePublish(app)}
                    className={`min-h-[40px] cursor-pointer rounded-lg px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-50 ${
                      app.published
                        ? 'border border-[#D6D2C9] bg-[#F8F7F4] text-[#16181D] hover:bg-[#EBE8E0]'
                        : 'bg-[#14532D] text-white hover:bg-[#0F3F22]'
                    }`}
                  >
                    {app.published ? 'ደብቅ' : 'ልቀቅ'}
                  </button>

                  {confirmDeleteId === app.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyAppId === app.id}
                        onClick={() => handleDeleteApp(app.id)}
                        className="min-h-[40px] cursor-pointer rounded-lg bg-red-700 px-3 py-2 text-xs font-semibold text-white hover:bg-red-800"
                      >
                        አዎ ሰርዝ
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[40px] cursor-pointer rounded-lg border border-[#D6D2C9] bg-white px-3 py-2 text-xs font-medium text-[#5C616E]"
                      >
                        ተው
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(app.id)}
                      aria-label={`${app.appName} ሰርዝ`}
                      className="inline-flex min-h-[40px] min-w-[40px] cursor-pointer items-center justify-center rounded-lg border border-[#E5E2DC] bg-white px-3 py-2 text-xs font-medium text-red-700 hover:border-red-300 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
