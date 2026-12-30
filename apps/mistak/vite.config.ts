import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defaultClientConditions, defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { engineFiles } from '@abstractclass/analysis/cache.ts';
import { userscriptCode, userscriptVersion } from '@abstractclass/import/userscriptVersions.ts';
import { USERSCRIPT_FILES } from './src/lib/import/userscriptFiles.ts';
import { analyticsTokenCheck } from '@abstractclass/site/analyticsTokens.ts';
import { buildCommit, buildOrigin, setPartnerTest } from '@abstractclass/site/buildSite.ts';

// Mistak, Tak's site (docs/design/34-tak-site.md), on Hedge School's and Cyanotype's build (apps/cyanotype).

// The commit, for the footer, and the site's address, for its tools (src/lib/import/tools.ts).
const commit = buildCommit(), origin = buildOrigin('https://mistak.abstractclass.org');

// The partner sites' test (src/lib/game/partners.ts, design 34, "Import, export and the partners"), as Hedge School's:
// only the deploy's build of the branch partner_test, and a local build with VITE_PARTNER_TEST=1, take a partner's
// pages on the developer's own computer.
setPartnerTest();

// The engine files that the stored results name (src/lib/review/earlierResults.ts), as Cyanotype's: the CPU module and
// the networks, by SHA-256. The site's first start after a release that changes one removes the results that no stored
// game needs.
const files = engineFiles(JSON.parse(readFileSync('engine.lock.json', 'utf8')));

export default defineConfig({
	define: {
		__SITE_VERSION__: JSON.stringify(commit.slice(0, 7)), __SITE_ORIGIN__: JSON.stringify(origin),
		__USERSCRIPT_VERSION__: JSON.stringify(userscriptVersion()),
		__USERSCRIPT_CODE__: JSON.stringify(userscriptCode(USERSCRIPT_FILES)),
		__ENGINE_FILES__: JSON.stringify(files),
	},
	// ONNX Runtime Web (the GPU worker, which the shared engine session can start) in its form that takes its
	// WebAssembly from the page, as on Cyanotype (its vite.config.ts says why): its usual form makes the build copy that
	// file (25.5 MiB) into the site, over Cloudflare Pages' 25 MiB for a file.
	resolve: { conditions: ['onnxruntime-web-use-extern-wasm', ...defaultClientConditions] },
	// The development server also serves the shared packages, whose workers the browser loads by their own address. The
	// list is that server's alone: a build and its preview do not read it.
	server: { fs: { allow: ['../../packages'] } },
	plugins: [
		// A malformed analytics token stops the build.
		analyticsTokenCheck(),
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
	],
	// The engine's workers as modules (@abstractclass/engine/client.ts), as on Cyanotype: they load the engine's library
	// by URL.
	worker: { format: 'es' }
});
