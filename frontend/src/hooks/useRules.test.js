import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api/endpoints.js', () => ({
  createRule: vi.fn(),
  deleteRule: vi.fn(),
  listJobs: vi.fn(async () => ({ jobs: [] })),
  listRules: vi.fn(async () => ({ rules: [] })),
  listRuleTemplates: vi.fn(async () => ({ templates: [] })),
  listVars: vi.fn(async () => ({ vars: [] })),
  rerunRule: vi.fn(),
  retryJob: vi.fn(),
  updateRule: vi.fn(),
  updateVars: vi.fn(),
}));
import { updateRule } from '../api/endpoints.js';
import { useRules } from './useRules.js';

beforeEach(() => vi.clearAllMocks());

describe('useRules', () => {
  it('adds and updates jobs from live events', () => {
    const { result } = renderHook(() => useRules('abc', 'tok'));
    act(() => result.current.applyJobEvent({ id: 'j1', status: 'pending' }));
    act(() => result.current.applyJobEvent({ id: 'j1', status: 'done' }));
    expect(result.current.jobs).toEqual([{ id: 'j1', status: 'done' }]);
  });

  it('keeps the list consistent with an active status filter', () => {
    const { result } = renderHook(() => useRules('abc', 'tok'));
    act(() => result.current.setJobStatus('dead'));
    act(() => result.current.applyJobEvent({ id: 'j1', status: 'pending' }));
    expect(result.current.jobs).toEqual([]);
    act(() => result.current.applyJobEvent({ id: 'j1', status: 'dead' }));
    expect(result.current.jobs).toHaveLength(1);
    act(() => result.current.applyJobEvent({ id: 'j1', status: 'pending' })); // retried
    expect(result.current.jobs).toEqual([]);
  });

  it('saves an edited rule in place', async () => {
    updateRule.mockResolvedValue({ rule: { id: 'r1', name: 'New' } });
    const { result } = renderHook(() => useRules('abc', 'tok'));
    await act(() => result.current.saveRule('r1', { name: 'New' }));
    expect(updateRule).toHaveBeenCalledWith('abc', 'r1', { name: 'New' }, 'tok');
  });
});
