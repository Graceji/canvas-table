import { describe, expect, it } from "vitest";
import { markerCellRenderer } from "../src/cells/marker-cell.js";
import type { DrawArgs } from "../src/cells/cell-types.js";
import { mergeAndRealizeTheme } from "../src/common/styles.js";
import { getDefaultTheme } from "../src/index.js";
import { InnerGridCellKind, type MarkerCell } from "../src/internal/data-grid/data-grid-types.js";
import { clearMarkerLayouts, pruneMarkerLayouts, trackMarkerLayouts } from "../src/internal/data-grid/render/marker-layout-cache.js";

function setup() {
    const owner = {};
    const item = { type: "checkbox" as const, tooltip: "选择", layouts: new WeakMap<object, any>() };
    const cell: MarkerCell = {
        kind: InnerGridCellKind.Marker, allowOverlay: false, row: 1, drawHandle: false,
        checked: false, checkboxStyle: "square", markerKind: "both", functions: [item], meta: {},
    };
    const args = {
        ctx: document.createElement("canvas").getContext("2d")!,
        theme: mergeAndRealizeTheme(getDefaultTheme()),
        rect: { x: 0, y: 0, width: 60, height: 32 }, hoverAmount: 0, highlighted: false,
    } as DrawArgs<MarkerCell>;
    const draw = (row: number, node: object) => {
        cell.meta!.node = node;
        markerCellRenderer.draw({ ...args, row, cell }, cell);
        trackMarkerLayouts(owner, row, cell);
    };
    return { owner, item, draw };
}

describe("索引 tooltip 布局生命周期", () => {
    it("滚动只保留可见行及底部固定行，往回滚动可重新建立布局", () => {
        const { owner, item, draw } = setup();
        const nodes = Array.from({ length: 1000 }, () => ({}));
        draw(999, nodes[999]);
        for (let row = 0; row < 900; row++) {
            draw(row, nodes[row]);
            pruneMarkerLayouts(owner, Math.max(0, row - 19), row, 999, 1000);
        }
        expect(nodes.filter(node => item.layouts.has(node))).toHaveLength(21);
        expect(item.layouts.has(nodes[999])).toBe(true);
        expect(item.layouts.has(nodes[0])).toBe(false);
        draw(0, nodes[0]);
        pruneMarkerLayouts(owner, 0, 0, 999, 1000);
        expect(nodes.filter(node => item.layouts.has(node))).toHaveLength(2);
        pruneMarkerLayouts(owner, 0, 0, 1, 1);
        expect(item.layouts.has(nodes[999])).toBe(false);
        clearMarkerLayouts(owner);
        expect(nodes.some(node => item.layouts.has(node))).toBe(false);
    });

    it("相同行重绘保留新布局，替换行对象时清理旧对象", () => {
        const { owner, item, draw } = setup();
        const first = {}, second = {};
        draw(0, first);
        const before = item.layouts.get(first);
        draw(0, first);
        expect(item.layouts.get(first)).toBeDefined();
        expect(item.layouts.get(first)).not.toBe(before);
        draw(0, second);
        expect(item.layouts.has(first)).toBe(false);
        expect(item.layouts.has(second)).toBe(true);
        clearMarkerLayouts(owner);
    });
});
