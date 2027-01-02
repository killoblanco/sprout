import { bindings, defineConfig } from 'cf/config'
import * as entrypoint from './src/index.ts' with { type: 'cf-worker' }

export default defineConfig({
  worker: {
    name: 'sandbox',
    compatibilityDate: '2026-10-06',
    entrypoint,
    env: {
      // This ID only exists locally. Replace it with the one from `cf d1 create` before deploying, also in the `deploy` script.
      DB: bindings.d1({ id: '12585dad-2963-4167-837b-fe54117fa6dd' }),
      // Signs the sessions. Locally its value is in .dev.vars; see .dev.vars.example.
      BETTER_AUTH_SECRET: bindings.secret(),
      // Other bindings; no options are needed for local development:
      // MY_KV: bindings.kv(),
      // MY_BUCKET: bindings.r2(),
      // MY_VAR: bindings.text('my-variable'),
    }
  }
})
