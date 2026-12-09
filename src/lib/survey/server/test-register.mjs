// Lets node:test load the TypeScript sources, whose relative imports have no file extension:
//   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --import ./src/lib/survey/server/test-register.mjs --test src/lib/survey/server/validate.test.ts
import { register } from 'node:module'

register('./test-hooks.mjs', import.meta.url)
