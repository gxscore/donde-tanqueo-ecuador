import type { AppView } from '../types';

interface HeaderProps {
  activeView: AppView;
  onChangeView: (view: AppView) => void;
}

const NAV_ITEMS: Array<{ id: AppView; label: string }> = [
  { id: 'explore', label: 'Mapa' },
  { id: 'assistant', label: 'Asistente' },
];

export function Header({ activeView, onChangeView }: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 md:px-6 flex items-center justify-between gap-6">
      <button
        type="button"
        onClick={() => onChangeView('explore')}
        className="text-base md:text-lg font-bold font-display tracking-tight text-[#0B192C] whitespace-nowrap shrink-0 cursor-pointer"
      >
        Dónde Tanqueo
      </button>

      <nav className="hidden md:flex items-center gap-6" aria-label="Navegación principal">
        {NAV_ITEMS.map((item) => {
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeView(item.id)}
              className={`text-sm font-medium whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer ${
                active
                  ? 'text-[#0B192C] border-b-2 border-emerald-600'
                  : 'text-slate-600 hover:text-[#0B192C] border-b-2 border-transparent'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
