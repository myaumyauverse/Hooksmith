// Why: switch between dark (default) and light themes; choice persists in localStorage (see lib/theme.js).
import { useTheme } from '../../hooks/useTheme.js';
import IconButton from './IconButton.jsx';
import { MoonIcon, SunIcon } from './icons.jsx';

export default function ThemeToggle({ className = '' }) {
  const { theme, toggle } = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <IconButton
      variant="secondary"
      onClick={toggle}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      className={className}
    >
      {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
    </IconButton>
  );
}
