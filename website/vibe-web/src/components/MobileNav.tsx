import React from 'react';
import { Home, Library, Search } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { ActiveTab } from '../types';

export const MobileBottomNav: React.FC = () => {
  const { activeTab, setActiveTab, selectedPlaylistId } = usePlayer();
  const items: { id: ActiveTab; label: string; icon: (active: boolean) => React.ReactNode }[] = [
    {
      id: 'home',
      label: 'Home',
      icon: (active) => <Home size={19} strokeWidth={active ? 2.4 : 1.9} />,
    },
    {
      id: 'search',
      label: 'Search',
      icon: (active) => <Search size={19} strokeWidth={active ? 2.4 : 1.9} />,
    },
    {
      id: 'library',
      label: 'Library',
      icon: (active) => <Library size={19} strokeWidth={active ? 2.4 : 1.9} />,
    },
  ];

  return (
    <nav className="mobile-bottom-nav" aria-label="Mobile Navigation">
      {items.map((item) => {
        const isActive =
          item.id === 'library'
            ? activeTab === 'library' || Boolean(selectedPlaylistId)
            : activeTab === item.id && !selectedPlaylistId;
        return (
          <button
            key={item.id}
            type="button"
            className={`mobile-nav-btn ${isActive ? 'active' : ''}`}
            onClick={() => setActiveTab(item.id)}
          >
            <div className="mobile-nav-pill">{item.icon(isActive)}</div>
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
