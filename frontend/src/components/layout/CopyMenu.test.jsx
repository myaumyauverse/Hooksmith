import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CopyMenu, { copyItems } from './CopyMenu.jsx';
import { ToastProvider } from '../common/Toast.jsx';

const TOKEN = 'e5'.repeat(32);
const URL_ = 'https://api.test/hook/abc';

const renderMenu = (props = {}) => {
  const user = userEvent.setup();
  render(
    <ToastProvider>
      <CopyMenu hookUrl={URL_} slug="abc" origin="https://ui.test" {...props} />
    </ToastProvider>,
  );
  return user;
};

describe('copyItems', () => {
  it('lists URL, slug, view link, edit link (with token) and cURL', () => {
    const items = copyItems({
      hookUrl: URL_,
      slug: 'abc',
      manageToken: TOKEN,
      origin: 'https://ui.test',
    });
    expect(items.map((i) => i.id)).toEqual(['url', 'slug', 'view', 'edit', 'curl']);
    expect(items[3].value).toBe(`https://ui.test/b/abc#manage=${TOKEN}`);
    expect(items[4].value).toContain(`curl -X POST '${URL_}'`);
  });

  it('has no edit link without a token', () => {
    expect(copyItems({ hookUrl: URL_, slug: 'abc', origin: 'x' }).map((i) => i.id)).not.toContain(
      'edit',
    );
  });
});

describe('CopyMenu', () => {
  it('opens, copies the chosen item and closes', async () => {
    const user = renderMenu({ manageToken: TOKEN });
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await user.click(screen.getByRole('button', { name: 'More to copy' }));
    expect(screen.getAllByRole('menuitem')).toHaveLength(5);
    await user.click(screen.getByRole('menuitem', { name: /Slug/ }));
    expect(write).toHaveBeenCalledWith('abc');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(await screen.findByText('Slug (ID) copied')).toBeInTheDocument();
  });

  it('works from the keyboard: arrows move, Enter copies, Escape closes back to the button', async () => {
    const user = renderMenu();
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    const button = screen.getByRole('button', { name: 'More to copy' });
    button.focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: /Hook URL/ })).toHaveFocus();
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: /View link/ })).toHaveFocus();
    await user.keyboard('{ArrowDown}{ArrowDown}'); // wraps past cURL to the first item
    expect(screen.getByRole('menuitem', { name: /Hook URL/ })).toHaveFocus();
    await user.keyboard('{End}{Enter}');
    expect(write).toHaveBeenCalledWith(expect.stringContaining('curl -X POST'));
    await user.click(button);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(button).toHaveFocus();
  });
});
