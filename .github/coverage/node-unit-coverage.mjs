import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import instrument from 'istanbul-lib-instrument';
import ts from 'typescript';
import { scope } from './scope.mjs';
import { save } from './save-unit-coverage.mjs';
const urls = new Set(scope.map((x) => pathToFileURL(resolve(x)).href));
registerHooks({
  resolve(specifier, ctx, next) {
    if (ctx.parentURL?.startsWith('file:') && specifier.startsWith('.')) {
      const u = new URL(specifier, ctx.parentURL).href;
      const t = u.endsWith('.js') ? u.slice(0, -3) + '.ts' : u + '.ts';
      if (urls.has(t)) return next(t, ctx);
    }
    return next(specifier, ctx);
  },
  load(url, ctx, next) {
    if (!urls.has(url)) return next(url, ctx);
    const source = fileURLToPath(url);
    const inst = instrument.createInstrumenter({
      esModules: true,
      parserPlugins: ['typescript', 'jsx'],
      compact: false,
      coverageGlobalScope: 'globalThis',
      coverageGlobalScopeFunc: false,
    });
    const code = inst.instrumentSync(readFileSync(source, 'utf8'), source);
    return {
      format: 'module',
      source: ts.transpileModule(code, {
        fileName: source,
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
      }).outputText,
      shortCircuit: true,
    };
  },
});
process.on('exit', save);
