import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { resolveFrozenColumns } from "../src/common/frozen-columns.js";
import { RenderStateProvider } from "../src/common/render-state-provider.js";
import {
    computeBounds,
    getColumnIndexForX,
    getEffectiveColumns,
    type MappedGridColumn,
} from "../src/internal/data-grid/render/data-grid-lib.js";
import { getSpanBounds, walkColumns, walkGroups } from "../src/internal/data-grid/render/data-grid-render.walk.js";
import { blitLastFrame } from "../src/internal/data-grid/render/data-grid-render.blit.js";
import { GridCellKind, type DataEditorProps, type DataEditorRef, type Item } from "../src/index.js";
import {
    basicProps,
    Context,
    EventedDataEditor,
    prep,
    sendClick,
    standardAfterEach,
    standardBeforeEach,
} from "./test-utils.js";

vi.mock("../src/common/resize-detector.js", () => ({
    useResizeDetector: () => ({ ref: undefined, width: 1000, height: 1000 }),
}));

function mapped(widths: number[], left = 1, right = 2): MappedGridColumn[] {
    return widths.map(
        (width, sourceIndex) =>
            ({
                width,
                sourceIndex,
                title: String(sourceIndex),
                group: "Group",
                sticky: sourceIndex < left,
                stickyRight: sourceIndex >= widths.length - right,
            }) as MappedGridColumn
    );
}

describe("right frozen column geometry", () => {
    test("normalizes counts and releases columns to retain a usable center", () => {
        const cols = Array.from({ length: 6 }, () => ({ width: 100 }));
        expect(resolveFrozenColumns(cols, 1, 3, 350)).toEqual({
            leading: 1,
            trailing: 2,
            leadingWidth: 100,
            trailingWidth: 200,
        });
        expect(resolveFrozenColumns(cols, 2, 4, 80)).toEqual({
            leading: 0,
            trailing: 0,
            leadingWidth: 0,
            trailingWidth: 0,
        });
        expect(resolveFrozenColumns(cols, -3, 100, 1000).trailing).toBe(6);
        expect(resolveFrozenColumns([], 100, 100)).toEqual({
            leading: 0,
            trailing: 0,
            leadingWidth: 0,
            trailingWidth: 0,
        });
        expect(resolveFrozenColumns(cols, NaN, Infinity).trailing).toBe(0);
    });

    test.each([0, -17, -79])("right columns keep their X while the center scrolls by %s", translateX => {
        const cols = mapped([80, 100, 130, 160, 110, 90]);
        const effective = getEffectiveColumns(cols, 2, 500, undefined, translateX);
        const positions: Record<number, number> = {};
        walkColumns(effective, 0, translateX, 0, 36, (c, x) => {
            positions[c.sourceIndex] = x;
        });
        expect(positions[0]).toBe(0);
        expect(positions[4]).toBe(300);
        expect(positions[5]).toBe(410);
        expect(getColumnIndexForX(300, effective, translateX)).toBe(4);
        expect(getColumnIndexForX(499, effective, translateX)).toBe(5);
        for (const col of [4, 5]) {
            const bounds = computeBounds(col, 3, 500, 400, 0, 36, 0, 2, 0, translateX, 0, 20, 1, 0, cols, 32);
            expect(bounds.x).toBe(positions[col]);
            expect(getColumnIndexForX(bounds.x + 10, effective, translateX)).toBe(col);
        }
    });

    test("does not render intervening offscreen columns or duplicate the right suffix", () => {
        const cols = mapped(Array.from({ length: 1000 }, () => 100));
        const effective = getEffectiveColumns(cols, 500, 700, undefined, -20);
        expect(effective.map(c => c.sourceIndex)).toEqual([0, 500, 501, 502, 503, 504, 998, 999]);
    });

    test("a gap before the right region has no cell hit target", () => {
        const cols = mapped([100, 100], 1, 1);
        const effective = getEffectiveColumns(cols, 1, 600);
        expect(getColumnIndexForX(300, effective)).toBe(-1);
        expect(getColumnIndexForX(550, effective)).toBe(1);
    });

    test("all columns can be pinned without a middle column", () => {
        const cols = mapped([80, 90], 0, 2);
        const effective = getEffectiveColumns(cols, 0, 500);
        expect(effective.map(c => c.stickyX)).toEqual([330, 410]);
        expect(getColumnIndexForX(50, effective)).toBe(-1);
        expect(getColumnIndexForX(350, effective)).toBe(0);
    });

    test("group headers split at both pinned boundaries", () => {
        const cols = mapped([100, 100, 100, 100, 100], 1, 1);
        const groups: unknown[] = [];
        walkGroups(getEffectiveColumns(cols, 1, 400, undefined, -20), 400, -20, 30, (span, group, x, _y, width) =>
            groups.push({ span, group, x, width })
        );
        expect(groups).toEqual([
            { span: [0, 0], group: "Group", x: 0, width: 100 },
            { span: [1, 3], group: "Group", x: 100, width: 200 },
            { span: [4, 4], group: "Group", x: 300, width: 100 },
        ]);
        expect(computeBounds(4, -2, 400, 300, 30, 66, 0, 1, 0, -20, 0, 10, 1, 0, cols, 32)).toMatchObject({
            x: 300,
            width: 100,
        });
    });

    test("merged bounds return a separate right fragment", () => {
        const cols = mapped([100, 100, 100, 100], 1, 1);
        const parts = getSpanBounds([1, 3], 400, 36, 100, 32, cols[3], cols);
        expect(parts[2]).toEqual({ x: 400, y: 36, width: 100, height: 32 });
    });

    test("bottom-right cells stay fixed in both axes", () => {
        const cols = mapped([100, 100, 100, 100], 1, 1);
        expect(computeBounds(3, 99, 500, 400, 0, 36, 0, 2, 25, -37, -19, 100, 1, 2, cols, 32)).toMatchObject({
            x: 400,
            y: 368,
            width: 101,
            height: 33,
        });
    });

    test("visible right-column state survives window changes and is released after unpinning", () => {
        const cache = new RenderStateProvider();
        cache.setValue([999, 5], "right");
        cache.setValue([500, 5], "offscreen");
        cache.setWindow({ x: 10, y: 0, width: 5, height: 10 }, 1, [], [999, 1]);
        expect(cache.getValue([999, 5])).toBe("right");
        expect(cache.getValue([500, 5])).toBeUndefined();
        cache.setWindow({ x: 10, y: 0, width: 5, height: 10 }, 1, []);
        expect(cache.getValue([999, 5])).toBeUndefined();
    });

    test.each([false, true])("horizontal blit preserves right pixels, double buffer: %s", doubleBuffer => {
        const canvas = document.createElement("canvas");
        canvas.width = 800;
        canvas.height = 600;
        const ctx = canvas.getContext("2d")!;
        const draw = vi.spyOn(ctx, "drawImage");
        const cols = mapped(
            Array.from({ length: 20 }, () => 100),
            1,
            1
        );
        const result = blitLastFrame(
            ctx,
            canvas,
            undefined,
            undefined,
            {
                cellXOffset: 1,
                cellYOffset: 0,
                translateX: 0,
                translateY: 0,
                mustDrawFocusOnHeader: false,
                mustDrawHighlightRingsOnHeader: false,
                lastBuffer: undefined,
                aBufferScroll: undefined,
                bBufferScroll: undefined,
            },
            1,
            0,
            -20,
            0,
            1,
            800,
            600,
            100,
            36,
            1,
            cols,
            getEffectiveColumns(cols, 1, 800),
            32,
            doubleBuffer
        );
        expect(result.regions).toContainEqual({ x: 680, y: 0, width: 20, height: 600 });
        expect(draw).toHaveBeenLastCalledWith(canvas, 120, 0, 580, 600, 100, 0, 580, 600);
        if (doubleBuffer) expect(draw).toHaveBeenCalledWith(canvas, 700, 0, 100, 600, 700, 0, 100, 600);
    });

    test.each([
        { direction: -1, doubleBuffer: false, bottom: 0, dpr: 1 },
        { direction: 1, doubleBuffer: false, bottom: 0, dpr: 2 },
        { direction: -1, doubleBuffer: true, bottom: 0, dpr: 2 },
        { direction: 1, doubleBuffer: true, bottom: 0, dpr: 1 },
        { direction: -1, doubleBuffer: false, bottom: 2, dpr: 2 },
        { direction: 1, doubleBuffer: false, bottom: 2, dpr: 1 },
        { direction: -1, doubleBuffer: true, bottom: 2, dpr: 1 },
        { direction: 1, doubleBuffer: true, bottom: 2, dpr: 2 },
    ])(
        "vertical blit spans both frozen sides and excludes headers and footer: %j",
        ({ direction, doubleBuffer, bottom, dpr }) => {
            const canvas = document.createElement("canvas");
            canvas.width = 1000 * dpr;
            canvas.height = 600 * dpr;
            const ctx = canvas.getContext("2d")!;
            const draw = vi.spyOn(ctx, "drawImage");
            const cols = mapped(
                Array.from({ length: 12 }, () => 100),
                1,
                8
            );
            const last = {
                cellXOffset: 1,
                cellYOffset: 10,
                translateX: 0,
                translateY: 0,
                mustDrawFocusOnHeader: false,
                mustDrawHighlightRingsOnHeader: false,
                lastBuffer: undefined,
                aBufferScroll: undefined,
                bBufferScroll: undefined,
            };
            const blit = (offsetX: number, offsetY: number, tx: number) =>
                blitLastFrame(
                    ctx,
                    canvas,
                    undefined,
                    undefined,
                    last,
                    offsetX,
                    offsetY,
                    tx,
                    0,
                    bottom,
                    1000,
                    600,
                    100,
                    36,
                    dpr,
                    cols,
                    getEffectiveColumns(cols, offsetX, 1000, undefined, tx),
                    32,
                    doubleBuffer
                );
            const result = blit(1, 10 + direction, 0);
            const copiedHeight = (bottom === 0 ? 531 : 467) * dpr;
            expect(draw).toHaveBeenLastCalledWith(
                canvas,
                0,
                (direction > 0 ? 69 : 37) * dpr,
                1000 * dpr,
                copiedHeight,
                0,
                (direction > 0 ? 37 : 69) * dpr,
                1000 * dpr,
                copiedHeight
            );
            expect(result.regions).toEqual([
                direction > 0
                    ? { x: 0, y: 568 - bottom * 32, width: 1000, height: 32 + bottom * 32 }
                    : { x: 0, y: 36, width: 1000, height: 33 },
            ]);
            if (doubleBuffer && bottom > 0) {
                expect(draw).toHaveBeenCalledWith(
                    canvas,
                    0,
                    536 * dpr,
                    1000 * dpr,
                    64 * dpr,
                    0,
                    536 * dpr,
                    1000 * dpr,
                    64 * dpr
                );
            }
            // 横向窄视口和同时移动两个方向仍走原有全量重绘路径
            draw.mockClear();
            expect(blit(1, 10, -20).regions).toEqual([]);
            expect(draw).not.toHaveBeenCalled();
            expect(blit(1, 11, -20).regions).toEqual([]);
            expect(draw).not.toHaveBeenCalled();
        }
    );
});

const columns = Array.from({ length: 12 }, (_, i) => ({
    id: `c${i}`,
    title: `Column ${i}`,
    width: 100,
    resizable: true,
}));
const textCell = ([col, row]: Item) => ({
    kind: GridCellKind.Text as const,
    data: `${col}:${row}`,
    displayData: `${col}:${row}`,
    allowOverlay: true,
});
const props: DataEditorProps = {
    ...basicProps,
    columns,
    rows: 100,
    onRowAppended: undefined,
    getCellContent: textCell,
    freezeColumns: 1,
    freezeTrailingColumns: 2,
    smoothScrollX: true,
    smoothScrollY: true,
};

describe("right frozen column interactions", () => {
    beforeEach(() => {
        standardBeforeEach();
        vi.useFakeTimers();
    });
    afterEach(() => {
        standardAfterEach();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    function setup(extra: Partial<DataEditorProps> = {}) {
        const ref = React.createRef<DataEditorRef>();
        const result = render(<EventedDataEditor {...props} {...extra} ref={ref} />, { wrapper: Context });
        const scroller = prep()!;
        vi.spyOn(scroller, "scrollWidth", "get").mockReturnValue(1200);
        vi.spyOn(scroller, "scrollHeight", "get").mockReturnValue(3236);
        let scrollX = 0;
        let scrollY = 0;
        vi.spyOn(scroller, "scrollLeft", "get").mockImplementation(() => scrollX);
        vi.spyOn(scroller, "scrollTop", "get").mockImplementation(() => scrollY);
        const scroll = (x: number, y = 0) => {
            scrollX = x;
            scrollY = y;
            fireEvent.scroll(scroller);
        };
        scroll(0);
        return { ref, scroll, scroller, canvas: screen.getByTestId("data-grid-canvas"), ...result };
    }

    test("click and context menu target the right data column after horizontal scroll", () => {
        const onCellClicked = vi.fn();
        const onCellContextMenu = vi.fn();
        const { canvas, scroller, scroll, ref } = setup({ onCellClicked, onCellContextMenu });
        const initial = ref.current!.getBounds(11, 2);
        scroll(173);
        expect(ref.current!.getBounds(11, 2)).toEqual(initial);
        sendClick(canvas, { clientX: 950, clientY: 116 });
        expect(onCellClicked).toHaveBeenCalledWith(
            [11, 2],
            expect.objectContaining({ bounds: expect.objectContaining({ x: 900 }) })
        );
        fireEvent.contextMenu(scroller, { clientX: 950, clientY: 116 });
        expect(onCellContextMenu).toHaveBeenCalledWith([11, 2], expect.anything());
    });

    test("visible regions include right columns and the bottom-right intersection", () => {
        const changed = vi.fn();
        const { scroll } = setup({ freezeTrailingRows: 2, onVisibleRegionChanged: changed });
        scroll(150, 64);
        const [region, , , extras] = changed.mock.calls.at(-1)!;
        expect(region.x + region.width).toBeLessThanOrEqual(10);
        expect(extras.freezeTrailingRegion).toMatchObject({ x: 10, width: 2, y: 2 });
        expect(extras.freezeRegions).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ x: 10, width: 2, y: 2 }),
                { x: 10, y: 98, width: 2, height: 2 },
            ])
        );
    });

    test("scrollTo right cells preserves horizontal position but reveals their row", () => {
        const { ref, scroll } = setup();
        scroll(120);
        vi.mocked(Element.prototype.scrollTo).mockClear();
        act(() => ref.current!.scrollTo(11, 2));
        expect(Element.prototype.scrollTo).not.toHaveBeenCalled();
        act(() => ref.current!.scrollTo({ amount: 11, unit: "cell" }, 80));
        expect(Element.prototype.scrollTo).toHaveBeenCalledWith(
            expect.objectContaining({ left: 120, top: expect.any(Number) })
        );
    });

    test("scrollTo reveals a center cell occluded by the right section", () => {
        const { ref } = setup();
        vi.mocked(Element.prototype.scrollTo).mockClear();
        act(() => ref.current!.scrollTo(9, 0));
        expect(Element.prototype.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ left: 201 }));
    });

    test("right resize handle moves left to grow the column", () => {
        const resize = vi.fn();
        const { canvas } = setup({ onColumnResize: resize });
        fireEvent.mouseDown(canvas, { clientX: 801, clientY: 16, button: 0 });
        fireEvent.pointerMove(canvas, { clientX: 771, clientY: 16, buttons: 1 });
        fireEvent.mouseUp(canvas, { clientX: 771, clientY: 16, button: 0 });
        expect(resize).toHaveBeenCalledWith(expect.objectContaining({ id: "c10" }), 130, 10, 130);
    });

    test("selection extends across the right boundary and delete uses logical columns", () => {
        const selection = vi.fn();
        const edited = vi.fn();
        const { canvas, scroll } = setup({ onGridSelectionChange: selection, onCellEdited: edited });
        scroll(200);
        sendClick(canvas, { clientX: 750, clientY: 52 });
        fireEvent.keyDown(canvas, { key: "ArrowRight", shiftKey: true });
        fireEvent.keyDown(canvas, { key: "ArrowRight", shiftKey: true });
        expect(selection.mock.calls.at(-1)![0].current.range).toMatchObject({ x: 9, width: 3 });
        fireEvent.keyDown(canvas, { key: "Delete" });
        expect(edited.mock.calls.map(call => call[0])).toEqual([
            [9, 0],
            [10, 0],
            [11, 0],
        ]);
    });

    test("keyboard navigation enters and leaves the right section in logical order", () => {
        const selection = vi.fn();
        const { canvas } = setup({ onGridSelectionChange: selection });
        sendClick(canvas, { clientX: 850, clientY: 52 });
        fireEvent.keyDown(canvas, { key: "ArrowRight" });
        expect(selection.mock.calls.at(-1)![0].current.cell).toEqual([11, 0]);
        fireEvent.keyDown(canvas, { key: "ArrowLeft" });
        fireEvent.keyDown(canvas, { key: "ArrowLeft" });
        expect(selection.mock.calls.at(-1)![0].current.cell).toEqual([9, 0]);
    });

    test("right-column editor opens at its pinned position without horizontal scrolling", async () => {
        const target = vi.fn();
        const { canvas, scroll } = setup({
            provideEditor: () => ({
                editor: p => {
                    target(p.target);
                    return <input data-testid="right-editor" />;
                },
            }),
        });
        scroll(145);
        sendClick(canvas, { clientX: 950, clientY: 52 });
        vi.mocked(Element.prototype.scrollTo).mockClear();
        fireEvent.keyDown(canvas, { key: "Enter" });
        await screen.findByTestId("right-editor");
        expect(target).toHaveBeenCalledWith(expect.objectContaining({ x: 900 }));
        expect(Element.prototype.scrollTo).not.toHaveBeenCalled();
    });

    test("right-column updateCells redraws even when its index is far outside the center viewport", () => {
        const getCellContent = vi.fn(textCell);
        const { ref } = setup({
            getCellContent,
            columns: Array.from({ length: 1000 }, (_, i) => ({ ...columns[0], id: `${i}` })),
        });
        vi.useFakeTimers();
        getCellContent.mockClear();
        act(() => {
            ref.current!.updateCells([{ cell: [999, 0] }]);
            vi.advanceTimersByTime(20);
        });
        expect(getCellContent).toHaveBeenCalledWith([999, 0]);
        expect(getCellContent.mock.calls.some(call => call[0][0] === 500)).toBe(false);
    });

    test.each([
        { right: 0, row: 0, spanStart: 10 },
        { right: 2, row: 0, spanStart: 10 },
        { right: 2, row: 99, spanStart: 10 },
        { right: 2, row: 0, spanStart: 9 },
    ])("damage to a merged cell's last column repaints its entire region: %j", ({ right, row, spanStart }) => {
        let value = "before";
        const draws: { value: string; clips: { x: number; width: number }[] }[] = [];
        const { ref, scroll } = setup({
            freezeTrailingColumns: right,
            freezeTrailingRows: row === 99 ? 1 : 0,
            getCellContent: cell =>
                cell[1] === row && cell[0] >= spanStart
                    ? { ...textCell(cell), data: value, displayData: value, span: [spanStart, 11] }
                    : textCell(cell),
            drawCell: (args, drawContent) => {
                if (args.cell.kind === GridCellKind.Text && args.cell.span !== undefined) {
                    const ctx = args.ctx as CanvasRenderingContext2D & {
                        __getClippingRegion(): { type: string; props: { x: number; width: number } }[];
                    };
                    draws.push({
                        value: args.cell.data,
                        clips: ctx
                            .__getClippingRegion()
                            .filter(event => event.type === "rect")
                            .map(event => event.props),
                    });
                }
                drawContent();
            },
        });
        scroll(200);
        vi.useFakeTimers();
        act(() => vi.advanceTimersByTime(50));
        expect(draws.some(draw => draw.value === "before")).toBe(true);
        draws.length = 0;
        value = "after";
        act(() => {
            ref.current!.updateCells([{ cell: [11, row] }]);
            vi.advanceTimersByTime(50);
        });
        expect(draws.length).toBeGreaterThan(0);
        for (const draw of draws) {
            expect(draw.value).toBe("after");
            expect(draw.clips).toContainEqual(expect.objectContaining({ x: 800, width: 200 }));
            // 内容裁剪会扣除左侧边框，每一层裁剪都必须包含整个内容区域
            for (const clip of draw.clips) {
                expect(clip.x).toBeLessThanOrEqual(801);
                expect(clip.x + clip.width).toBeGreaterThanOrEqual(1000);
            }
        }
    });

    test.each(["single-buffer", "double-buffer"] as const)(
        "vertical scrolling redraws only exposed rows with a 100px center: %s",
        renderStrategy => {
            const counts: number[] = [];
            for (const right of [2, 8]) {
                const drawCell = vi.fn();
                const { scroll, unmount } = setup({
                    freezeTrailingColumns: right,
                    drawCell,
                    experimental: { renderStrategy },
                });
                vi.useFakeTimers();
                act(() => vi.advanceTimersByTime(50));
                drawCell.mockClear();
                scroll(0, 32);
                act(() => vi.advanceTimersByTime(50));
                counts.push(drawCell.mock.calls.length);
                unmount();
            }
            expect(counts).toEqual([30, 30]);
        }
    );

    test("right boundary clips a merged cell's public bounds", () => {
        const { ref } = setup({
            getCellContent: cell => ({ ...textCell(cell), span: cell[0] >= 9 ? [9, 11] : undefined }),
        });
        expect(ref.current!.getBounds(10, 0)).toMatchObject({ x: 800, width: 201 });
        expect(ref.current!.getBounds(9, 0)).toMatchObject({ width: 101 });
    });

    test.each([false, true])(
        "merged selection stays within its pinned region with a custom selection provider: %s",
        custom => {
            const selected = vi.fn();
            const getCellContent = (cell: Item) => ({
                ...textCell(cell),
                span: cell[0] >= 9 ? ([9, 11] as const) : undefined,
            });
            const { canvas } = setup({
                getCellContent,
                onGridSelectionChange: selected,
                getCellsForSelection: custom
                    ? rect =>
                          Array.from({ length: rect.height }, (_, y) =>
                              Array.from({ length: rect.width }, (_, x) => getCellContent([rect.x + x, rect.y + y]))
                          )
                    : true,
            });
            sendClick(canvas, { clientX: 850, clientY: 52 });
            fireEvent.keyDown(canvas, { key: "ArrowRight", shiftKey: true });
            expect(selected.mock.calls.at(-1)![0].current.range).toMatchObject({ x: 10, width: 2 });
        }
    );

    test("disabling right pinning restores the scrolling position of the trailing column", () => {
        const { ref, rerender } = setup();
        expect(ref.current!.getBounds(11, 0)).toMatchObject({ x: 900 });
        rerender(<EventedDataEditor {...props} freezeTrailingColumns={0} ref={ref} />);
        expect(ref.current!.getBounds(11, 0)).toMatchObject({ x: 1100 });
    });

    test.each([false, true])("dragging a right column to the center respects a move veto: %s", veto => {
        const moved = vi.fn();
        const { canvas } = setup({ onColumnMoved: moved, onColumnProposeMove: () => !veto });
        fireEvent.mouseDown(canvas, { clientX: 950, clientY: 16, button: 0 });
        fireEvent.pointerMove(canvas, { clientX: 925, clientY: 16, buttons: 1 });
        fireEvent.pointerMove(canvas, { clientX: 650, clientY: 16, buttons: 1 });
        fireEvent.mouseUp(canvas, { clientX: 650, clientY: 16, button: 0 });
        if (veto) expect(moved).not.toHaveBeenCalled();
        else expect(moved).toHaveBeenCalledWith(11, 6);
    });

    test("clicking a right resize edge without moving preserves its width", () => {
        const end = vi.fn();
        const { canvas } = setup({ onColumnResizeEnd: end });
        sendClick(canvas, { clientX: 801, clientY: 16 });
        expect(end).toHaveBeenCalledWith(expect.objectContaining({ id: "c10" }), 100, 10, 100);
    });

    test("row marker offsets do not change right-column data indices", () => {
        const clicked = vi.fn();
        const { canvas, ref } = setup({ rowMarkers: "both", rowMarkerWidth: 32, onCellClicked: clicked });
        sendClick(canvas, { clientX: 950, clientY: 52 });
        expect(clicked).toHaveBeenCalledWith([11, 0], expect.anything());
        expect(ref.current!.getBounds(11, 0)).toMatchObject({ x: 900 });
    });

    test("right filter headers and grouped headers use the pinned coordinates", () => {
        const hovered = vi.fn();
        const { canvas, ref, scroll } = setup({
            columns: columns.map(c => ({ ...c, group: "Group" })),
            showFilter: true,
            filterHeight: 30,
            getFilterCellContent: col => textCell([col, -3]),
            onItemHovered: hovered,
        });
        scroll(170);
        expect(ref.current!.getBounds(11, -2)).toMatchObject({ x: 800, width: 200 });
        fireEvent.pointerMove(canvas, { clientX: 950, clientY: 80 });
        expect(hovered).toHaveBeenCalledWith(expect.objectContaining({ kind: "filterHeader", location: [11, -3] }));
        expect(ref.current!.getBounds(11, 0)).toMatchObject({ x: 900, y: 98 });
    });

    test("right row spans retain their anchor when scrolled partially under the header", () => {
        const { ref, scroll } = setup({
            getCellContent: cell => ({
                ...textCell(cell),
                rowSpan: cell[0] === 11 ? 3 : undefined,
                rowSpanOffset: cell[0] === 11 ? cell[1] % 3 : undefined,
            }),
        });
        scroll(160, 32);
        expect(ref.current!.getBounds(11, 1)).toMatchObject({ x: 900, y: 4, height: 97 });
    });

    test("changing only the bottom freeze count updates right-column visible regions", () => {
        const changed = vi.fn();
        const { rerender, ref } = setup({ onVisibleRegionChanged: changed });
        changed.mockClear();
        rerender(<EventedDataEditor {...props} freezeTrailingRows={2} onVisibleRegionChanged={changed} ref={ref} />);
        expect(changed.mock.calls.at(-1)![3].freezeRegions).toContainEqual({ x: 10, y: 98, width: 2, height: 2 });
    });

    test("strict mode redraws right and bottom-right cells", () => {
        const getCellContent = vi.fn(textCell);
        const { ref, scroll } = setup({ getCellContent, experimental: { strict: true }, freezeTrailingRows: 2 });
        scroll(125, 320);
        vi.useFakeTimers();
        getCellContent.mockClear();
        act(() => {
            ref.current!.updateCells([{ cell: [11, 12] }, { cell: [11, 99] }]);
            vi.advanceTimersByTime(30);
        });
        expect(getCellContent).toHaveBeenCalledWith([11, 12]);
        expect(getCellContent).toHaveBeenCalledWith([11, 99]);
    });

    test("copy and paste across the right boundary use logical data order", async () => {
        const edited = vi.fn();
        const { canvas, scroll } = setup({ onPaste: true, onCellEdited: edited });
        vi.spyOn(document, "activeElement", "get").mockReturnValue(canvas);
        scroll(200);
        sendClick(canvas, { clientX: 750, clientY: 52 });
        fireEvent.keyDown(canvas, { key: "ArrowRight", shiftKey: true });
        fireEvent.keyDown(canvas, { key: "ArrowRight", shiftKey: true });
        await act(async () => {
            fireEvent.copy(window);
        });
        expect(navigator.clipboard.writeText).toHaveBeenCalledWith("9:0\t10:0\t11:0");
        vi.mocked(navigator.clipboard.readText).mockResolvedValue("A\tB\tC");
        await act(async () => {
            fireEvent.paste(window);
        });
        expect(edited.mock.calls.map(call => [call[0], call[1].data])).toEqual([
            [[9, 0], "A"],
            [[10, 0], "B"],
            [[11, 0], "C"],
        ]);
    });

    test("the right fill handle extends the original column downwards", () => {
        const fill = vi.fn();
        const { canvas } = setup({ fillHandle: true, onFillPattern: fill });
        sendClick(canvas, { clientX: 850, clientY: 52 });
        fireEvent.mouseDown(canvas, { clientX: 899, clientY: 67, button: 0 });
        fireEvent.pointerMove(canvas, { clientX: 880, clientY: 148, buttons: 1 });
        fireEvent.mouseUp(canvas, { clientX: 880, clientY: 148, button: 0 });
        expect(fill).toHaveBeenCalledWith(
            expect.objectContaining({
                patternSource: { x: 10, y: 0, width: 1, height: 1 },
                fillDestination: { x: 10, y: 0, width: 1, height: 4 },
            })
        );
    });
});
