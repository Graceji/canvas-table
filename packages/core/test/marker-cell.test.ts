import { describe, expect, it, vi } from "vitest";
import { markerCellRenderer } from "../src/cells/marker-cell.js";
import type { DrawArgs } from "../src/cells/cell-types.js";
import { mergeAndRealizeTheme } from "../src/common/styles.js";
import { getDefaultTheme, type Rectangle } from "../src/index.js";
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

describe("行标记功能项内容边界", () => {
    it("checkbox、图标、展开按钮和行号共用内容边界约定", () => {
        const ctx = document.createElement("canvas").getContext("2d")!;
        const theme = mergeAndRealizeTheme(getDefaultTheme(), {
            cellHorizontalPadding: 4,
            cellVerticalPadding: 3,
            checkboxMaxSize: 14,
            markerIconSize: 16,
        });
        const functions = [
            { type: "checkbox", tooltip: "选择" },
            { type: "icon", content: "copy", size: 18 },
            { type: "expand", size: 16 },
            { type: "number" },
        ] as (MarkerCell["functions"][number] & {
            contentBounds?: Rectangle | null;
            layouts?: WeakMap<object, { contentBounds: Rectangle | null } | null>;
        })[];
        const firstNode = { id: 1 };
        const secondNode = { id: 2 };
        const cell: MarkerCell = {
            kind: InnerGridCellKind.Marker,
            allowOverlay: false,
            row: 4,
            drawHandle: false,
            checked: false,
            checkboxStyle: "square",
            markerKind: "both",
            functions,
            meta: { canOpen: true, node: firstNode },
        };
        const args = {
            ctx,
            theme,
            cell,
            rect: { x: 100, y: 200, width: 128, height: 46 },
            hoverAmount: 0,
            highlighted: false,
            spriteManager: { drawSprite: vi.fn() },
        } as unknown as DrawArgs<MarkerCell>;
        markerCellRenderer.draw(args, cell);
        expect(functions.slice(0, 3).map(item => item.contentBounds)).toEqual([
            { x: 8, y: 16, width: 14, height: 14 },
            { x: 40, y: 14, width: 18, height: 18 },
            { x: 64, y: 15, width: 16, height: 16 },
        ]);
        const numberBounds = functions[3].contentBounds!;
        expect(numberBounds.x + numberBounds.width / 2).toBe(109);
        expect(numberBounds.y + numberBounds.height / 2).toBe(23);

        const secondCell = { ...cell, meta: { canOpen: true, node: secondNode } };
        markerCellRenderer.draw({ ...args, cell: secondCell, rect: { ...args.rect, height: 16 } }, secondCell);
        expect(functions[0].layouts?.get(firstNode)?.contentBounds).toEqual({ x: 8, y: 16, width: 14, height: 14 });
        expect(functions[0].layouts?.get(secondNode)?.contentBounds).toEqual({ x: 8, y: 3, width: 10, height: 10 });

        functions[1].visible = false;
        markerCellRenderer.draw(args, cell);
        expect(functions[1].contentBounds).toBeNull();
    });
});
