import { NavLink } from 'react-router-dom';
import { Star, History, Users, Shield } from 'lucide-react';

const ITEMS = [
  { to: '/favorites', label: 'Favorites', Icon: Star },
  { to: '/recents', label: 'Recents', Icon: History },
  { to: '/contacts', label: 'Contacts', Icon: Users },
  { to: '/shield', label: 'Shield', Icon: Shield },
];

export default function AndroidBottomNav() {
  return (
    <nav className="vs-bottomnav" aria-label="Primary navigation">
      {ITEMS.map(({ to, label, Icon }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) => `vs-nav-item ${isActive ? 'active' : ''}`}
        >
          {({ isActive }) => (
            <>
              <div className="vs-nav-indicator">
                <Icon
                  size={21}
                  fill={isActive && label === 'Favorites' ? 'currentColor' : 'none'}
                  strokeWidth={isActive ? 2.4 : 1.9}
                />
              </div>
              <span>{label}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
