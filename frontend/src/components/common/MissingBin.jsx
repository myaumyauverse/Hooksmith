// Why: the 404 page for a bin. When the bin is in this browser's recent list, offer to remove it,
// so the dead entry does not keep leading back here.
import { useNavigate } from 'react-router-dom';
import NotFound from '../../pages/NotFound.jsx';
import Button from './Button.jsx';

export default function MissingBin({ slug, bins, onRemove }) {
  const navigate = useNavigate();
  const saved = bins.some((b) => b.slug === slug);
  return (
    <NotFound
      message={`Bin "${slug}" does not exist on this server. It may have expired, or been made against another database.`}
    >
      {saved && (
        <Button
          variant="secondary"
          className="mt-4"
          onClick={() => {
            onRemove(slug);
            navigate('/');
          }}
        >
          Remove from my recent bins
        </Button>
      )}
    </NotFound>
  );
}
