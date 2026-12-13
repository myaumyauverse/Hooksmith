import { Route, Routes, useLocation } from 'react-router-dom';
import ErrorBoundary from './components/common/ErrorBoundary.jsx';
import Landing from './pages/Landing.jsx';
import BinWorkspace from './pages/BinWorkspace.jsx';
import NotFound from './pages/NotFound.jsx';

// One boundary per page, keyed by path: a crash on one bin's page does not stick when the sidebar
// or the back button moves to another page. main.jsx keeps an outer one for the app shell itself.
export default function App() {
  const { pathname } = useLocation();
  return (
    <ErrorBoundary key={pathname}>
      <Routes>
        <Route path="/" element={<Landing initialTab="home" />} />
        <Route path="/how-it-works" element={<Landing initialTab="how-it-works" />} />
        <Route path="/docs" element={<Landing initialTab="docs" />} />
        <Route path="/b/:slug" element={<BinWorkspace />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </ErrorBoundary>
  );
}
