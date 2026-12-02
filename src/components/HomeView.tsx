import { useState } from 'react';
import { ArrowRight, Download, GraduationCap, ShieldCheck } from 'lucide-react';
import type { ActiveView } from '../types';

interface HomeViewProps {
  publishedCount: number;
  loadingApps: boolean;
  onNavigate: (view: ActiveView) => void;
}

const SCHOOL_EMBLEM_SRC = '/src/assets/images/school_emblem_1795343296102.jpg';
const SCHOOL_CAMPUS_SRC = '/src/assets/images/school_campus_1795343294886.jpg';

export function HomeView({ publishedCount, loadingApps, onNavigate }: HomeViewProps) {
  const [emblemError, setEmblemError] = useState(false);
  const [campusError, setCampusError] = useState(false);

  return (
    <div className="space-y-10">
      {/* Institutional Hero Split */}
      <section className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        <div className="flex flex-col justify-between rounded-2xl border border-[#E5E2DC] bg-white p-6 sm:p-8 lg:col-span-7">
          <div className="space-y-5">
            <div className="flex items-center gap-4">
              {!emblemError ? (
                <img
                  src={SCHOOL_EMBLEM_SRC}
                  alt="የዋግ ስዩም 2ደረጃ ትምህርት ቤት አርማ"
                  referrerPolicy="no-referrer"
                  onError={() => setEmblemError(true)}
                  className="h-14 w-14 shrink-0 rounded-xl border border-[#E5E2DC] bg-white object-cover"
                />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-[#E5E2DC] bg-[#14532D]/10 text-[#14532D]">
                  <GraduationCap className="h-7 w-7" aria-hidden="true" />
                </div>
              )}
              <div>
                <p className="text-xs font-medium tracking-wide text-[#5C616E]">
                  ይፋዊ የትምህርት ቤት ፖርታል
                </p>
                <p className="text-sm font-semibold text-[#14532D]">
                  የአንድሮይድ አፕሊኬሽን (APK) ማሰራጫ
                </p>
              </div>
            </div>

            <h1 className="max-w-2xl text-balance text-2xl font-bold leading-tight text-[#16181D] sm:text-4xl">
              ዋግ ስዩም 2ደረጃ ትምህርት ቤት
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[#4B505B]">
              ተማሪዎች፣ መምህራን እና ወላጆች በትምህርት ቤቱ የሚለቀቁ የአንድሮይድ አፕሊኬሽኖችን (APK) ያለ ምንም የመግቢያ (Login) ገደብ በቀጥታ ማውረድ እና በስልካቸው መጫን ይችላሉ።
            </p>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[#EEECE6] pt-4 text-xs text-[#5C616E]">
            <span>ቀጥታ መዳረሻ · ያለ መግቢያ</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {loadingApps
                ? 'መረጃ በመጫን ላይ...'
                : publishedCount === 0
                  ? 'ምንም አፕሊኬሽን አልተጫነም'
                  : `${publishedCount} አፕሊኬሽን ለማውረድ ዝግጁ ነው`}
            </span>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-[#E5E2DC] bg-[#EBE8E0] lg:col-span-5">
          {!campusError ? (
            <img
              src={SCHOOL_CAMPUS_SRC}
              alt="የዋግ ስዩም 2ደረጃ ትምህርት ቤት ግቢ"
              referrerPolicy="no-referrer"
              onError={() => setCampusError(true)}
              className="h-56 w-full object-cover sm:h-64 lg:h-full"
            />
          ) : (
            <div className="flex h-56 w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#14532D]/10 to-[#92400E]/10 p-6 text-center lg:h-full">
              <GraduationCap className="h-10 w-10 text-[#14532D]" aria-hidden="true" />
              <p className="text-sm font-semibold text-[#16181D]">ዋግ ስዩም 2ደረጃ ትምህርት ቤት</p>
            </div>
          )}
        </div>
      </section>

      {/* Two Primary Cards: 1. Download Application, 2. Admin */}
      <section aria-labelledby="main-cards-heading" className="space-y-4">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="main-cards-heading" className="text-lg font-bold text-[#16181D] sm:text-xl">
            ዋና አገልግሎቶች
          </h2>
          <p className="text-xs text-[#5C616E] sm:text-sm">
            ከሁለቱ ካርዶች አንዱን ይምረጡ
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Card 1: አፕሊኬሽን ለማውረድ */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => onNavigate('download')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onNavigate('download');
              }
            }}
            className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-[#E5E2DC] bg-white p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#14532D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#14532D] sm:p-8"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#14532D] text-white">
                  <Download className="h-6 w-6" aria-hidden="true" />
                </div>
                <span className="text-xs font-medium text-[#5C616E] tabular-nums">
                  {loadingApps
                    ? 'በመጫን ላይ...'
                    : publishedCount === 0
                      ? '0 አፕሊኬሽን'
                      : `${publishedCount} ዝግጁ ኤፒኬ`}
                </span>
              </div>

              <div className="space-y-2">
                <h3 className="text-xl font-bold text-[#16181D] group-hover:text-[#14532D] sm:text-2xl">
                  አፕሊኬሽን ለማውረድ
                </h3>
                <p className="text-sm leading-relaxed text-[#4B505B] sm:text-base">
                  የትምህርት ቤቱን የኤፒኬ (APK) ፋይሎች ያለ ምንም ሎጊን እዚህ ጋር በነጻ ዳውንሎድ አድርገው በስልክዎ ይጫኑ።
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-between border-t border-[#EEECE6] pt-4">
              <span className="text-sm font-semibold text-[#14532D]">
                አፕሊኬሽኖችን ክፈት
              </span>
              <span className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg bg-[#14532D] px-4 py-2 text-sm font-semibold text-white transition-colors group-hover:bg-[#0F3F22]">
                <span className="mr-2">ግባ</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </div>
          </div>

          {/* Card 2: አድሚን */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => onNavigate('admin')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onNavigate('admin');
              }
            }}
            className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-[#E5E2DC] bg-white p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#16181D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16181D] sm:p-8"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#16181D] text-white">
                  <ShieldCheck className="h-6 w-6" aria-hidden="true" />
                </div>
                <span className="text-xs font-medium text-[#5C616E]">
                  ለአድሚን ብቻ
                </span>
              </div>

              <div className="space-y-2">
                <h3 className="text-xl font-bold text-[#16181D] sm:text-2xl">
                  አድሚን
                </h3>
                <p className="text-sm leading-relaxed text-[#4B505B] sm:text-base">
                  በዩዘርኔም እና ፓስዎርድ በመግባት የኤፒኬ (APK) ፋይል ከስልክዎ አፕሎድ አድርገው ለተማሪዎች ለመልቀቅ።
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-between border-t border-[#EEECE6] pt-4">
              <span className="text-sm font-semibold text-[#16181D]">
                የአድሚን መቆጣጠሪያ
              </span>
              <span className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#D6D2C9] bg-[#F8F7F4] px-4 py-2 text-sm font-semibold text-[#16181D] transition-colors group-hover:bg-[#16181D] group-hover:text-white">
                <span className="mr-2">ክፈት</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
