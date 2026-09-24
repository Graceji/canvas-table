import { describe, expect, it, vi } from "vitest";
import { markerCellRenderer } from "../src/cells/marker-cell.js";
import type { DrawArgs } from "../src/cells/cell-types.js";
import { mergeAndRealizeTheme } from "../src/common/styles.js";
import { getDefaultTheme } from "../src/index.js";
import { InnerGridCellKind, type MarkerCell } from "../src/internal/data-grid/data-grid-types.js";

describe("行标记 checkbox 悬浮", () => {
    it.each([
        [0, false, 14],
        [100, false, 20],
        [100, true, 14],
    ])("绘制原点为 %s、拖动手柄为 %s、尺寸为 %s 时只在 checkbox 内高亮", (x, drawHandle, size) => {
        const ctx = document.createElement("canvas").getContext("2d")!;
        const theme = mergeAndRealizeTheme(getDefaultTheme(), {
            cellHorizontalPadding: 4,
            cellVerticalPadding: 3,
            checkboxMaxSize: size,
            checkboxBg: "#333333",
            checkboxActiveBg: "#0066ed",
        });
        const cell: MarkerCell = {
            kind: InnerGridCellKind.Marker,
            allowOverlay: false,
            row: 4,
            drawHandle,
            checked: false,
            checkboxStyle: "square",
            markerKind: "both",
            functions: [{ type: "number" }, { type: "checkbox" }],
            meta: {},
        };
        const args = {
            ctx,
            theme,
            rect: { x, y: 100, width: 60, height: 32 },
            cell,
            hoverAmount: 1,
            hoverY: 16,
            highlighted: false,
            overrideCursor: vi.fn(),
        } as unknown as DrawArgs<MarkerCell>;
        const fills: unknown[] = [];
        vi.spyOn(ctx, "fill").mockImplementation(() => fills.push(ctx.fillStyle));
        const drawAt = (hoverX: number, hoverY = 16) => {
            fills.length = 0;
            markerCellRenderer.draw({ ...args, hoverX, hoverY }, cell);
            return fills[fills.length - 1];
        };

        expect(drawAt(15)).toBe(theme.checkboxBg);
        expect(args.overrideCursor).toHaveBeenCalledWith("default");

        const left = 34 + (drawHandle ? 7 : 0);
        expect(drawAt(left + 1)).toBe(theme.checkboxActiveBg);
        expect(drawAt(left + size - 1, 16 + size / 2 - 1)).toBe(theme.checkboxActiveBg);
        expect(drawAt(left - 1)).toBe(theme.checkboxBg);
        expect(drawAt(left + size + 1)).toBe(theme.checkboxBg);
        expect(drawAt(left + size / 2, 16 + size / 2 + 1)).toBe(theme.checkboxBg);
    });
});
