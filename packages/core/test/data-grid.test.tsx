import * as React from "react";
import { render, fireEvent, screen, cleanup, act } from "@testing-library/react";
import DataGrid, { type DataGridProps, type DataGridRef } from "../src/internal/data-grid/data-grid.js";
import { CompactSelection, GridCellKind, type CustomCell } from "../src/internal/data-grid/data-grid-types.js";
import { getDefaultTheme } from "../src/index.js";
import { AllCellRenderers } from "../src/cells/index.js";
import { vi, expect, describe, test, beforeEach, afterEach } from "vitest";
import ImageWindowLoaderImpl from "../src/common/image-window-loader.js";
import { mergeAndRealizeTheme } from "../src/common/styles.js";
import { standardBeforeEach } from "./test-utils.js";

const basicProps: DataGridProps = {
    cellXOffset: 0,
    cellYOffset: 0,
    headerIcons: undefined,
    isDraggable: undefined,
    onCanvasBlur: () => undefined,
    onCanvasFocused: () => undefined,
    onCellFocused: () => undefined,
    onContextMenu: () => undefined,
    onDragEnd: () => undefined,
    onDragLeave: () => undefined,
    onDragOverCell: () => undefined,
    onDragStart: () => undefined,
    onDrop: () => undefined,
    onHeaderIndicatorClick: () => undefined,
    onItemHovered: () => undefined,
    onKeyDown: () => undefined,
    onKeyUp: () => undefined,
    onMouseDown: () => undefined,
    onMouseMoveRaw: () => undefined,
    onMouseUp: () => undefined,
    smoothScrollX: undefined,
    smoothScrollY: undefined,
    allowResize: undefined,
    canvasRef: undefined,
    disabledRows: undefined,
    eventTargetRef: undefined,
    fillHandle: undefined,
    fixedShadowX: undefined,
    fixedShadowY: undefined,
    getGroupDetails: undefined,
    getRowThemeOverride: undefined,
    highlightRegions: undefined,
    imageWindowLoader: new ImageWindowLoaderImpl(),
    onHeaderMenuClick: undefined,
    prelightCells: undefined,
    translateX: undefined,
    translateY: undefined,
    dragAndDropState: undefined,
    drawFocusRing: true,
    drawHeader: undefined,
    drawCell: undefined,
    isFocused: true,
    experimental: undefined,
    columns: [
        {
            title: "A",
            width: 150,
        },
        {
            title: "B",
            width: 160,
        },
        {
            title: "C",
            width: 170,
        },
        {
            title: "D",
            width: 180,
        },
        {
            title: "E",
            width: 190,
        },
    ],
    isFilling: false,
    enableGroups: false,
    theme: mergeAndRealizeTheme(getDefaultTheme()),
    freezeColumns: 0,
    selection: {
        current: undefined,
        rows: CompactSelection.empty(),
        columns: CompactSelection.empty(),
    },
    firstColAccessible: true,
    onMouseMove: () => undefined,
    getCellContent: cell => ({
        kind: GridCellKind.Text,
        allowOverlay: false,
        data: `${cell[0]},${cell[1]}`,
        displayData: `${cell[0]},${cell[1]}`,
    }),
    groupHeaderHeight: 0,
    headerHeight: 36,
    accessibilityHeight: 50,
    height: 1000,
    width: 1000,
    isDragging: false,
    isResizing: false,
    resizeColumn: undefined,
    freezeTrailingRows: 0,
    hasAppendRow: false,
    rowHeight: 32,
    rows: 1000,
    verticalBorder: () => true,
    horizontalBorder: () => true,
    getCellRenderer: cell => {
        if (cell.kind === GridCellKind.Custom) return undefined;
        return AllCellRenderers.find(x => x.kind === cell.kind) as any;
    },
    resizeIndicator: "full",
};

const customHoverCell: CustomCell = {
    kind: GridCellKind.Custom,
    allowOverlay: false,
    data: {},
    copyData: "",
};

const customHoverRenderer = {
    kind: GridCellKind.Custom,
    isMatch: (cell: CustomCell): cell is CustomCell => cell.kind === GridCellKind.Custom,
    draw: () => undefined,
    needsHoverPosition: true,
};

const rowSpanCellContent: DataGridProps["getCellContent"] = cell => {
    if (cell[0] === 0 && cell[1] < 3) {
        return {
            kind: GridCellKind.Text,
            allowOverlay: false,
            data: "Group A",
            displayData: "Group A",
            rowSpan: 3,
            rowSpanOffset: cell[1],
        };
    }

    return {
        kind: GridCellKind.Text,
        allowOverlay: false,
        data: `${cell[0]},${cell[1]}`,
        displayData: `${cell[0]},${cell[1]}`,
    };
};

const expectedRowSpanBounds = {
    x: 0,
    y: 36,
    width: 151,
    height: 97,
};

const spanAndRowSpanCellContent: DataGridProps["getCellContent"] = cell => {
    if ((cell[0] === 1 || cell[0] === 2) && cell[1] >= 1 && cell[1] < 4) {
        return {
            kind: GridCellKind.Text,
            allowOverlay: false,
            data: "Merged",
            displayData: "Merged",
            span: [1, 2],
            rowSpan: 3,
            rowSpanOffset: cell[1] - 1,
        };
    }

    return {
        kind: GridCellKind.Text,
        allowOverlay: false,
        data: `${cell[0]},${cell[1]}`,
        displayData: `${cell[0]},${cell[1]}`,
    };
};

const expectedSpanAndRowSpanBounds = {
    x: 150,
    y: 68,
    width: 331,
    height: 97,
};

const dataGridCanvasId = "data-grid-canvas";
describe("data-grid", () => {
    beforeEach(() => {
        standardBeforeEach();

        Element.prototype.getBoundingClientRect = () => ({
            bottom: 1000,
            height: 1000,
            left: 0,
            right: 1000,
            top: 0,
            width: 1000,
            x: 0,
            y: 0,
            toJSON: () => "",
        });
        Image.prototype.decode = vi.fn();
    });

    afterEach(() => {
        cleanup();
    });

    test("Emits mouse down", () => {
        const spy = vi.fn();
        render(<DataGrid {...basicProps} onMouseDown={spy} />);

        fireEvent.pointerDown(screen.getByTestId(dataGridCanvasId), {
            clientX: 300, // Col B
            clientY: 36 + 32 + 16, // Row 1 (0 indexed)
        });

        fireEvent.pointerUp(screen.getByTestId(dataGridCanvasId), {
            clientX: 300, // Col B
            clientY: 36 + 32 + 16, // Row 1 (0 indexed)
        });

        fireEvent.click(screen.getByTestId(dataGridCanvasId), {
            clientX: 300, // Col B
            clientY: 36 + 32 + 16, // Row 1 (0 indexed)
        });

        expect(spy).toHaveBeenCalled();
        expect(spy).toHaveBeenCalledWith(
            expect.objectContaining({
                location: [1, 1],
                kind: "cell",
            })
        );
    });

    test("OOB mouse down", () => {
        const spy = vi.fn();
        render(<DataGrid {...basicProps} onMouseDown={spy} />);

        fireEvent.pointerDown(screen.getByTestId(dataGridCanvasId), {
            clientX: 990, // Col B
            clientY: 36 + 32 + 16, // Row 1 (0 indexed)
        });

        expect(spy).toHaveBeenCalled();
        expect(spy).toHaveBeenCalledWith(
            expect.objectContaining({
                kind: "out-of-bounds",
            })
        );
    });

    test("Emits mouse up", () => {
        const spy = vi.fn();
        render(<DataGrid {...basicProps} onMouseUp={spy} />);

        fireEvent.pointerDown(screen.getByTestId(dataGridCanvasId), {
            clientX: 300, // Col B
            clientY: 36 + 32 * 5 + 16, // Row 5 (0 indexed)
        });

        fireEvent.pointerUp(screen.getByTestId(dataGridCanvasId), {
            clientX: 300, // Col B
            clientY: 36 + 32 * 5 + 16, // Row 5 (0 indexed)
        });

        fireEvent.click(screen.getByTestId(dataGridCanvasId), {
            clientX: 300, // Col B
            clientY: 36 + 32 * 5 + 16, // Row 5 (0 indexed)
        });

        expect(spy).toHaveBeenCalledWith(
            expect.objectContaining({
                location: [1, 5],
                kind: "cell",
                localEventX: 150,
                localEventY: 16,
            }),
            false
        );
    });

    test("Does not emit mousedown/up over header menu", () => {
        const downSpy = vi.fn();
        const upSpy = vi.fn();

        render(
            <DataGrid
                {...basicProps}
                columns={basicProps.columns.map(c => ({ ...c, hasMenu: true }))}
                onMouseUp={upSpy}
                onMouseDown={downSpy}
            />
        );

        const el = screen.getByTestId(dataGridCanvasId);
        fireEvent.pointerDown(el, {
            clientX: 140,
            clientY: 18,
        });

        fireEvent.pointerUp(el, {
            clientX: 140,
            clientY: 18,
        });

        expect(downSpy).not.toBeCalled();
        expect(upSpy).not.toBeCalled();
    });

    test("Redraws and hit-tests the body when the filter row is hidden and shown", () => {
        const firstRowDrawnAt = vi.fn();
        const hovered = vi.fn();
        const drawCell: DataGridProps["drawCell"] = ({ col, row, rect }) => {
            if (col === 0 && row === 0) firstRowDrawnAt(rect.y);
        };
        const props = {
            ...basicProps,
            rows: 4,
            freezeTrailingRows: 1,
            filterHeight: 20,
            drawCell,
            onItemHovered: hovered,
        };
        const { rerender } = render(<DataGrid {...props} showFilter />);
        const canvas = screen.getByTestId(dataGridCanvasId);
        expect(firstRowDrawnAt).toHaveBeenLastCalledWith(56);

        for (const [showFilter, filterHeight] of [
            [false, 20],
            [true, 20],
            [true, 32],
        ] as const) {
            firstRowDrawnAt.mockClear();
            rerender(<DataGrid {...props} showFilter={showFilter} filterHeight={filterHeight} />);
            expect(firstRowDrawnAt).toHaveBeenCalledWith(36 + (showFilter ? filterHeight : 0));

            fireEvent.pointerMove(canvas, { clientX: 50, clientY: 46 });
            expect(hovered).toHaveBeenLastCalledWith(expect.objectContaining({ location: [0, showFilter ? -3 : 0] }));
            fireEvent.pointerMove(canvas, { clientX: 50, clientY: 985 });
            expect(hovered).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "cell", location: [0, 3] }));
        }
    });

    test("Cell hovered", () => {
        const spy = vi.fn();

        render(<DataGrid {...basicProps} onItemHovered={spy} />);

        const el = screen.getByTestId(dataGridCanvasId);
        fireEvent.pointerMove(el, {
            clientX: 350, // Col C
            clientY: 36 + 32 * 5 + 16, // Row 5 (0 indexed)
        });

        expect(spy).toBeCalledWith(
            expect.objectContaining({
                kind: "cell",
                location: [2, 5],
            })
        );
    });

    test("Cell hover refires within same hover-position cell when local position changes", () => {
        const spy = vi.fn();

        render(
            <DataGrid
                {...basicProps}
                getCellContent={() => customHoverCell}
                getCellRenderer={cell =>
                    cell.kind === GridCellKind.Custom ? (customHoverRenderer as any) : basicProps.getCellRenderer(cell)
                }
                onItemHovered={spy}
            />
        );

        const el = screen.getByTestId(dataGridCanvasId);
        fireEvent.pointerMove(el, {
            clientX: 350,
            clientY: 36 + 32 * 5 + 16,
        });

        fireEvent.pointerMove(el, {
            clientX: 351,
            clientY: 36 + 32 * 5 + 16,
        });

        expect(spy).toHaveBeenCalledTimes(2);
        expect(spy.mock.calls[1][0]).toEqual(
            expect.objectContaining({
                kind: "cell",
                location: [2, 5],
            })
        );
        expect(spy.mock.calls[1][0].localEventX).not.toBe(spy.mock.calls[0][0].localEventX);
    });

    test("Cell hover does not refire within same non-hover-position cell", () => {
        const spy = vi.fn();

        render(<DataGrid {...basicProps} onItemHovered={spy} />);

        const el = screen.getByTestId(dataGridCanvasId);
        fireEvent.pointerMove(el, {
            clientX: 350,
            clientY: 36 + 32 * 5 + 16,
        });

        fireEvent.pointerMove(el, {
            clientX: 351,
            clientY: 36 + 32 * 5 + 16,
        });

        expect(spy).toHaveBeenCalledTimes(1);
    });

    test("Cell is not hovered when target is not data grid", () => {
        const spy = vi.fn();

        render(
            <>
                <DataGrid {...basicProps} onItemHovered={spy} />
                <div
                    data-testid="outside-element"
                    style={{
                        position: "absolute",
                        width: "100vh",
                        height: "100vh",
                    }}
                />
            </>
        );

        const outsideElement = screen.getByTestId("outside-element");
        fireEvent.pointerMove(outsideElement, {
            clientX: 350, // Col C
            clientY: 36 + 32 * 5 + 16, // Row 5 (0 indexed)
        });

        expect(spy).not.toHaveBeenCalled();
    });

    test("Header hovered", () => {
        const spy = vi.fn();

        render(<DataGrid {...basicProps} onItemHovered={spy} />);

        const el = screen.getByTestId(dataGridCanvasId);
        fireEvent.pointerMove(el, {
            clientX: 350, // Col C
            clientY: 16, // Header
        });

        expect(spy).toBeCalledWith(
            expect.objectContaining({
                kind: "header",
                location: [2, -1],
            })
        );
    });

    test("未提交的渲染不会改变当前鼠标样式", () => {
        const target = document.createElement("div");
        document.body.append(target);
        const eventTargetRef = { current: target };
        const pending = new Promise<never>(() => undefined);
        const SuspendedUpdate = () => {
            throw pending;
        };
        let startPendingUpdate = () => undefined;
        const Example = () => {
            const [pendingDrag, setPendingDrag] = React.useState(false);
            startPendingUpdate = () => React.startTransition(() => setPendingDrag(true));
            return (
                <React.Suspense fallback={null}>
                    <DataGrid {...basicProps} eventTargetRef={eventTargetRef} isDragging={pendingDrag} />
                    {pendingDrag && <SuspendedUpdate />}
                </React.Suspense>
            );
        };

        try {
            render(<Example />);
            fireEvent.pointerMove(target, { clientX: 30, clientY: 16 });
            expect(target.style.cursor).toBe("pointer");
            act(() => startPendingUpdate());
            // 悬浮状态仍是已提交的表头，不能被等待中的渲染改成拖拽光标
            expect(target.style.cursor).toBe("pointer");
            fireEvent.pointerMove(target, { clientX: 80, clientY: 52 });
            expect(target.style.cursor).toBe("default");
        } finally {
            target.remove();
        }
    });

    test("Header hovered when scrolled", () => {
        const spy = vi.fn();

        render(
            <DataGrid {...basicProps} groupHeaderHeight={32} enableGroups={true} cellYOffset={10} onItemHovered={spy} />
        );

        const el = screen.getByTestId(dataGridCanvasId);
        fireEvent.pointerMove(el, {
            clientX: 350, // Col C
            clientY: 46, // Header
        });

        expect(spy).toBeCalledWith(
            expect.objectContaining({
                kind: "header",
                location: [2, -1],
            })
        );
    });

    test.each([0, 22, 44])("跨层表头的点击与悬浮边界覆盖完整高度，分组高度为 %s", groupHeight => {
        const onMouseUp = vi.fn();
        const onItemHovered = vi.fn();
        const ref = React.createRef<DataGridRef>();
        const headerHeight = 24;
        const totalHeaderHeight = headerHeight + groupHeight;
        const canvasRef = React.createRef<HTMLCanvasElement>();

        render(
            <DataGrid
                {...basicProps}
                ref={ref}
                canvasRef={canvasRef}
                columns={[
                    { title: "#", width: 60, rowMarker: "square" },
                    { title: "资产", width: 150, group: "资产信息" },
                ]}
                hasRowMarkers={true}
                enableGroups={groupHeight > 0}
                groupHeaderHeight={groupHeight}
                headerHeight={headerHeight}
                showFilter={true}
                filterHeight={22}
                onMouseUp={onMouseUp}
                onItemHovered={onItemHovered}
            />
        );

        const canvas = screen.getByTestId(dataGridCanvasId);
        const expectedBounds = { x: 0, y: 0, width: 61, height: totalHeaderHeight };
        expect(ref.current?.getBounds(0, -1)).toEqual(expectedBounds);

        // 逐一覆盖 checkbox 四角，尤其是低于单层表头高度的右下角
        for (const [x, y] of [
            [38, totalHeaderHeight / 2 - 6],
            [50, totalHeaderHeight / 2 - 6],
            [38, totalHeaderHeight / 2 + 6],
            [50, totalHeaderHeight / 2 + 6],
        ]) {
            fireEvent.pointerMove(canvas, { clientX: x, clientY: y });
            fireEvent.mouseDown(canvas, { clientX: x, clientY: y });
            fireEvent.mouseUp(canvas, { clientX: x, clientY: y });
            expect(onMouseUp).toHaveBeenLastCalledWith(
                expect.objectContaining({ kind: "header", location: [0, -1], bounds: expectedBounds }),
                false,
                expect.anything()
            );
            expect(onItemHovered).toHaveBeenLastCalledWith(
                expect.objectContaining({ kind: "header", bounds: expectedBounds })
            );
            expect(canvas.style.cursor).toBe("pointer");
        }

        // 分组内普通表头和筛选行仍保持各自的高度与起点
        expect(ref.current?.getBounds(1, -1)).toEqual({
            x: 60,
            y: groupHeight,
            width: 151,
            height: headerHeight,
        });
        expect(ref.current?.getBounds(0, -3)).toEqual({
            x: 0,
            y: totalHeaderHeight,
            width: 61,
            height: 22,
        });
    });

    test("Group header hovered", () => {
        const spy = vi.fn();

        render(<DataGrid {...basicProps} onItemHovered={spy} enableGroups={true} groupHeaderHeight={28} />);

        const el = screen.getByTestId(dataGridCanvasId);
        fireEvent.pointerMove(el, {
            clientX: 350, // Col C
            clientY: 14, // Header
        });

        expect(spy).toBeCalledWith(
            expect.objectContaining({
                kind: "group-header",
                location: [2, -2],
            })
        );
    });

    test("Simple damage", () => {
        const spy = vi.fn(basicProps.getCellContent);
        const ref = React.createRef<DataGridRef>();

        render(<DataGrid ref={ref} {...basicProps} getCellContent={spy} enableGroups={true} groupHeaderHeight={28} />);

        spy.mockClear();
        expect(spy).not.toBeCalled();
        ref.current?.damage([{ cell: [1, 1] }]);
        expect(spy).toBeCalled();
    });

    test("Row-span damage falls back to a full redraw", () => {
        const spy = vi.fn((cell: readonly [number, number]) => {
            if (cell[0] === 0 && cell[1] < 3) {
                return {
                    kind: GridCellKind.Text,
                    allowOverlay: false,
                    data: "Group A",
                    displayData: "Group A",
                    rowSpan: 3,
                    rowSpanOffset: cell[1],
                };
            }

            return {
                kind: GridCellKind.Text,
                allowOverlay: false,
                data: `${cell[0]},${cell[1]}`,
                displayData: `${cell[0]},${cell[1]}`,
            };
        });
        const ref = React.createRef<DataGridRef>();

        render(<DataGrid ref={ref} {...basicProps} getCellContent={spy} enableGroups={true} groupHeaderHeight={28} />);

        spy.mockClear();
        expect(spy).not.toBeCalled();
        ref.current?.damage([{ cell: [0, 1] }]);

        expect(spy.mock.calls.length).toBeGreaterThan(2);
    });

    test("Row-span mouse events expose merged bounds", () => {
        const ref = React.createRef<DataGridRef>();
        const canvasRef = React.createRef<HTMLCanvasElement>() as React.MutableRefObject<HTMLCanvasElement | null>;

        render(<DataGrid ref={ref} {...basicProps} canvasRef={canvasRef} getCellContent={rowSpanCellContent} />);

        const args = ref.current?.getMouseArgsForPosition(75, 36 + 32 + 16);
        expect(args).toEqual(
            expect.objectContaining({
                kind: "cell",
                location: [0, 1],
                bounds: expectedRowSpanBounds,
                localEventX: 75,
                localEventY: 48,
            })
        );
    });

    test("Row-span and column-span mouse events expose full merged bounds", () => {
        const ref = React.createRef<DataGridRef>();
        const canvasRef = React.createRef<HTMLCanvasElement>() as React.MutableRefObject<HTMLCanvasElement | null>;

        render(<DataGrid ref={ref} {...basicProps} canvasRef={canvasRef} getCellContent={spanAndRowSpanCellContent} />);

        const args = ref.current?.getMouseArgsForPosition(200, 68 + 32 + 16);
        expect(args).toEqual(
            expect.objectContaining({
                kind: "cell",
                location: [1, 2],
                bounds: expectedSpanAndRowSpanBounds,
                localEventX: 50,
                localEventY: 48,
            })
        );
    });

    test("Row-span key events expose merged bounds", () => {
        const spy = vi.fn();

        render(
            <DataGrid
                {...basicProps}
                getCellContent={rowSpanCellContent}
                selection={{
                    columns: CompactSelection.empty(),
                    rows: CompactSelection.empty(),
                    current: {
                        cell: [0, 1],
                        range: { x: 0, y: 1, width: 1, height: 1 },
                        rangeStack: [],
                    },
                }}
                onKeyDown={spy}
            />
        );

        fireEvent.keyDown(screen.getByTestId(dataGridCanvasId), {
            key: "Enter",
        });

        expect(spy).toHaveBeenCalledWith(
            expect.objectContaining({
                location: [0, 1],
                bounds: expectedRowSpanBounds,
            })
        );
    });

    test("Row-span fill handle hit testing uses merged bounds", () => {
        const ref = React.createRef<DataGridRef>();
        const canvasRef = React.createRef<HTMLCanvasElement>() as React.MutableRefObject<HTMLCanvasElement | null>;

        render(
            <DataGrid
                ref={ref}
                {...basicProps}
                canvasRef={canvasRef}
                getCellContent={rowSpanCellContent}
                fillHandle={true}
                selection={{
                    columns: CompactSelection.empty(),
                    rows: CompactSelection.empty(),
                    current: {
                        cell: [0, 1],
                        range: { x: 0, y: 1, width: 1, height: 1 },
                        rangeStack: [],
                    },
                }}
            />
        );

        const args = ref.current?.getMouseArgsForPosition(148, 130);
        expect(args).toEqual(
            expect.objectContaining({
                kind: "cell",
                location: [0, 2],
                isFillHandle: true,
            })
        );
    });

    test("Ordinary range fill handle hit testing still uses range bottom-right", () => {
        const ref = React.createRef<DataGridRef>();
        const canvasRef = React.createRef<HTMLCanvasElement>() as React.MutableRefObject<HTMLCanvasElement | null>;

        render(
            <DataGrid
                ref={ref}
                {...basicProps}
                canvasRef={canvasRef}
                fillHandle={true}
                selection={{
                    columns: CompactSelection.empty(),
                    rows: CompactSelection.empty(),
                    current: {
                        cell: [0, 0],
                        range: { x: 0, y: 0, width: 2, height: 3 },
                        rangeStack: [],
                    },
                }}
            />
        );

        const args = ref.current?.getMouseArgsForPosition(308, 130);
        expect(args).toEqual(
            expect.objectContaining({
                kind: "cell",
                location: [1, 2],
                isFillHandle: true,
            })
        );
    });

    test("Row-span and column-span fill handle hit testing uses full merged bounds", () => {
        const ref = React.createRef<DataGridRef>();
        const canvasRef = React.createRef<HTMLCanvasElement>() as React.MutableRefObject<HTMLCanvasElement | null>;

        render(
            <DataGrid
                ref={ref}
                {...basicProps}
                canvasRef={canvasRef}
                getCellContent={spanAndRowSpanCellContent}
                fillHandle={true}
                selection={{
                    columns: CompactSelection.empty(),
                    rows: CompactSelection.empty(),
                    current: {
                        cell: [1, 1],
                        range: { x: 1, y: 1, width: 1, height: 1 },
                        rangeStack: [],
                    },
                }}
            />
        );

        const args = ref.current?.getMouseArgsForPosition(478, 162);
        expect(args).toEqual(
            expect.objectContaining({
                kind: "cell",
                location: [2, 3],
                isFillHandle: true,
            })
        );
    });

    test("Ordinary multi-row outline highlights keep damage localized", () => {
        const spy = vi.fn(basicProps.getCellContent);
        const ref = React.createRef<DataGridRef>();

        render(
            <DataGrid
                ref={ref}
                {...basicProps}
                getCellContent={spy}
                highlightRegions={[
                    {
                        color: basicProps.theme.accentColor,
                        range: { x: 0, y: 0, width: 1, height: 3 },
                        style: "solid-outline",
                    },
                ]}
            />
        );

        spy.mockClear();
        expect(spy).not.toBeCalled();
        ref.current?.damage([{ cell: [2, 2] }]);

        expect(spy.mock.calls.length).toBeLessThan(10);
    });

    test("Row-span-expanded outline highlights only fall back to a full redraw when damage intersects the outline", () => {
        const spy = vi.fn(basicProps.getCellContent);
        const ref = React.createRef<DataGridRef>();

        render(
            <DataGrid
                ref={ref}
                {...basicProps}
                getCellContent={spy}
                highlightRegions={[
                    {
                        color: basicProps.theme.accentColor,
                        range: { x: 0, y: 0, width: 1, height: 3 },
                        style: "solid-outline",
                        requiresFullRedraw: true,
                    },
                ]}
            />
        );

        spy.mockClear();
        expect(spy).not.toBeCalled();
        ref.current?.damage([{ cell: [0, 2] }]);

        expect(spy.mock.calls.length).toBeGreaterThan(2);

        spy.mockClear();
        ref.current?.damage([{ cell: [2, 2] }]);

        expect(spy.mock.calls.length).toBeLessThan(10);
    });

    test("Row-span damage redraws when an offscreen anchor overlaps the visible rows", () => {
        const spy = vi.fn(([col, row]) => {
            if (col === 0 && row < 100) {
                return {
                    kind: GridCellKind.Text,
                    allowOverlay: false,
                    data: "Group A",
                    displayData: "Group A",
                    rowSpan: 100,
                    rowSpanOffset: row,
                };
            }

            return {
                kind: GridCellKind.Text,
                allowOverlay: false,
                data: `${col},${row}`,
                displayData: `${col},${row}`,
            };
        });
        const ref = React.createRef<DataGridRef>();

        render(<DataGrid ref={ref} {...basicProps} getCellContent={spy} cellYOffset={50} />);

        spy.mockClear();
        ref.current?.damage([{ cell: [0, 0] }]);

        expect(spy.mock.calls.length).toBeGreaterThan(2);
    });

    test("Row-span damage below the scrollable viewport does not redraw with frozen trailing rows", () => {
        const spy = vi.fn(([col, row]) => {
            if (col === 0 && row >= 900 && row < 910) {
                return {
                    kind: GridCellKind.Text,
                    allowOverlay: false,
                    data: "Far group",
                    displayData: "Far group",
                    rowSpan: 10,
                    rowSpanOffset: row - 900,
                };
            }

            return {
                kind: GridCellKind.Text,
                allowOverlay: false,
                data: `${col},${row}`,
                displayData: `${col},${row}`,
            };
        });
        const ref = React.createRef<DataGridRef>();

        render(
            <DataGrid
                ref={ref}
                {...basicProps}
                getCellContent={spy}
                cellYOffset={50}
                freezeTrailingRows={1}
            />
        );

        spy.mockClear();
        ref.current?.damage([{ cell: [0, 900] }]);

        expect(spy.mock.calls.length).toBeLessThan(10);
    });

    test("Offscreen row-span outlines do not disable localized damage with frozen trailing rows", () => {
        const spy = vi.fn(basicProps.getCellContent);
        const ref = React.createRef<DataGridRef>();

        render(
            <DataGrid
                ref={ref}
                {...basicProps}
                getCellContent={spy}
                cellYOffset={50}
                freezeTrailingRows={1}
                highlightRegions={[
                    {
                        color: basicProps.theme.accentColor,
                        range: { x: 0, y: 900, width: 1, height: 10 },
                        style: "solid-outline",
                        requiresFullRedraw: true,
                    },
                ]}
            />
        );

        spy.mockClear();
        ref.current?.damage([{ cell: [0, 60] }]);

        expect(spy.mock.calls.length).toBeLessThan(10);
    });

    test("Out of bounds damage", () => {
        const spy = vi.fn(basicProps.getCellContent);
        const ref = React.createRef<DataGridRef>();

        render(<DataGrid ref={ref} {...basicProps} getCellContent={spy} enableGroups={true} groupHeaderHeight={28} />);

        spy.mockClear();
        expect(spy).not.toBeCalled();
        ref.current?.damage([{ cell: [1, 900] }]);
        expect(spy).not.toBeCalled();
    });

    test("Freeze column simple check", () => {
        const spy = vi.fn();
        render(<DataGrid {...basicProps} freezeColumns={1} cellXOffset={3} onMouseUp={spy} />);

        fireEvent.pointerDown(screen.getByTestId(dataGridCanvasId), {
            clientX: 50, // Col A
            clientY: 36 + 32 * 5 + 16, // Row 5 (0 indexed)
        });

        fireEvent.pointerUp(screen.getByTestId(dataGridCanvasId), {
            clientX: 50, // Col A
            clientY: 36 + 32 * 5 + 16, // Row 5 (0 indexed)
        });

        fireEvent.click(screen.getByTestId(dataGridCanvasId), {
            clientX: 50, // Col A
            clientY: 36 + 32 * 5 + 16, // Row 5 (0 indexed)
        });

        expect(spy).toHaveBeenCalledWith(
            expect.objectContaining({
                location: [0, 5],
                kind: "cell",
                localEventX: 50,
                localEventY: 16,
            }),
            false
        );
    });
});
