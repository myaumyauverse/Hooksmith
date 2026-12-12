import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '../components/common/Toast.jsx';
import FormBuilder from './FormBuilder.jsx';

vi.mock('../api/endpoints.js', () => ({
  getBin: vi.fn(async () => ({ bin: { slug: 'abc', hookUrl: 'https://api.test/hook/abc' } })),
  submitForm: vi.fn(async () => 200),
}));
import { submitForm } from '../api/endpoints.js';

const fieldRows = () =>
  within(screen.getByRole('list', { name: 'Fields' })).getAllByRole('listitem');

function renderPage() {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={['/b/abc/form']}>
        <Routes>
          <Route path="/b/:slug/form" element={<FormBuilder />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe('FormBuilder page', () => {
  it('starts with name, email and message posting to the hook URL', async () => {
    renderPage();
    const html = await screen.findByTestId('form-html');
    expect(html.textContent).toContain(
      'action="https://api.test/hook/abc" method="POST" enctype="application/x-www-form-urlencoded"',
    );
    const preview = screen.getByRole('form', { name: 'Form preview' });
    expect(within(preview).getByLabelText('Name')).toBeRequired();
    expect(within(preview).getByLabelText('Email')).toHaveAttribute('type', 'email');
  });

  it('adds, renames, reorders and removes fields, keeping preview and HTML in step', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId('form-html');

    await user.click(screen.getByRole('button', { name: '+ Select' }));
    const row = within(screen.getByRole('list', { name: 'Fields' })).getByRole('listitem', {
      name: /Field 4/,
    });
    const label = within(row).getByLabelText('Label');
    await user.clear(label);
    await user.type(label, 'Plan');
    expect(within(row).getByLabelText('Name')).toHaveValue('plan');
    expect(screen.getByTestId('form-html').textContent).toContain('<select name="plan">');

    await user.click(within(row).getByRole('button', { name: 'Move up' }));
    const rows = fieldRows();
    expect(rows[2]).toHaveAccessibleName(/Plan/);

    await user.click(within(rows[0]).getByRole('button', { name: 'Remove field' }));
    expect(screen.getByTestId('form-html').textContent).not.toContain('name="name"');
  });

  it('shows user text as text in the preview, never as markup', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await screen.findByTestId('form-html');
    const row = fieldRows()[0];
    const label = within(row).getByLabelText('Label');
    await user.clear(label);
    await user.type(label, '<img src=x onerror=alert(1)>');
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByRole('form', { name: 'Form preview' }).textContent).toContain('<img src=x');
    expect(screen.getByTestId('form-html').textContent).toContain(
      '&lt;img src=x onerror=alert(1)&gt;',
    );
  });

  it('blocks copy and submit while a name is invalid', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId('form-html');
    const name = within(fieldRows()[0]).getByLabelText('Name');
    await user.clear(name);
    await user.type(name, '1 bad');
    expect(screen.getByRole('alert')).toHaveTextContent(/Name/);
    expect(screen.getByRole('button', { name: 'Copy HTML' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  it('test-submits the preview to the bin as form fields', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId('form-html');
    const preview = screen.getByRole('form', { name: 'Form preview' });
    await user.type(within(preview).getByLabelText('Name'), 'Ada');
    await user.type(within(preview).getByLabelText('Email'), 'ada@example.com');
    await user.click(within(preview).getByRole('button', { name: 'Send' }));
    expect(submitForm).toHaveBeenCalledWith('https://api.test/hook/abc', [
      ['name', 'Ada'],
      ['email', 'ada@example.com'],
      ['message', ''],
    ]);
    expect(await screen.findByText(/the bin answered 200/)).toBeInTheDocument();
  });

  it('copies the HTML', async () => {
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    renderPage();
    await screen.findByTestId('form-html');
    await user.click(screen.getByRole('button', { name: 'Copy HTML' }));
    expect(write).toHaveBeenCalledWith(expect.stringContaining('<form class="hooksmith-form"'));
  });
});
