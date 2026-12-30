// The device's facts for the engine measure (measure.ts): what the browser gives a page about the processor, the
// memory, the power, the browser itself, the GPU adapter and JSPI. A browser gives some of them only: each is null or
// "not given" where it does not.
import { adapterFacts } from "@abstractclass/analysis/gpu.svelte.ts";
import { hasJspi } from "@abstractclass/engine/library.ts";
import { browserOf, type DeviceFacts } from "./measure.ts";

type Brand = { brand: string; version: string };
type Hints = { brands?: Brand[]; getHighEntropyValues?(hints: string[]): Promise<{ fullVersionList?: Brand[]; platform?: string; platformVersion?: string; model?: string }> };
type Nav = Navigator & {
  deviceMemory?: number;
  getBattery?: () => Promise<{ charging: boolean }>;
  userAgentData?: Hints;
};

/** The browser's name and version, and the system: from the client hints where the browser gives them (Chromium's
 *  browsers), else from the user agent. A brand that only names the engine (Chromium) gives way to the browser's own. */
async function browserFacts(): Promise<{ browser: string; platform: string }> {
  const hints = (navigator as Nav).userAgentData;
  const values = await hints?.getHighEntropyValues?.(["fullVersionList", "platform", "platformVersion", "model"]).catch(() => null);
  const brands = (values?.fullVersionList ?? hints?.brands ?? []).filter(b => !/not.?a.?brand/i.test(b.brand));
  const own = brands.find(b => b.brand !== "Chromium") ?? brands[0];
  const platform = [values?.platform, values?.platformVersion, values?.model ? `(${values.model})` : ""].filter(Boolean).join(" ");
  return { browser: own ? `${own.brand} ${own.version}` : browserOf(navigator.userAgent), platform };
}

/** The device's facts. */
export async function deviceFacts(): Promise<DeviceFacts> {
  const nav = navigator as Nav;
  const [browser, webgpu, battery] = await Promise.all([
    browserFacts(), adapterFacts(), nav.getBattery?.().catch(() => null) ?? Promise.resolve(null),
  ]);
  return {
    cores: navigator.hardwareConcurrency || 1, memoryGB: nav.deviceMemory ?? null,
    power: battery ? (battery.charging ? "mains" : "battery") : null, ...browser, userAgent: navigator.userAgent,
    webgpu, jspi: hasJspi(),
  };
}
