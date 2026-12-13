import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import Table, { TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from './Table.jsx';

describe('Table', () => {
  it('renders mono column headers and rows cleanly', () => {
    render(
      <Table>
        <TableHead>
          <TableRow>
            <TableHeaderCell>Key</TableHeaderCell>
            <TableHeaderCell>Value</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          <TableRow interactive>
            <TableCell mono>x-hook</TableCell>
            <TableCell>ok</TableCell>
          </TableRow>
        </TableBody>
      </Table>,
    );

    expect(screen.getByRole('columnheader', { name: 'Key' }).className).toContain('font-mono');
    expect(screen.getByRole('cell', { name: 'x-hook' }).className).toContain('font-mono');
    expect(screen.getByRole('cell', { name: 'ok' })).toBeInTheDocument();
  });
});
