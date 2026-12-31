import { MapPin, MessageSquare } from 'lucide-react';
import type { AppView } from '../types';

interface MobileTabBarProps {
  activeView: AppView;
  onChangeView: (view: AppView) => void;
}

const TABS: Array<{ id: AppView; label: string; Icon: typeof MapPin }> = [
  { id: 'explore', label: 'Mapa', Icon: MapPin },
  { id: 'assistant', label: 'Asistente', Icon: MessageSquare },
];

export function MobileTabBar({ activeView, onChangeView }: MobileTabBarProps) {
  return (
    <nav
      aria-label="Navegación móvil"
      className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-14 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-2 items-center"
    >
      {TABS.map(({ id, label, Icon }) => {
        const active = activeView === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onChangeView(id)}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
              active ? 'text-emerald-700' : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <Icon className="w-5 h-5" />
            <span className="leading-none">{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
