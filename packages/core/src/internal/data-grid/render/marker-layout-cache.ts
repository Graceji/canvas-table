import type { MarkerCell, MarkerFn, Rectangle } from "../data-grid-types.js";

interface MarkerLayout {
    start: number;
    end: number;
    contentBounds: Rectangle | null;
}

interface MarkerWithLayout extends MarkerFn {
    layouts?: WeakMap<object, MarkerLayout | null>;
}

interface RowLayouts {
    node: object;
    entries: [MarkerWithLayout, MarkerLayout | null][];
}

// 按表格实例记录可见行，不能仅依赖 WeakMap：引擎可能一直持有全部行对象
const windows = new WeakMap<object, Map<number, RowLayouts>>();

function release(layouts: RowLayouts) {
    for (const [item, layout] of layouts.entries) {
        // 同一配置可能已经被重新绘制，清理时不能删除更新后的布局
        if (item.layouts?.get(layouts.node) === layout) item.layouts.delete(layouts.node);
    }
}

export function trackMarkerLayouts(owner: object, row: number, cell: MarkerCell): void {
    let window = windows.get(owner);
    const previous = window?.get(row);
    if (previous !== undefined) {
        release(previous);
        window?.delete(row);
    }

    const node = cell.meta?.node;
    if (typeof node !== "object" || node === null) return;
    const entries: RowLayouts["entries"] = [];
    for (const item of (cell.functions ?? []) as MarkerWithLayout[]) {
        const layout = item.layouts?.get(node);
        if (layout !== undefined) entries.push([item, layout]);
    }
    if (entries.length === 0) return;
    if (window === undefined) {
        window = new Map();
        windows.set(owner, window);
    }
    window.set(row, { node, entries });
}

export function pruneMarkerLayouts(
    owner: object,
    firstRow: number,
    lastRow: number,
    frozenStart: number,
    rows: number
): void {
    const window = windows.get(owner);
    if (window === undefined) return;
    for (const [row, layouts] of window) {
        if (row < rows && ((row >= firstRow && row <= lastRow) || row >= frozenStart)) continue;
        release(layouts);
        window.delete(row);
    }
}

export function clearMarkerLayouts(owner: object): void {
    const window = windows.get(owner);
    if (window === undefined) return;
    for (const layouts of window.values()) release(layouts);
    windows.delete(owner);
}
