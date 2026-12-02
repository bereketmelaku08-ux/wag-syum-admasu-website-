import { ShieldCheck } from 'lucide-react';
import type { ActiveView } from '../types';

interface HeaderProps {
  activeView: ActiveView;
  onNavigate: (view: ActiveView) => void;
  onScrollToGuide: () => void;
  adminUser: string | null;
}

export function Header({ activeView, onNavigate, onScrollToGuide, adminUser }: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#E5E2DC] bg-[#F8F7F4]/95 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="min-h-[44px] cursor-pointer truncate whitespace-nowrap text-left text-base font-bold tracking-tight text-[#16181D] transition-colors hover:text-[#14532D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#14532D] sm:text-lg"
        >
          ዋግ ስዩም 2ደረጃ ትምህርት ቤት
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav className="hidden items-center gap-6 text-sm font-medium text-[#5C616E] md:flex">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className={`min-h-[40px] cursor-pointer whitespace-nowrap shrink-0 transition-colors hover:text-[#16181D] ${
              activeView === 'home' ? 'text-[#14532D] underline decoration-2 underline-offset-8' : ''
            }`}
          >
            መነሻ
          </button>
          <button
            type="button"
            onClick={() => onNavigate('download')}
            className={`min-h-[40px] cursor-pointer whitespace-nowrap shrink-0 transition-colors hover:text-[#16181D] ${
              activeView === 'download' ? 'text-[#14532D] underline decoration-2 underline-offset-8' : ''
            }`}
          >
            አፕሊኬሽን ለማውረድ
          </button>
          <button
            type="button"
            onClick={onScrollToGuide}
            className="min-h-[40px] cursor-pointer whitespace-nowrap shrink-0 transition-colors hover:text-[#16181D]"
          >
            አጫጫን መመሪያ
          </button>
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex shrink-0 items-center">
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className={`inline-flex min-h-[40px] cursor-pointer items-center gap-2 whitespace-nowrap shrink-0 rounded-lg px-4 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#14532D] sm:text-sm ${
              activeView === 'admin'
                ? 'bg-[#14532D] text-white'
                : 'border border-[#D6D2C9] bg-white text-[#16181D] hover:border-[#14532D] hover:text-[#14532D]'
            }`}
          >
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{adminUser ? `አድሚን · ${adminUser}` : 'አድሚን'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
