import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defaultClientConditions, defineConfig, type Connect, type Plugin } from 'vite';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { engineFiles } from '@abstractclass/analysis/cache.ts';
import { userscriptCode, userscriptVersion } from '@abstractclass/import/userscriptVersions.ts';
import { analyticsTokenCheck } from '@abstractclass/site/analyticsTokens.ts';
import { buildCommit, buildOrigin } from '@abstractclass/site/buildSite.ts';

// The commit, for the footer, and the site's address, for its tools (src/lib/game/tools.ts).
const commit = buildCommit(), origin = buildOrigin('https://hedgeschool.abstractclass.org');

// The partner sites' test (src/lib/game/partners.ts, design 18): the deploy's build of the branch partner_test also
// takes a partner's pages on the developer's own computer (localhost), so that a partner can test before its own site
// is live. The live site and the dev preview never do. For a local build, VITE_PARTNER_TEST=1 sets it. Vite reads the
// VITE_ variables after it loads this file.
if (process.env.CF_PAGES_BRANCH === 'partner_test') process.env.VITE_PARTNER_TEST ??= '1';

// The test book's page (design 32, Openings): a build that the dev or preview server serves, with the test book
// (`testBook`, below), has it in the early edition. The deploy's builds (CF_PAGES_BRANCH set) serve no test book, so
// they leave Openings out: the live site and the deploy's previews. VITE_TEST_BOOK=0 leaves it out of a local build too.
if (!process.env.CF_PAGES_BRANCH) process.env.VITE_TEST_BOOK ??= '1';

// The userscript's versions, for Tampermonkey and for the import page.
const userscript = userscriptVersion(), code = userscriptCode('src/lib/game', ['tools.ts', 'meafPage.ts', 'meaf.ts', 'strategyjamPage.ts', 'strategyjam.ts']);

// The engine files that the stored results name (src/lib/game/earlierResults.ts): the CPU module and the networks, by
// SHA-256. The site's first start after a release that changes one removes the results that no stored game needs.
const files = engineFiles(JSON.parse(readFileSync('engine.lock.json', 'utf8')));

// The test book (design 32, "The test book"): the dev and preview servers serve tests/fixtures/test-book/ at
// /test-book/, for the explorer until the engine repository's book comes. No build holds it, so no deployed site
// serves a book that is not the engine's.
function testBook(): Plugin {
	const dir = resolve('tests/fixtures/test-book');
	const serve = ({ middlewares }: { middlewares: Connect.Server }) => {
		middlewares.use('/test-book', (req, res, next) => {
			const file = join(dir, decodeURIComponent((req.url ?? '/').split('?')[0]));
			if (!file.startsWith(dir + sep) || !existsSync(file) || !statSync(file).isFile()) return next();
			res.setHeader('Content-Type', file.endsWith('.json') ? 'application/json' : 'text/plain; charset=utf-8');
			res.end(readFileSync(file));
		});
	};
	return { name: 'test-book', configureServer: serve, configurePreviewServer: serve };
}

export default defineConfig({
	define: {
		__SITE_VERSION__: JSON.stringify(commit.slice(0, 7)), __SITE_ORIGIN__: JSON.stringify(origin),
		__USERSCRIPT_VERSION__: JSON.stringify(userscript), __USERSCRIPT_CODE__: JSON.stringify(code),
		__ENGINE_FILES__: JSON.stringify(files),
	},
	// ONNX Runtime Web (the GPU worker, @abstractclass/engine/gpuWorker.ts) in its form that takes its WebAssembly from
	// the page: its usual form makes the build copy that file (26.8 MB) into the site, over Cloudflare Pages' 25 MiB for a
	// file. @abstractclass/engine's fetch-engine.mjs stores it compressed beside the engine instead.
	resolve: { conditions: ['onnxruntime-web-use-extern-wasm', ...defaultClientConditions] },
	// The workers as modules: the GPU worker imports the engine's GPU library by URL.
	worker: { format: 'es' },
	// The development server also serves the shared packages, whose workers the browser loads by their own address. The
	// list is that server's alone: a build and its preview do not read it.
	server: { fs: { allow: ['../../packages'] } },
	plugins: [
		// A malformed analytics token stops the build.
		analyticsTokenCheck(),
		testBook(),
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			// 404.html: the page for an address the site does not have. Without it, Cloudflare Pages would serve the
			// home page for any address (its rule for single-page applications).
			adapter: adapter({ fallback: '404.html' })
		})
	]
});
