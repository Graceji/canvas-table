import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { type DataEditorProps, type DataEditorRef, type Item, GridCellKind, getDefaultTheme } from "../src/index.js";
import { mergeAndRealizeTheme } from "../src/common/styles.js";
import {
    computeBounds,
    getColumnIndexForX,
    getEffectiveColumns,
    type MappedGridColumn,
} from "../src/internal/data-grid/render/data-grid-lib.js";
import { getSpanBounds, walkGroups } from "../src/internal/data-grid/render/data-grid-render.walk.js";
import { drawGridLines } from "../src/internal/data-grid/render/data-grid-render.lines.js";
import ImageWindowLoaderImpl from "../src/common/image-window-loader.js";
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

// 快照由右固定改动前的版本生成，禁止使用候选版本更新兼容性基准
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
const mapped = (left: number): MappedGridColumn[] =>
    columns.map(
        (c, sourceIndex) =>
            ({
                ...c,
                sourceIndex,
                sticky: sourceIndex < left,
                group: `Group ${Math.floor(sourceIndex / 4)}`,
            }) as MappedGridColumn
    );
const compact = (value: unknown) => JSON.stringify(value);

describe("legacy geometry compatibility", () => {
    test.each([0, 1, 2])("virtualization and hit targets with %i left columns", left => {
        const cases = [0, 2, 8, 12].flatMap(offset =>
            [0, -19, 20].map(tx => {
                const effective = getEffectiveColumns(mapped(left), offset, 450, undefined, tx);
                const groups: unknown[] = [];
                walkGroups(effective, 450, tx, 30, (...args) => groups.push(args));
                return {
                    offset,
                    tx,
                    columns: effective.map(c => c.sourceIndex),
                    groups,
                    hits: [-1, 0, 19, 99, 100, 199, 200, 449, 451].map(x => getColumnIndexForX(x, effective, tx)),
                };
            })
        );
        expect(cases.map(compact)).toMatchSnapshot();
    });

    test.each([0, 1, 2])("merged cells and grouped bounds with %i left columns", left => {
        const cols = mapped(left);
        const cases = [
            [0, 0],
            [0, 1],
            [0, 3],
            [1, 3],
            [2, 5],
        ].flatMap(span =>
            span.map(col => ({
                span,
                col,
                parts: getSpanBounds(span as unknown as Item, 200, 36, 100, 32, cols[col], cols).slice(0, 2),
                group: computeBounds(col, -2, 450, 200, 30, 66, 0, 2, 0, -19, 0, 10, left, 0, cols, 32),
            }))
        );
        expect(cases.map(compact)).toMatchSnapshot();
    });

    test.each([0, 1, 2])("grid lines and border callbacks with %i left columns", left => {
        const ctx = document.createElement("canvas").getContext("2d")!;
        const border = vi.fn((col: number) => col % 2 === 0);
        const effective = getEffectiveColumns(mapped(left), 5, 450, undefined, -19);
        const move = vi.spyOn(ctx, "moveTo");
        const line = vi.spyOn(ctx, "lineTo");
        drawGridLines(
            ctx,
            effective,
            2,
            -19,
            -7,
            450,
            160,
            undefined,
            undefined,
            30,
            66,
            () => 32,
            undefined,
            border,
            () => true,
            1,
            100,
            mergeAndRealizeTheme(getDefaultTheme())
        );
        expect({ borders: border.mock.calls, move: move.mock.calls, line: line.mock.calls }).toMatchSnapshot();
    });
});

describe.each([undefined, 0])("legacy interactions with right count %s", freezeTrailingColumns => {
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
        const imageWindowLoader = new ImageWindowLoaderImpl();
        const windowChanged = vi.spyOn(imageWindowLoader, "setWindow");
        const rendered = render(
            <EventedDataEditor
                {...basicProps}
                columns={columns}
                rows={100}
                onRowAppended={undefined}
                getCellContent={textCell}
                smoothScrollX={true}
                smoothScrollY={true}
                {...{ freezeTrailingColumns }}
                {...extra}
                imageWindowLoader={imageWindowLoader}
                ref={ref}
            />,
            { wrapper: Context }
        );
        const scroller = prep()!;
        vi.spyOn(scroller, "scrollWidth", "get").mockReturnValue(2000);
        vi.spyOn(scroller, "scrollHeight", "get").mockReturnValue(4000);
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
        return { ...rendered, ref, scroll, scroller, windowChanged, canvas: screen.getByTestId("data-grid-canvas") };
    }

    test.each([-3, 0, 3])("column resize preserves edge tolerance at offset %i", delta => {
        const resize = vi.fn();
        const end = vi.fn();
        const { canvas } = setup({ freezeColumns: 1, onColumnResize: resize, onColumnResizeEnd: end });
        fireEvent.mouseDown(canvas, { clientX: 300 + delta, clientY: 16, button: 0 });
        fireEvent.pointerMove(canvas, { clientX: 330, clientY: 16, buttons: 1 });
        fireEvent.mouseUp(canvas, { clientX: 330, clientY: 16, button: 0 });
        expect(resize).toHaveBeenCalled();
        expect({ resize: resize.mock.calls, end: end.mock.calls }).toMatchSnapshot();
    });

    test.each([0, 2])("scroll, visible regions, bounds and image cache with %i left columns", freezeColumns => {
        const changed = vi.fn();
        const { scroll, ref, windowChanged } = setup({
            freezeColumns,
            freezeTrailingRows: 1,
            onVisibleRegionChanged: changed,
        });
        const results: unknown[] = [];
        for (const x of [0, 173, 200, 1600]) {
            scroll(x, 64);
            const call = changed.mock.calls.at(-1)!;
            results.push({
                x,
                visible: call,
                bounds: [0, 2, 11].map(col => ref.current!.getBounds(col, 99)),
                cache: windowChanged.mock.calls.at(-1),
            });
        }
        expect(results.map(compact)).toMatchSnapshot();
    });

    test("selection, keyboard, delete and context menu retain logical indices", () => {
        const selection = vi.fn();
        const edited = vi.fn();
        const menu = vi.fn();
        const { canvas, scroller, scroll } = setup({
            freezeColumns: 1,
            onGridSelectionChange: selection,
            onCellEdited: edited,
            onCellContextMenu: menu,
        });
        scroll(173, 64);
        sendClick(canvas, { clientX: 250, clientY: 84 });
        fireEvent.keyDown(canvas, { key: "ArrowRight", shiftKey: true });
        fireEvent.keyDown(canvas, { key: "ArrowDown", shiftKey: true });
        fireEvent.keyDown(canvas, { key: "Delete" });
        fireEvent.contextMenu(scroller, { clientX: 250, clientY: 84 });
        expect(edited).toHaveBeenCalled();
        expect({
            selection: selection.mock.calls.map(c => c[0].current),
            edited: edited.mock.calls,
            menu: menu.mock.calls.map(c => [c[0], c[1].bounds]),
        }).toMatchSnapshot();
    });

    test("scrollTo retains frozen row and column semantics", () => {
        const { ref, scroll } = setup({ freezeColumns: 1, freezeTrailingRows: 1 });
        scroll(173, 64);
        vi.mocked(Element.prototype.scrollTo).mockClear();
        for (const col of [0, 2, 11, { amount: 0, unit: "cell" as const }]) {
            act(() => ref.current!.scrollTo(col, 99));
        }
        expect(vi.mocked(Element.prototype.scrollTo).mock.calls).toMatchSnapshot();
    });

    test("editor location after horizontal scrolling is unchanged", async () => {
        const target = vi.fn();
        const { canvas, scroll } = setup({
            freezeColumns: 1,
            provideEditor: () => ({
                editor: p => {
                    target(p.target);
                    return <input data-testid="legacy-editor" />;
                },
            }),
        });
        scroll(173);
        sendClick(canvas, { clientX: 250, clientY: 52 });
        fireEvent.keyDown(canvas, { key: "Enter" });
        await screen.findByTestId("legacy-editor");
        expect(target.mock.calls.at(-1)).toMatchSnapshot();
    });

    test.each([false, true])("column dragging retains move and veto behavior: %s", veto => {
        const moved = vi.fn();
        const { canvas } = setup({ freezeColumns: 1, onColumnMoved: moved, onColumnProposeMove: () => !veto });
        fireEvent.mouseDown(canvas, { clientX: 250, clientY: 16, button: 0 });
        fireEvent.pointerMove(canvas, { clientX: 275, clientY: 16, buttons: 1 });
        fireEvent.pointerMove(canvas, { clientX: 650, clientY: 16, buttons: 1 });
        fireEvent.mouseUp(canvas, { clientX: 650, clientY: 16, button: 0 });
        expect(moved.mock.calls).toEqual(veto ? [] : [[2, 6]]);
    });

    test("row dragging preserves row marker and destination indices", () => {
        const moved = vi.fn();
        const { canvas } = setup({ freezeColumns: 1, rowMarkers: "both", rowMarkerWidth: 32, onRowMoved: moved });
        fireEvent.mouseDown(canvas, { clientX: 16, clientY: 52, button: 0 });
        fireEvent.pointerMove(canvas, { clientX: 16, clientY: 90, buttons: 1 });
        fireEvent.pointerMove(canvas, { clientX: 16, clientY: 180, buttons: 1 });
        fireEvent.mouseUp(canvas, { clientX: 16, clientY: 180, button: 0 });
        expect(moved).toHaveBeenCalledWith(0, 4);
    });

    test("copy and paste after scrolling retain data order", async () => {
        const edited = vi.fn();
        const { canvas, scroll } = setup({ freezeColumns: 1, onPaste: true, onCellEdited: edited });
        vi.spyOn(document, "activeElement", "get").mockReturnValue(canvas);
        scroll(200);
        sendClick(canvas, { clientX: 250, clientY: 52 });
        fireEvent.keyDown(canvas, { key: "ArrowRight", shiftKey: true });
        await act(async () => {
            fireEvent.copy(window);
        });
        expect(navigator.clipboard.writeText).toHaveBeenCalledWith("4:0\t5:0");
        vi.mocked(navigator.clipboard.readText).mockResolvedValue("A\tB");
        await act(async () => {
            fireEvent.paste(window);
        });
        expect(edited.mock.calls.map(call => [call[0], call[1].data])).toEqual([
            [[4, 0], "A"],
            [[5, 0], "B"],
        ]);
    });

    test("fill handle preserves source and destination ranges", () => {
        const fill = vi.fn();
        const { canvas } = setup({ freezeColumns: 1, fillHandle: true, onFillPattern: fill });
        sendClick(canvas, { clientX: 250, clientY: 52 });
        fireEvent.mouseDown(canvas, { clientX: 299, clientY: 67, button: 0 });
        fireEvent.pointerMove(canvas, { clientX: 280, clientY: 148, buttons: 1 });
        fireEvent.mouseUp(canvas, { clientX: 280, clientY: 148, button: 0 });
        expect(fill).toHaveBeenCalledWith(
            expect.objectContaining({
                patternSource: { x: 2, y: 0, width: 1, height: 1 },
                fillDestination: { x: 2, y: 0, width: 1, height: 4 },
            })
        );
    });

    test("filter headers and vertical merges preserve coordinates", () => {
        const hovered = vi.fn();
        const { canvas, ref, scroll } = setup({
            freezeColumns: 1,
            columns: columns.map(c => ({ ...c, group: "Group" })),
            showFilter: true,
            filterHeight: 30,
            getFilterCellContent: col => textCell([col, -3]),
            onItemHovered: hovered,
            getCellContent: cell => ({ ...textCell(cell), rowSpan: 3, rowSpanOffset: cell[1] % 3 }),
        });
        scroll(170, 32);
        fireEvent.pointerMove(canvas, { clientX: 250, clientY: 80 });
        expect(hovered).toHaveBeenCalledWith(expect.objectContaining({ kind: "filterHeader", location: [4, -3] }));
        expect({ group: ref.current!.getBounds(4, -2), cell: ref.current!.getBounds(4, 1) }).toMatchSnapshot();
    });
});
