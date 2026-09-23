import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createHash } from "node:crypto";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const { values } = parseArgs({ options: {
    out: { type: "string" }, seconds: { type: "string", default: "6" },
    repeats: { type: "string", default: "3" }, base: { type: "string", default: "2b678118" },
    "build-only": { type: "boolean" }, "run-only": { type: "boolean" },
    headed: { type: "boolean" }, only: { type: "string" },
    chrome: { type: "string" }, playwright: { type: "string" },
    "cpu-rate": { type: "string", default: "1" }, dpr: { type: "string", default: "1" },
} });
for (const key of ["seconds", "repeats", "cpu-rate", "dpr"]) {
    if (!Number.isFinite(Number(values[key])) || Number(values[key]) <= 0) throw new Error(`Invalid --${key}`);
}
const output = values.out ? path.resolve(values.out) : await mkdtemp(path.join(os.tmpdir(), "right-frozen-browser-"));
await mkdir(output, { recursive: true });
const manifestPath = path.join(output, "manifest.json");
const relativeSrc = "packages/core/src";
let manifest;
if (!values["run-only"]) {
    const baseSha = execFileSync("git", ["rev-parse", `${values.base}^{commit}`], { cwd: root, encoding: "utf8" }).trim();
    const baseline = path.join(output, "baseline");
    const staged = path.join(output, "staged");
    await mkdir(baseline, { recursive: true });
    await mkdir(staged, { recursive: true });
    const archive = execFileSync("git", ["archive", baseSha, relativeSrc], { cwd: root, maxBuffer: 128 * 1024 * 1024 });
    execFileSync("tar", ["-x", "-C", baseline], { input: archive });
    await cp(path.join(root, relativeSrc), path.join(staged, relativeSrc), { recursive: true });
    const fixFiles = ["internal/data-grid/render/data-grid-render.walk.ts", "internal/data-grid/render/data-grid-render.blit.ts"];
    for (const file of fixFiles) {
        const content = execFileSync("git", ["show", `:${relativeSrc}/${file}`], { cwd: root });
        await writeFile(path.join(staged, relativeSrc, file), content);
    }
    for (const dir of [baseline, staged]) {
        try { await symlink(path.join(root, "node_modules"), path.join(dir, "node_modules")); }
        catch (error) { if (error.code !== "EEXIST") throw error; }
        try { await symlink(path.join(root, "packages/core/node_modules"), path.join(dir, "packages/core/node_modules")); }
        catch (error) { if (error.code !== "EEXIST") throw error; }
    }
    manifest = { baseSha, createdAt: new Date().toISOString(), variants: {}, fixFiles: {} };
    for (const file of fixFiles) {
        manifest.fixFiles[file] = {};
        for (const [label, source] of [["baseline", baseline], ["staged", staged], ["current", root]]) {
            manifest.fixFiles[file][label] = createHash("sha256").update(await readFile(path.join(source, relativeSrc, file))).digest("hex");
        }
    }
    const [{ build }, { default: react }, { default: wyw }] = await Promise.all([
        import("vite"), import("@vitejs/plugin-react"), import("@wyw-in-js/vite"),
    ]);
    for (const [label, source] of [["baseline", baseline], ["staged", staged], ["current", root]]) {
        const outDir = path.join(output, "build", label);
        await build({
            configFile: false, root: here, base: `/${label}/`, logLevel: "error",
            plugins: [react(), wyw()],
            resolve: { alias: { "@perf-grid": path.join(source, relativeSrc) }, dedupe: ["react", "react-dom"] },
            build: { outDir, emptyOutDir: true, minify: true, sourcemap: false },
        });
        manifest.variants[label] = outDir;
        console.log(`Built ${label}`);
    }
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2));
} else manifest = JSON.parse(await readFile(manifestPath, "utf8"));
console.log(`Artifacts: ${output}`);
if (values["build-only"]) process.exit(0);

const require = createRequire(import.meta.url);
let playwright;
for (const name of [values.playwright, "playwright", "playwright-core",
    path.join(os.homedir(), ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core")].filter(Boolean)) {
    try { playwright = require(name); break; } catch {}
}
if (!playwright) throw new Error("Provide --playwright=/path/to/playwright-core, or install playwright-core.");
const chrome = values.chrome ?? (process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : undefined);
const server = createServer(async (req, res) => {
    try {
        const url = new URL(req.url, "http://localhost");
        const [variant, ...parts] = url.pathname.slice(1).split("/");
        const directory = manifest.variants[variant];
        if (!directory || parts.includes("..")) { res.writeHead(404).end(); return; }
        const relative = parts.join("/") || "index.html";
        const content = await readFile(path.join(directory, relative));
        const type = relative.endsWith(".js") ? "application/javascript" : relative.endsWith(".css") ? "text/css" : "text/html";
        res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" }).end(content);
    } catch { res.writeHead(404).end(); }
});
await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
let browser;
try {
    browser = await playwright.chromium.launch({ executablePath: chrome, headless: !values.headed, chromiumSandbox: true });
    const browserSession = await browser.newBrowserCDPSession();
    const system = await browserSession.send("SystemInfo.getInfo");
    const environment = {
        timestamp: new Date().toISOString(), browser: await browser.version(), headless: !values.headed,
        platform: os.platform(), release: os.release(), cpu: os.cpus()[0]?.model, cores: os.cpus().length,
        memoryGB: os.totalmem() / 1024 ** 3, gpu: system.gpu,
        viewport: { width: 1100, height: 760 }, deviceScaleFactor: Number(values.dpr), cpuRate: Number(values["cpu-rate"]),
        rowCount: 100000, columnCount: 200, columnWidth: 100, rowHeight: 32,
        gridSize: [1000, 600], freezeColumns: 1, freezeTrailingRows: 1,
        verticalPixelsPerSecond: 1920, horizontalPixelsPerSecond: 960,
        seconds: Number(values.seconds), repeats: Number(values.repeats),
        metric: "requestAnimationFrame cadence in real Chrome; not hardware presentation FPS",
    };
    const cases = [];
    const add = (variant, right, axis, workload = "text", strategy = "single-buffer") => {
        cases.push({ id: `${variant}-r${right}-${axis}-${workload}-${strategy}`, variant, right, axis, workload, strategy });
    };
    for (const axis of ["vertical", "horizontal", "diagonal"]) {
        add("baseline", 0, axis);
        for (const right of [0, 2, 8]) add("current", right, axis);
    }
    add("staged", 8, "vertical");
    for (const workload of ["sparkline", "updates"]) {
        add("baseline", 0, "vertical", workload);
        for (const right of [0, 2, 8]) add("current", right, "vertical", workload);
        add("staged", 8, "vertical", workload);
    }
    add("current", 8, "vertical", "text", "double-buffer");
    const selected = values.only ? cases.filter(c => c.id.includes(values.only)) : cases;
    if (selected.length === 0) throw new Error(`No scenarios matched --only ${values.only}`);
    const samples = [];
    const errors = [];
    const suffix = `${values.only ? `-${values.only}` : ""}${values["cpu-rate"] !== "1" ? `-cpu${values["cpu-rate"]}` : ""}${values.dpr !== "1" ? `-dpr${values.dpr}` : ""}`;
    const reportFile = path.join(output, `results${suffix}.json`);
    const metricMap = metrics => Object.fromEntries(metrics.metrics.map(({ name, value }) => [name, value]));
    const save = () => writeFile(reportFile, JSON.stringify({ manifest, environment, samples, errors }, null, 2));
    // Alternate forward/reverse order across rounds to reduce warmup and thermal bias.
    for (let repeat = 0; repeat < Number(values.repeats); repeat++) {
        for (const scenario of repeat % 2 === 0 ? selected : [...selected].reverse()) {
            const context = await browser.newContext({ viewport: environment.viewport, deviceScaleFactor: environment.deviceScaleFactor });
            const page = await context.newPage();
            const session = await context.newCDPSession(page);
            if (environment.cpuRate !== 1) await session.send("Emulation.setCPUThrottlingRate", { rate: environment.cpuRate });
            const pageErrors = [];
            page.on("pageerror", error => pageErrors.push(error.message));
            try {
                const query = new URLSearchParams({ right: String(scenario.right), axis: scenario.axis,
                    workload: scenario.workload, strategy: scenario.strategy, seconds: values.seconds });
                await page.goto(`http://127.0.0.1:${server.address().port}/${scenario.variant}/?${query}`);
                await page.waitForFunction(() => !!window.benchmark, null, { timeout: 30000 });
                const ready = await page.evaluate(() => window.benchmark.ready);
                if (ready.visibility !== "visible" || ready.width < 950) throw new Error(`Invalid viewport: ${JSON.stringify(ready)}`);
                await page.evaluate(() => window.benchmark.warmup());
                await session.send("Performance.enable");
                const before = metricMap(await session.send("Performance.getMetrics"));
                const result = await page.evaluate(() => window.benchmark.run());
                const after = metricMap(await session.send("Performance.getMetrics"));
                if (scenario.right > 0 && result.geometry.rightRegion?.width !== scenario.right) throw new Error("Requested right pinning was not active");
                if (pageErrors.length) throw new Error(pageErrors.join("\n"));
                const metrics = {};
                for (const name of ["TaskDuration", "ScriptDuration", "LayoutDuration", "RecalcStyleDuration"]) metrics[`${name}Ms`] = (after[name] - before[name]) * 1000;
                metrics.heapUsedMB = after.JSHeapUsedSize / 1024 ** 2;
                samples.push({ ...scenario, repeat: repeat + 1, ready, ...result, metrics });
                if (repeat === 0 && scenario.variant === "current" && scenario.axis === "vertical") {
                    await page.screenshot({ path: path.join(output, `${scenario.id}${suffix}.png`) });
                }
                console.log(`${repeat + 1}/${values.repeats} ${scenario.id}: ${result.fps.toFixed(1)} FPS, p95 ${result.p95Ms.toFixed(1)} ms, ${result.drawsPerFrame.toFixed(1)} draws/frame`);
            } catch (error) {
                errors.push({ ...scenario, repeat: repeat + 1, error: String(error), pageErrors });
                console.error(`FAILED ${scenario.id}: ${error}`);
            } finally {
                await context.close();
                await save();
            }
        }
    }
    console.log(`Results: ${reportFile}`);
    if (errors.length) process.exitCode = 1;
} finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
}
