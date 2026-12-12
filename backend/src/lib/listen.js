// Why: app.listen() reports a busy port through an 'error' event; unhandled, that is a raw Node stack
// trace ("Unhandled 'error' event ... EADDRINUSE"). Wrapping it in a promise lets server.js await it and
// print one clear line instead.

/**
 * @param {import('express').Express} app
 * @param {number} port  0 picks a free port (tests)
 * @returns {Promise<import('node:http').Server>} resolves once the server is listening
 */
export function listen(app, port) {
  return new Promise((resolve, reject) => {
    const server = app.listen(port);
    server.once('listening', () => resolve(server));
    server.once('error', (err) => {
      if (err.code !== 'EADDRINUSE') return reject(err);
      const friendly = new Error(
        `Port ${port} is already in use. Stop the other process using it (another Hooksmith dev server?) or set PORT in .env.`,
      );
      friendly.code = 'PORT_IN_USE';
      reject(friendly);
    });
  });
}
