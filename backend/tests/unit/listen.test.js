import net from 'node:net';
import express from 'express';
import { describe, it, expect } from '@jest/globals';
import { listen } from '../../src/lib/listen.js';

const occupyPort = () =>
  new Promise((resolve) => {
    const blocker = net.createServer().listen(0, () => resolve(blocker));
  });

describe('listen', () => {
  it('resolves with the server once it is listening', async () => {
    const server = await listen(express(), 0);
    expect(server.listening).toBe(true);
    await new Promise((r) => server.close(r));
  });

  it('turns a busy port into one clear error instead of a crash', async () => {
    const blocker = await occupyPort();
    const { port } = blocker.address();
    try {
      const err = await listen(express(), port).catch((e) => e);
      expect(err).toBeInstanceOf(Error);
      expect(err.code).toBe('PORT_IN_USE');
      expect(err.message).toBe(
        `Port ${port} is already in use. Stop the other process using it (another Hooksmith dev server?) or set PORT in .env.`,
      );
    } finally {
      await new Promise((r) => blocker.close(r));
    }
  });
});
