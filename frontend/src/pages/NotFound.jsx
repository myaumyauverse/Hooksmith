import { Link } from 'react-router-dom';

export default function NotFound({ message = 'This page does not exist.', children }) {
  return (
    <main className="mx-auto max-w-md px-6 py-24 text-center">
      <h1 className="text-2xl font-semibold">Not found</h1>
      <p className="mt-2 text-slate-600">{message}</p>
      {children}
      <Link to="/" className="mt-6 inline-block text-indigo-600 hover:underline">
        Back to Hooksmith
      </Link>
    </main>
  );
}
