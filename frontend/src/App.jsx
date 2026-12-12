import { Route, Routes } from 'react-router-dom';
import Landing from './pages/Landing.jsx';
import BinWorkspace from './pages/BinWorkspace.jsx';
import FormBuilder from './pages/FormBuilder.jsx';
import NotFound from './pages/NotFound.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/b/:slug" element={<BinWorkspace />} />
      <Route path="/b/:slug/form" element={<FormBuilder />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
