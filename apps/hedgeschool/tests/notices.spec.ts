// Each site's Notices page names the works of others that the site ships (design 11), from packages/site's
// NoticesPage.svelte. Hedge School's tests run on the preview of BASE_URL. Cyanotype's tests run when
// CYANOTYPE_BASE_URL gives its preview, and Mistak's when MISTAK_BASE_URL gives its. Mistak's engine lock has the
// CPU module alone, so its page has no ONNX Runtime Web (a lock with a GPU module: packages/engine's engineLock.ts,
// shipsGpu). The tests on each page:
//   - The font Fira Code, its copyright line and its licence, the SIL Open Font License 1.1 (design 11, item 10, and
//     design 06, item 11). The licence requires that each copy of the font carries the copyright line and the
//     licence. The page gives both as the package's own LICENSE file has them (LibraryNotices.svelte).
//   - ONNX Runtime Web, which the engine on the GPU uses: its version and its copyright line, as the npm package has
//     them (LibraryNotices.svelte). A site whose lock has no GPU module names no ONNX Runtime: Mistak's, until
//     abscls-shfz.18.28 brings its GPU module.
//   - The engine's section (NoticesPage.svelte): its links to the release's LICENSE.txt and NOTICES.txt open the
//     files that the site ships, the outputs paragraph is LICENSE.txt's section "The engine's outputs" word for word,
//     KataGo's copyright notice is NOTICES.txt's, the list of works has each version of NOTICES.txt's contents, and
//     Eigen is in the modules that run the network on the CPU, as the list says. The build's ONNX Runtime files are the
//     version that the page names, for a site that ships them. A build with no engine files (before `npm run engine`)
//     skips this test, and fails it in CI, where the Tests workflow builds each site with them.
//   - lz-string, on Mistak's page alone: its copyright line and its licence's text, as the npm package's LICENSE file
//     has them.
// Run: npm run test:layout -- tests/notices.spec.ts
import { expect, test } from "./page-log.ts";
import { MISTAK } from "./mistak-address.ts";
import { readFileSync } from "node:fs";
import { shipsGpu } from "@abstractclass/engine/engineLock.ts";

// The packages' files, by their paths from apps/hedgeschool, where the browser tests run. The font's LICENSE file has
// the copyright line first, and the licence runs from its title to the file's end. ONNX Runtime Web's files start with
// a banner that holds its copyright line. A file of another shape stops the test here.
const read = (path: string) => readFileSync(`../../node_modules/${path}`, "utf8").replace(/\r\n/g, "\n");
const LICENSE = read("@fontsource-variable/fira-code/LICENSE");
const COPYRIGHT = LICENSE.match(/^Copyright \d{4}.*/)?.[0];
const OFL = LICENSE.match(/SIL OPEN FONT LICENSE Version 1\.1[\s\S]*/)?.[0].trim();
if (!COPYRIGHT || !OFL) throw new Error("The font's LICENSE file has no copyright line first, or no licence title");
const ORT_VERSION: string = JSON.parse(read("onnxruntime-web/package.json")).version;
const ORT_BANNER = read("onnxruntime-web/dist/ort.webgpu.min.mjs").slice(0, 500);
const ORT_COPYRIGHT = ORT_BANNER.match(/Copyright \(c\) Microsoft.*/)?.[0];
if (!ORT_COPYRIGHT) throw new Error("ONNX Runtime Web's ort.webgpu.min.mjs has no copyright line in its banner");
const LZ_LICENSE = read("lz-string/LICENSE");
const LZ_COPYRIGHT = LZ_LICENSE.match(/^Copyright .*/m)?.[0];
const LZ_TERMS = LZ_LICENSE.match(/Permission is hereby granted[\s\S]*/)?.[0];
if (!LZ_COPYRIGHT || !LZ_TERMS) throw new Error("lz-string's LICENSE file has no copyright line, or no licence terms");
const CYANOTYPE = process.env.CYANOTYPE_BASE_URL;

/** Whether each site ships the engine on the GPU, and so ONNX Runtime Web: its lock has a GPU module. */
const lockOf = (dir: string) => JSON.parse(readFileSync(`../${dir}/engine.lock.json`, "utf8"));
const GPU: Record<string, boolean> = {
  "Hedge School": shipsGpu(lockOf("hedgeschool")), "Cyanotype": shipsGpu(lockOf("cyanotype")),
  "Mistak": shipsGpu(lockOf("mistak")),
};
/** Why a site's test skips: its preview's address is not given. */
const noPreview = (site: string) => `${site.toUpperCase()}_BASE_URL gives no ${site} preview`;

/** The words of a text, with a list's dashes and the lines' breaks gone. */
const words = (text: string) => text.replace(/^- /gm, "").trim().replace(/\s+/g, " ");

for (const [site, url] of Object.entries({
  "Hedge School": "/notices",
  "Cyanotype": CYANOTYPE ? new URL("/notices", CYANOTYPE).href : "",
  "Mistak": MISTAK ? new URL("/notices", MISTAK).href : "",
})) {
  test(`${site}'s Notices page names Fira Code, its copyright line and its licence`, async ({ page }) => {
    test.skip(!url, noPreview(site));
    await page.goto(url);
    const text = await page.locator("main").innerText();
    await expect(page.locator("main a", { hasText: "Fira Code" })).toHaveCount(1);
    expect(text).toContain(COPYRIGHT);
    expect(text).toContain(OFL);
  });

  if (site === "Mistak") {
    test("Mistak's Notices page names lz-string, its copyright line and its licence", async ({ page }) => {
      test.skip(!url, noPreview(site));
      await page.goto(url);
      await expect(page.locator("main a", { hasText: "lz-string" })).toHaveCount(1);
      const text = await page.locator("main").innerText();
      expect(text).toContain(LZ_COPYRIGHT);
      expect(words(text)).toContain(words(LZ_TERMS));
    });
  }

  test(GPU[site] ? `${site}'s Notices page names ONNX Runtime Web, its version and its copyright line`
    : `${site}'s Notices page names no ONNX Runtime Web: its engine lock has no GPU module`, async ({ page }) => {
    test.skip(!url, noPreview(site));
    await page.goto(url);
    const text = await page.locator("main").innerText();
    if (!GPU[site]) {
      expect(text).not.toContain("ONNX Runtime");
      return;
    }
    await expect(page.locator("main a", { hasText: "ONNX Runtime Web" }))
      .toHaveAttribute("href", "https://github.com/microsoft/onnxruntime");
    expect(text).toContain(`ONNX Runtime Web ${ORT_VERSION}, under the MIT licence`);
    expect(text).toContain(ORT_COPYRIGHT);
    await expect(page.locator("main a", { hasText: "ThirdPartyNotices.txt" })).toHaveAttribute("href",
      `https://github.com/microsoft/onnxruntime/blob/v${ORT_VERSION}/ThirdPartyNotices.txt`);
  });

  test(`${site}'s Notices page agrees with the engine's files that the site serves`, async ({ page }) => {
    test.skip(!url, noPreview(site));
    await page.goto(url);
    const manifest = await page.request.get(new URL("/engine/manifest.json", page.url()).href);
    const noEngine = "the build has no engine files: run `npm run engine` in the site's folder before its build";
    if (!manifest.ok() && process.env.CI) throw new Error(noEngine);
    test.skip(!manifest.ok(), noEngine);
    const ids: string[] = (await manifest.json()).artifacts.map((a: { id: string }) => a.id);
    if (GPU[site]) expect(ids, "the build's ONNX Runtime files").toContain(`ort-${ORT_VERSION}`);
    else expect(ids.filter(id => id.startsWith("ort-")), "no ONNX Runtime files without a GPU module").toEqual([]);
    const file = async (name: string) => {
      const href = await page.locator("main").getByRole("link", { name, exact: true }).getAttribute("href");
      expect(href, name).toMatch(new RegExp(`^/engine/[^/]+/${name.replace(".", "\\.")}$`));
      const response = await page.request.get(new URL(href!, page.url()).href);
      expect(response.status(), href!).toBe(200);
      return (await response.text()).replace(/\r\n/g, "\n");
    };
    const terms = await file("LICENSE.txt"), notices = await file("NOTICES.txt");
    const outputs = terms.match(/\nThe engine's outputs\n-+\n([\s\S]*?)\n\n\n/)?.[1];
    expect(outputs, "LICENSE.txt's section \"The engine's outputs\"").toBeTruthy();
    const paragraph = await page.locator("main p", { hasText: "The engine's outputs." }).innerText();
    expect(words(paragraph)).toBe(`The engine's outputs. ${words(outputs!)}`);
    expect(notices).toContain((await page.locator("main pre", { hasText: "lightvector" }).innerText()).trim());
    const contents = notices.match(/\nContents\n-+\n\n([\s\S]*?)\n\n\n/)?.[1];
    expect(contents, "NOTICES.txt's contents").toBeTruthy();
    const works = await page.locator("main ul", { hasText: "Aaron D. Gifford" }).innerText();
    const versions = contents!.match(/\d+\.\d+\.\d+/g) ?? [];
    expect(versions.length, "the versions in NOTICES.txt's contents").toBeGreaterThan(0);
    for (const version of versions) expect(works, "NOTICES.txt's contents").toContain(version);
    expect(notices).toMatch(
      /Eigen \(4\) is in [\w-]+-engine\.wasm,\s+[\w-]+-bot\.wasm\s+and\s+[\w-]+-eval\.wasm\s+only\./);
  });
}
