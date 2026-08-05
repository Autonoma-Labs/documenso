import { createHonoHandler } from '@autonoma-ai/server-hono';
import { env } from '@documenso/lib/utils/env';
import { Hono } from 'hono';

import type { HonoEnv } from '../../router';
import { factories } from './factories';
import { DEFAULT_TEST_PASSWORD } from './factories/user';

/**
 * Autonoma Environment Factory endpoint.
 *
 * Autonoma drives end-to-end tests against a preview of this app. Before a run
 * it POSTs `up` here to seed the data the tests need, and afterwards `down` to
 * remove it. Every write goes through the app's own creation functions (see
 * `./factories`), so seeded rows carry the same hashes, defaults, relations and
 * side effects a real user's would.
 *
 * The route is only mounted when both secrets are configured, which keeps it
 * dark on deployments that never set them. Requests are authenticated by an
 * HMAC-SHA256 signature over the raw body, verified by the SDK against
 * `AUTONOMA_SHARED_SECRET`; unsigned or tampered requests get a 401.
 */
export const autonomaRoute = new Hono<HonoEnv>();

const sharedSecret = env('AUTONOMA_SHARED_SECRET');
const signingSecret = env('AUTONOMA_SIGNING_SECRET');

if (sharedSecret && signingSecret && sharedSecret === signingSecret) {
  // The SDK rejects identical secrets on every request. Failing loudly at
  // startup is far easier to diagnose than a 500 mid-test-run.
  throw new Error(
    'AUTONOMA_SHARED_SECRET and AUTONOMA_SIGNING_SECRET must be different values. Generate each with `openssl rand -hex 32`.',
  );
}

if (sharedSecret && signingSecret) {
  const handler = createHonoHandler({
    // The tenant FK most models hang off. Used by the SDK to label the run.
    scopeField: 'organisationId',
    sharedSecret,
    signingSecret,
    factories,

    /**
     * Hand the test runner credentials that work against the app's real login
     * route (`POST /api/auth/email-password/authorize`) — the same path the
     * repo's own Playwright fixture uses.
     *
     * The password is the plaintext the `User` factory fed to `createUser`,
     * which bcrypt-hashed it, so a real sign-in succeeds. The user is created
     * with `emailVerified` set, which the authorize route requires.
     */
    auth: (user) => {
      if (!user) {
        return {};
      }

      return {
        credentials: {
          email: String(user.email),
          password: String(user.password ?? DEFAULT_TEST_PASSWORD),
        },
      };
    },
  });

  autonomaRoute.post('/', (c) => handler(c));
}
