import { Writable } from 'node:stream';
import express from 'express';
import pino from 'pino';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createRequestLogger } from './request-logger.middleware.js';

describe('request logger', () => {
  it('never writes query strings to the log and leaves the request itself intact', async () => {
    let output = '';
    const sink = new Writable({
      write(chunk: Buffer, _encoding, done): void {
        output += chunk.toString();
        done();
      },
    });
    const log = pino({ redact: ['req.headers.authorization'] }, sink);
    const app = express();
    app.use(createRequestLogger(log));
    app.get('/invitations/verify', (req, res) => {
      res.json({ token: req.query.token, referer: req.header('referer') });
    });

    const res = await request(app)
      .get('/invitations/verify?token=secret-invite-token')
      .set('Authorization', 'Bearer secret-access-token')
      .set('Referer', 'https://app.test/invites/accept?token=secret-invite-token');

    expect(res.body).toEqual({
      token: 'secret-invite-token',
      referer: 'https://app.test/invites/accept?token=secret-invite-token',
    });
    expect(output).toContain('"url":"/invitations/verify"');
    expect(output).toContain('"referer":"https://app.test/invites/accept"');
    expect(output).not.toContain('secret-');
  });
});
