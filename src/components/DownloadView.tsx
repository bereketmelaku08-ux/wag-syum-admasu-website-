import { ArrowLeft, Download, PackageOpen, RefreshCw, Smartphone } from 'lucide-react';
import type { ApkItem } from '../types';
import { formatBytes, formatShortDate } from '../utils/format';

interface DownloadViewProps {
  apps: ApkItem[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onBack: () => void;
  onDownloaded: () => void;
}

export function DownloadView({
  apps,
  loading,
  error,
  onRetry,
  onBack,
  onDownloaded,
}: DownloadViewProps) {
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

        <button
          type="button"
          onClick={onRetry}
          disabled={loading}
          className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-[#E5E2DC] bg-white px-4 py-2 text-sm font-medium text-[#5C616E] transition-colors hover:text-[#16181D] disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>አድስ</span>
        </button>
      </div>

      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-[#16181D] sm:text-3xl">
          አፕሊኬሽን ለማውረድ
        </h1>
        <p className="text-sm text-[#5C616E] sm:text-base">
          በዋግ ስዩም 2ደረጃ ትምህርት ቤት የተለቀቁ የአንድሮይድ ኤፒኬ (APK) ፋይሎች።
        </p>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-[#E5E2DC] bg-white p-10 text-center">
          <p className="text-base font-medium text-[#5C616E]">አፕሊኬሽኖችን በመፈለግ ላይ...</p>
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <p className="text-base font-semibold text-red-900">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-4 inline-flex min-h-[44px] cursor-pointer items-center rounded-lg bg-red-900 px-5 py-2 text-sm font-semibold text-white hover:bg-red-800"
          >
            እንደገና ሞክር
          </button>
        </div>
      ) : apps.length === 0 ? (
        /* Exact requested empty state message */
        <div className="rounded-2xl border border-[#E5E2DC] bg-white px-6 py-14 text-center sm:px-10">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#F1EFEA] text-[#5C616E]">
            <PackageOpen className="h-8 w-8" aria-hidden="true" />
          </div>
          <h2 className="mt-5 text-xl font-bold text-[#16181D] sm:text-2xl">
            ምንም አይነት አፕሊኬሽን አልተጫነም
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#5C616E]">
            አድሚኑ አዲስ የኤፒኬ (APK) ፋይል አፕሎድ አድርጎ ሲለቅ እዚህ ጋር ዳውንሎድ ማድረግ ይችላሉ።
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {apps.map((app) => (
            <div
              key={app.id}
              className="flex flex-col justify-between gap-5 rounded-2xl border border-[#E5E2DC] bg-white p-5 sm:flex-row sm:items-center sm:p-6"
            >
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#14532D]/10 text-[#14532D]">
                  <Smartphone className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="min-w-0 space-y-1.5">
                  <h2 className="text-lg font-bold text-[#16181D] sm:text-xl">
                    {app.appName}
                  </h2>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5C616E] sm:text-sm">
                    <span className="truncate font-mono">{app.originalFileName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatBytes(app.sizeBytes)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">ስሪት {app.version}</span>
                    {app.publishedAt && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{formatShortDate(app.publishedAt)}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{app.downloadCount} ጊዜ ወርዷል</span>
                  </div>
                  {app.description && (
                    <p className="pt-1 text-sm leading-relaxed text-[#4B505B]">
                      {app.description}
                    </p>
                  )}
                </div>
              </div>

              <div className="shrink-0">
                <a
                  href={`/api/apps/${encodeURIComponent(app.id)}/download`}
                  download={app.originalFileName}
                  onClick={() => {
                    window.setTimeout(() => onDownloaded(), 1200);
                  }}
                  className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#14532D] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0F3F22] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#14532D] sm:w-auto"
                >
                  <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>ዳውንሎድ</span>
                </a>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Concise Android Installation Guide */}
      <section
        id="install-guide"
        className="rounded-2xl border border-[#E5E2DC] bg-white p-6 sm:p-8"
      >
        <h3 className="text-base font-bold text-[#16181D] sm:text-lg">
          በስልክ ላይ የመጫን (Install) መመሪያ
        </h3>
        <div className="mt-4 grid grid-cols-1 gap-6 sm:grid-cols-3">
          <div className="space-y-1.5">
            <p className="font-mono text-xs font-semibold text-[#14532D]">01</p>
            <p className="text-sm font-semibold text-[#16181D]">ዳውንሎድ ይጫኑ</p>
            <p className="text-xs leading-relaxed text-[#5C616E]">
              ከላይ ባለው አፕሊኬሽን ላይ «ዳውንሎድ» የሚለውን በመንካት የኤፒኬ ፋይሉን ወደ ስልክዎ ያውርዱ።
            </p>
          </div>
          <div className="space-y-1.5">
            <p className="font-mono text-xs font-semibold text-[#14532D]">02</p>
            <p className="text-sm font-semibold text-[#16181D]">ፋይሉን ይክፈቱ</p>
            <p className="text-xs leading-relaxed text-[#5C616E]">
              ማውረዱ ሲጠናቀቅ የወረደውን `.apk` ፋይል ከላይኛው ማሳወቂያ (Notification) ወይም Downloads ይንኩት።
            </p>
          </div>
          <div className="space-y-1.5">
            <p className="font-mono text-xs font-semibold text-[#14532D]">03</p>
            <p className="text-sm font-semibold text-[#16181D]">ይጫኑና ይክፈቱ</p>
            <p className="text-xs leading-relaxed text-[#5C616E]">
              ስልክዎ «Install» ሲልዎ ይጫኑት (ፍቃድ ከጠየቀ «Allow» ይበሉ) ከዛም አፕሊኬሽኑን ይክፈቱ።
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
