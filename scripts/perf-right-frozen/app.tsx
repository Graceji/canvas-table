import React from "react";
import { createRoot } from "react-dom/client";
import { DataEditorAll } from "@perf-grid/data-editor-all";
import { GridCellKind } from "@perf-grid/internal/data-grid/data-grid-types";

// This page is compiled against each source revision by run.mjs. Sampling starts
// after mount, font loading, and a separate scrolling warmup have completed.
const params = new URLSearchParams(location.search);
const right = Number(params.get("right") ?? 0);
const workload = params.get("workload") ?? "text";
const axis = params.get("axis") ?? "vertical";
const strategy = params.get("strategy") ?? "single-buffer";
const duration = Number(params.get("seconds") ?? 6) * 1000;
const columnCount = 200;
const rowCount = 100_000;
const columns = Array.from({ length: columnCount }, (_, col) => ({ title: `字段 ${col}`, id: String(col), width: 100 }));
const ref = React.createRef<any>();
let draws = 0;
let reads = 0;
let version = 0;
let visible: any;
let extras: any;
const getCellContent = ([col, row]: readonly number[]) => {
    reads++;
    const value = `${row}:${col}:${version}`;
    return { kind: GridCellKind.Text, data: value, displayData: value, allowOverlay: false };
};

function drawCell(args: any, draw: () => void) {
    draws++;
    if (workload === "sparkline") {
        const { ctx, rect, row, col } = args;
        // A deterministic 24-segment sparkline plus a label: actual canvas work,
        // with no busy-wait or artificial sleeps in the renderer.
        ctx.strokeStyle = col % 2 === 0 ? "#167c80" : "#4367c6";
        ctx.beginPath();
        for (let point = 0; point < 24; point++) {
            const x = rect.x + 5 + point * (rect.width - 10) / 23;
            const y = rect.y + 5 + ((row * 7 + col * 11 + point * 13) % 21);
            if (point === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.stroke();
    }
    draw();
}

createRoot(document.getElementById("root")!).render(
    <main style={{ padding: 16, fontFamily: "sans-serif" }}>
        <h3 style={{ margin: "0 0 12px" }}>100,000 行 × 200 列 · 右固定 {right} 列 · {axis} · {workload}</h3>
        <DataEditorAll
            ref={ref}
            width={1000}
            height={600}
            columns={columns}
            rows={rowCount}
            headerHeight={36}
            rowHeight={32}
            freezeColumns={1}
            freezeTrailingColumns={right}
            freezeTrailingRows={1}
            getCellContent={getCellContent}
            drawCell={drawCell}
            smoothScrollX
            smoothScrollY
            experimental={{ renderStrategy: strategy }}
            onVisibleRegionChanged={(region: any, _tx: number, _ty: number, frozen: any) => {
                visible = region;
                extras = frozen;
            }}
        />
        <pre id="status">准备中</pre>
    </main>
);

const nextFrame = () => new Promise<number>(resolve => requestAnimationFrame(resolve));
const quantile = (values: number[], q: number) => values[Math.min(values.length - 1, Math.floor((values.length - 1) * q))] ?? 0;
const status = (text: string) => { document.getElementById("status")!.textContent = text; };
async function ready() {
    for (let frame = 0; frame < 180; frame++) {
        await nextFrame();
        const scroller = document.querySelector<HTMLElement>(".dvn-scroller");
        if (scroller && visible && ref.current) {
            await document.fonts.ready;
            for (let i = 0; i < 10; i++) await nextFrame();
            return scroller;
        }
    }
    throw new Error("Grid failed to mount");
}

async function scrollFor(scroller: HTMLElement, milliseconds: number, sample: boolean) {
    const intervals: number[] = [];
    const longTasks: number[] = [];
    const observer = new PerformanceObserver(list => {
        for (const entry of list.getEntries()) longTasks.push(entry.duration);
    });
    if (sample) observer.observe({ entryTypes: ["longtask"] });
    scroller.scrollLeft = 0;
    scroller.scrollTop = 3200;
    for (let i = 0; i < 8; i++) await nextFrame();
    draws = 0;
    reads = 0;
    const start = await nextFrame();
    let previous = start;
    let frames = 0;
    let updateBatches = 0;
    let previousUpdate = start;
    while (true) {
        const now = await nextFrame();
        const elapsed = now - start;
        if (sample) intervals.push(now - previous);
        previous = now;
        frames++;
        // Drive native scrolling at fixed pixels/second, not fixed pixels/frame,
        // so dropped frames do not silently reduce the requested workload.
        if (axis !== "horizontal") scroller.scrollTop = 3200 + elapsed * 1.92;
        if (axis !== "vertical") scroller.scrollLeft = elapsed * 0.96;
        if (workload === "updates" && now - previousUpdate >= 100) {
            previousUpdate = now;
            version++;
            const regions = [visible, ...(extras?.freezeRegions ?? [])];
            const damage = new Map<string, { cell: [number, number] }>();
            for (const region of regions) {
                for (let y = region.y; y < Math.min(rowCount, region.y + region.height); y++) {
                    for (let x = region.x; x < Math.min(columnCount, region.x + region.width); x++) {
                        damage.set(`${x},${y}`, { cell: [x, y] });
                    }
                }
            }
            ref.current.updateCells([...damage.values()]);
            updateBatches++;
        }
        if (elapsed >= milliseconds) break;
    }
    const elapsed = previous - start;
    const measuredDraws = draws;
    const measuredReads = reads;
    await nextFrame();
    observer.disconnect();
    const sorted = [...intervals].sort((a, b) => a - b);
    return {
        elapsedMs: elapsed, frames, fps: frames * 1000 / elapsed,
        p50Ms: quantile(sorted, 0.50), p95Ms: quantile(sorted, 0.95), p99Ms: quantile(sorted, 0.99),
        maxMs: sorted.at(-1) ?? 0,
        longFramePercent: intervals.filter(ms => ms > 25).length * 100 / Math.max(1, intervals.length),
        over50Ms: intervals.filter(ms => ms > 50).length,
        draws: measuredDraws, drawsPerFrame: measuredDraws / frames, reads: measuredReads,
        longTasks: longTasks.length, longTaskMs: longTasks.reduce((sum, ms) => sum + ms, 0),
        updateBatches, intervals,
        geometry: { clientWidth: scroller.clientWidth, clientHeight: scroller.clientHeight,
            scrollWidth: scroller.scrollWidth, scrollHeight: scroller.scrollHeight,
            scrollLeft: scroller.scrollLeft, scrollTop: scroller.scrollTop,
            rightRegion: extras?.freezeTrailingRegion ?? null, visible },
    };
}

(window as any).benchmark = {
    ready: ready().then(scroller => {
        status("就绪");
        return { width: scroller.clientWidth, height: scroller.clientHeight, dpr: devicePixelRatio,
            userAgent: navigator.userAgent, visibility: document.visibilityState };
    }),
    async warmup() { await scrollFor(await ready(), 1500, false); status("预热完成"); },
    async run() {
        status("采样中");
        const result = await scrollFor(await ready(), duration, true);
        status(JSON.stringify({ ...result, intervals: undefined }, null, 2));
        return result;
    },
};
