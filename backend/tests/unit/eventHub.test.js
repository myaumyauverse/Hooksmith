import { describe, it, expect, jest } from '@jest/globals';
import { createHub } from '../../src/lib/eventHub.js';

const subscriber = () => ({ deliver: jest.fn(), close: jest.fn() });

describe('createHub', () => {
  it('delivers only to subscribers of the same key', () => {
    const hub = createHub();
    const a = subscriber();
    const b = subscriber();
    hub.subscribe('bin-a', a);
    hub.subscribe('bin-b', b);
    const message = { event: 'request', id: 1, data: {} };
    hub.publish('bin-a', message);
    expect(a.deliver).toHaveBeenCalledWith(message);
    expect(b.deliver).not.toHaveBeenCalled();
  });

  it('publishing to a key with no subscribers does nothing', () => {
    expect(() => createHub().publish('nobody', { event: 'x', data: {} })).not.toThrow();
  });

  it('unsubscribe removes the subscriber and the empty key, and is safe twice', () => {
    const hub = createHub();
    const a = subscriber();
    const off = hub.subscribe('bin', a);
    expect(hub.count('bin')).toBe(1);
    off();
    off();
    expect(hub.count('bin')).toBe(0);
    hub.publish('bin', { event: 'x', data: {} });
    expect(a.deliver).not.toHaveBeenCalled();
  });

  it('a late unsubscribe does not remove a newer channel for the same key', () => {
    const hub = createHub();
    const offOld = hub.subscribe('bin', subscriber());
    offOld();
    hub.subscribe('bin', subscriber());
    offOld();
    expect(hub.count('bin')).toBe(1);
  });

  it('a throwing subscriber does not stop delivery to the others', () => {
    const hub = createHub();
    const bad = {
      deliver: () => {
        throw new Error('boom');
      },
      close: jest.fn(),
    };
    const good = subscriber();
    hub.subscribe('bin', bad);
    hub.subscribe('bin', good);
    expect(() => hub.publish('bin', { event: 'x', data: {} })).not.toThrow();
    expect(good.deliver).toHaveBeenCalledTimes(1);
  });

  it('a subscriber may unsubscribe itself while being delivered to', () => {
    const hub = createHub();
    const second = subscriber();
    let off;
    off = hub.subscribe('bin', { deliver: () => off(), close: jest.fn() });
    hub.subscribe('bin', second);
    hub.publish('bin', { event: 'x', data: {} });
    expect(second.deliver).toHaveBeenCalledTimes(1);
    expect(hub.count('bin')).toBe(1);
  });

  it('closeAll closes every subscriber and empties the hub', () => {
    const hub = createHub();
    const a = subscriber();
    const b = subscriber();
    hub.subscribe('x', a);
    hub.subscribe('y', b);
    hub.closeAll();
    expect(a.close).toHaveBeenCalledTimes(1);
    expect(b.close).toHaveBeenCalledTimes(1);
    expect(hub.count('x') + hub.count('y')).toBe(0);
  });

  it('closeKey closes only that key and drops it', () => {
    const hub = createHub();
    const a = subscriber();
    const b = subscriber();
    hub.subscribe('x', a);
    hub.subscribe('y', b);
    hub.closeKey('x');
    hub.closeKey('missing');
    expect(a.close).toHaveBeenCalledTimes(1);
    expect(b.close).not.toHaveBeenCalled();
    expect(hub.count('x')).toBe(0);
    expect(hub.count('y')).toBe(1);
  });
});
