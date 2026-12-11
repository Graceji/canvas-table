/* eslint-disable sonarjs/no-duplicate-string */
import type { BaseDrawArgs } from "../src/index.js";
import { getDataEditorTheme, makeCSSStyle, mergeAndRealizeTheme, type FullTheme } from "../src/common/styles.js";
import { drawCheckbox } from "../src/internal/data-grid/render/draw-checkbox.js";
import { drawExtraRowThemes } from "../src/internal/data-grid/render/data-grid-render.lines.js";
import {
    remapForDnDState,
    type MappedGridColumn,
    drawLastUpdateUnderlay,
} from "../src/internal/data-grid/render/data-grid-lib.js";
import { BooleanIndeterminate, GridCellKind, type Rectangle } from "../src/internal/data-grid/data-grid-types.js";
import { vi, type Mocked, expect, describe, test, it, beforeEach } from "vitest";
import { drawImage } from "../src/cells/image-cell.js";
import type { ImageWindowLoader } from "../src/internal/data-grid/image-window-loader-interface.js";

function makeCol(title: string, sourceIndex: number, sticky: boolean, width: number): MappedGridColumn {
    return {
        title,
        sourceIndex,
        sticky,
        width,
        group: undefined,
        grow: undefined,
        headerRowMarkerAlwaysVisible: undefined,
        headerRowMarkerTheme: undefined,
        headerRowMarkerDisabled: undefined,
        hasMenu: undefined,
        icon: undefined,
        id: undefined,
        menuIcon: undefined,
        indicatorIcon: undefined,
        overlayIcon: undefined,
        style: undefined,
        themeOverride: undefined,
        trailingRowOptions: undefined,
        growOffset: undefined,
        rowMarker: undefined,
        rowMarkerChecked: undefined,
    };
}

describe("remapForDnDState", () => {
    const sampleColumns: MappedGridColumn[] = [
        makeCol("Column 1", 0, true, 50),
        makeCol("Column 2", 1, false, 60),
        makeCol("Column 3", 2, true, 70),
    ];

    it("should return the same array if dndState is undefined", () => {
        const result = remapForDnDState(sampleColumns);
        expect(result).toEqual(sampleColumns);
    });

    it("should move item from a lower index to a higher index", () => {
        const result = remapForDnDState(sampleColumns, { src: 0, dest: 2 });
        expect(result[2].title).toEqual("Column 1");
    });

    it("should move item from a higher index to a lower index", () => {
        const result = remapForDnDState(sampleColumns, { src: 2, dest: 0 });
        expect(result[0].title).toEqual("Column 3");
    });

    it("should not move item if dragged to its current position", () => {
        const result = remapForDnDState(sampleColumns, { src: 1, dest: 1 });
        expect(result).toEqual(sampleColumns);
    });

    it("should move the first item to the last position", () => {
        const result = remapForDnDState(sampleColumns, { src: 0, dest: 2 });
        expect(result[2].title).toEqual("Column 1");
    });

    it("should move the last item to the first position", () => {
        const result = remapForDnDState(sampleColumns, { src: 2, dest: 0 });
        expect(result[0].title).toEqual("Column 3");
    });

    it("should keep the sticky property unchanged", () => {
        const result = remapForDnDState(sampleColumns, { src: 0, dest: 2 });
        for (const [index, column] of sampleColumns.entries()) {
            expect(result[index].sticky).toEqual(column.sticky);
        }
    });
});

describe("drawExtraRowThemes", () => {
    test.each([undefined, "#ededed"])("keeps unstriped blank rows at their uniform background (%s)", bgCell => {
        const ctx = document.createElement("canvas").getContext("2d")!;
        const rect = vi.spyOn(ctx, "rect");
        const theme = mergeAndRealizeTheme(getDataEditorTheme());
        const bodyTheme = bgCell === undefined ? undefined : { bgCell };
        for (const headerHeight of [56, 36]) {
            for (const footerColor of ["#001133", "#3399ff"]) {
                rect.mockClear();
                drawExtraRowThemes(
                    ctx,
                    [],
                    0,
                    0,
                    0,
                    100,
                    200,
                    [],
                    headerHeight,
                    () => 20,
                    row => (row === 3 ? { bgCell: footerColor } : bodyTheme),
                    () => false,
                    1,
                    4,
                    theme
                );
                if (bgCell === undefined) {
                    expect(rect).not.toHaveBeenCalled();
                } else {
                    const blankTop = headerHeight + 3 * 20;
                    expect(rect.mock.calls).toContainEqual([0, blankTop, 100, 20]);
                    expect(rect.mock.calls.length).toBe(Math.ceil((180 - blankTop) / 20));
                    expect(ctx.fillStyle).toBe(bgCell);
                }
            }
        }
    });

    test.each([
        { dataRows: 3, frozenRows: 1, blankHeight: 30 },
        { dataRows: 7, frozenRows: 1, blankHeight: 30 },
        { dataRows: 4, frozenRows: 1, blankHeight: 30 },
        { dataRows: 3, frozenRows: 1, blankHeight: 0 },
        { dataRows: 0, frozenRows: 2, blankHeight: 30 },
        { dataRows: 3, frozenRows: 0, blankHeight: 30 },
    ])(
        "paints blank space with $dataRows data rows, $frozenRows frozen rows and $blankHeight px to fill",
        ({ dataRows, frozenRows, blankHeight }) => {
            const ctx = document.createElement("canvas").getContext("2d")!;
            const rect = vi.spyOn(ctx, "rect");
            const theme = mergeAndRealizeTheme(getDataEditorTheme());
            const rows = dataRows + frozenRows;
            const headerHeight = 36;
            const blankTop = headerHeight + dataRows * 20;
            const height = blankTop + blankHeight + frozenRows * 32;
            const isFrozen = (row: number) => row >= dataRows && row < rows;
            const blankColor = "#ededed";
            const getBackground = (row: number) => (row % 2 === 0 ? blankColor : theme.bgCell);

            for (const footerColor of ["#001133", "#3399ff"]) {
                rect.mockClear();
                drawExtraRowThemes(
                    ctx,
                    [],
                    0,
                    0,
                    0,
                    100,
                    height,
                    [],
                    headerHeight,
                    row => (isFrozen(row) ? 32 : 20),
                    row => ({ bgCell: isFrozen(row) ? footerColor : getBackground(row) }),
                    () => false,
                    frozenRows,
                    rows,
                    theme
                );
                if (blankHeight > 0) {
                    // The first blank stripe follows the last data row. Only the even stripe
                    // needs a fill, since the odd stripe uses the canvas background.
                    const evenStripeTop = dataRows % 2 === 0 ? blankTop : blankTop + 20;
                    const evenStripeHeight = Math.min(20, blankTop + blankHeight - evenStripeTop);
                    expect(rect.mock.calls).toEqual([[0, evenStripeTop, 100, evenStripeHeight]]);
                    expect(ctx.fillStyle).toBe(blankColor);
                } else {
                    expect(rect).not.toHaveBeenCalled();
                }
            }
        }
    );
});

describe("drawImage", () => {
    let mockCtx: Mocked<CanvasRenderingContext2D>;
    let mockImageLoader: Mocked<ImageWindowLoader>;
    let mockTheme: FullTheme;
    let mockRect: Rectangle;

    beforeEach(() => {
        // Initialize your mocks here
        mockCtx = {
            drawImage: vi.fn(),
            moveTo: vi.fn(),
            arcTo: vi.fn(),
            save: vi.fn(),
            restore: vi.fn(),
            clip: vi.fn(),
            beginPath: vi.fn(),
        } as any;

        mockImageLoader = {
            loadOrGetImage: vi.fn((_a, _b, _c) => new HTMLImageElement()),
            setCallback: vi.fn(),
            setWindow: vi.fn(),
        };

        mockTheme = mergeAndRealizeTheme(getDataEditorTheme());

        mockRect = {
            x: 0,
            y: 0,
            width: 100,
            height: 56,
        };
    });

    test("renders with basic input", () => {
        const baseDrawArgs: BaseDrawArgs = {
            ctx: mockCtx,
            theme: mockTheme,
            cellFillColor: mockTheme.bgCell,
            col: 0,
            row: 0,
            rect: mockRect,
            imageLoader: mockImageLoader,
            cell: {
                kind: GridCellKind.Image as const,
                readonly: true,
                allowOverlay: false,
                data: ["sample-url"],
            },
            highlighted: false,
            hoverAmount: 0,
            hoverX: undefined,
            hoverY: undefined,
            hyperWrapping: false,
            spriteManager: {} as any,
        };

        const mockImage = new Image();
        mockImage.width = 50;
        mockImage.height = 50;
        mockImageLoader.loadOrGetImage.mockReturnValueOnce(mockImage);

        drawImage(baseDrawArgs, ["sample-url"], 5);

        expect(mockCtx.drawImage).toHaveBeenCalledWith(
            mockImage,
            expect.any(Number),
            expect.any(Number),
            expect.any(Number),
            expect.any(Number)
        );
    });

    test("renders with rounding", () => {
        const baseDrawArgs = {
            ctx: mockCtx,
            theme: mockTheme,
            cellFillColor: mockTheme.bgCell,
            col: 0,
            row: 0,
            rect: mockRect,
            imageLoader: mockImageLoader,
            cell: {
                kind: GridCellKind.Image as const,
                readonly: true,
                allowOverlay: false,
                data: ["sample-url"],
            },
            highlighted: false,
            hoverAmount: 0,
            hoverX: undefined,
            hoverY: undefined,
            hyperWrapping: false,
            requestAnimationFrame: vi.fn(),
            spriteManager: {} as any,
        };

        const mockImage = new Image();
        mockImage.width = 50;
        mockImage.height = 50;
        mockImageLoader.loadOrGetImage.mockReturnValueOnce(mockImage);

        drawImage(baseDrawArgs, ["sample-url"], 5);

        expect(mockCtx.save).toHaveBeenCalled();
        expect(mockCtx.clip).toHaveBeenCalled();
        expect(mockCtx.restore).toHaveBeenCalled();
        expect(mockCtx.arcTo).toHaveBeenCalled();
    });

    test("renders aligned to the right", () => {
        const baseDrawArgs = {
            ctx: mockCtx,
            theme: mockTheme,
            cellFillColor: mockTheme.bgCell,
            col: 0,
            row: 0,
            rect: mockRect,
            imageLoader: mockImageLoader,
            cell: {
                kind: GridCellKind.Image as const,
                readonly: true,
                allowOverlay: false,
                data: ["sample-url"],
            },
            highlighted: false,
            hoverAmount: 0,
            hoverX: undefined,
            hoverY: undefined,
            hyperWrapping: false,
            requestAnimationFrame: vi.fn(),
            spriteManager: {} as any,
        };

        const mockImage = new Image();
        mockImage.width = 50;
        mockImage.height = 50;
        mockImageLoader.loadOrGetImage.mockReturnValueOnce(mockImage);

        drawImage(baseDrawArgs, ["sample-url"], 0, "right");

        const expectedX = mockRect.x + mockRect.width - mockTheme.cellHorizontalPadding - mockImage.width;
        expect(mockCtx.drawImage).toHaveBeenCalledWith(
            mockImage,
            expectedX,
            expect.any(Number),
            expect.any(Number),
            expect.any(Number)
        );
    });

    test("renders aligned to the center", () => {
        const baseDrawArgs = {
            ctx: mockCtx,
            theme: mockTheme,
            cellFillColor: mockTheme.bgCell,
            col: 0,
            row: 0,
            rect: mockRect,
            imageLoader: mockImageLoader,
            cell: {
                kind: GridCellKind.Image as const,
                readonly: true,
                allowOverlay: false,
                data: ["sample-url"],
            },
            highlighted: false,
            hoverAmount: 0,
            hoverX: undefined,
            hoverY: undefined,
            hyperWrapping: false,
            requestAnimationFrame: vi.fn(),
            spriteManager: {} as any,
        };

        const mockImage = new Image();
        mockImage.width = 50;
        mockImage.height = 50;
        mockImageLoader.loadOrGetImage.mockReturnValueOnce(mockImage);

        drawImage(baseDrawArgs, ["sample-url"], 0, "center");

        const expectedX = mockRect.x + mockRect.width / 2 - mockImage.width / 2;
        expect(mockCtx.drawImage).toHaveBeenCalledWith(
            mockImage,
            expectedX,
            expect.any(Number),
            expect.any(Number),
            expect.any(Number)
        );
    });

    test("does not render with invalid data", () => {
        const baseDrawArgs = {
            ctx: mockCtx,
            theme: mockTheme,
            cellFillColor: mockTheme.bgCell,
            col: 0,
            row: 0,
            rect: mockRect,
            imageLoader: mockImageLoader,
            cell: {
                kind: GridCellKind.Image as const,
                readonly: true,
                allowOverlay: false,
                data: ["sample-url"],
            },
            highlighted: false,
            hoverAmount: 0,
            hoverX: undefined,
            hoverY: undefined,
            hyperWrapping: false,
            requestAnimationFrame: vi.fn(),
            spriteManager: {} as any,
        };

        drawImage(baseDrawArgs, [""], 5);

        expect(mockCtx.drawImage).not.toHaveBeenCalled();
    });
});

describe("drawWithLastUpdate", () => {
    const mockCtx: Mocked<CanvasRenderingContext2D> = {} as any;
    let mockTheme: FullTheme;
    let mockRect: Rectangle;

    beforeEach(() => {
        mockCtx.fillRect = vi.fn();
        mockCtx.fillStyle = "";
        mockCtx.globalAlpha = 1;

        mockTheme = mergeAndRealizeTheme(getDataEditorTheme(), { bgSearchResult: "some-color" });

        mockRect = {
            x: 10,
            y: 20,
            width: 50,
            height: 60,
        };
    });

    it("should do nothing if lastUpdate is undefined", () => {
        const result = drawLastUpdateUnderlay(
            {
                ctx: mockCtx,
                theme: mockTheme,
                cellFillColor: mockTheme.bgCell,
                rect: mockRect,
                cell: { kind: GridCellKind.Text, allowOverlay: false, data: "Test", displayData: "Test" },
                col: 0,
                row: 0,
                highlighted: false,
                hoverAmount: 0,
                hoverX: undefined,
                hoverY: undefined,
                hyperWrapping: false,
                imageLoader: {} as any,
                spriteManager: {} as any,
            },
            undefined,
            1000,
            undefined,
            false,
            false
        );

        expect(mockCtx.fillStyle).toBe("");
        expect(result).toBe(false);
    });

    it("should not animate if progress is >= animTime", () => {
        const lastUpdate = 400;
        const frameTime = 1000;

        const result = drawLastUpdateUnderlay(
            {
                ctx: mockCtx,
                theme: mockTheme,
                cellFillColor: mockTheme.bgCell,
                rect: mockRect,
                cell: { kind: GridCellKind.Text, allowOverlay: false, data: "Test", displayData: "Test" },
                col: 0,
                row: 0,
                highlighted: false,
                hoverAmount: 0,
                hoverX: undefined,
                hoverY: undefined,
                hyperWrapping: false,
                imageLoader: {} as any,
                spriteManager: {} as any,
            },
            lastUpdate,
            frameTime,
            undefined,
            false,
            false
        );

        expect(mockCtx.fillStyle).toBe("");
        expect(result).toBe(false);
    });

    it("should animate if progress is < animTime", () => {
        const lastUpdate = 600;
        const frameTime = 1000;

        const result = drawLastUpdateUnderlay(
            {
                ctx: mockCtx,
                theme: mockTheme,
                cellFillColor: mockTheme.bgCell,
                rect: mockRect,
                cell: { kind: GridCellKind.Text, allowOverlay: false, data: "Test", displayData: "Test" },
                col: 0,
                row: 0,
                highlighted: false,
                hoverAmount: 0,
                hoverX: undefined,
                hoverY: undefined,
                hyperWrapping: false,
                imageLoader: {} as any,
                spriteManager: {} as any,
            },
            lastUpdate,
            frameTime,
            undefined,
            false,
            false
        );

        expect(mockCtx.fillStyle).toBe(mockTheme.bgSearchResult);
        expect(mockCtx.fillRect).toHaveBeenCalledWith(
            mockRect.x + 1,
            mockRect.y + 1,
            mockRect.width - 1,
            mockRect.height - 1
        );
        expect(result).toBe(true);
    });

    it("should update lastPrep's fillStyle if defined", () => {
        const lastUpdate = 600;
        const frameTime = 1000;
        const mockLastPrep = { fillStyle: "", deprep: vi.fn(), font: "some-font", renderer: {} };

        drawLastUpdateUnderlay(
            {
                ctx: mockCtx,
                theme: mockTheme,
                cellFillColor: mockTheme.bgCell,
                rect: mockRect,
                cell: { kind: GridCellKind.Text, allowOverlay: false, data: "Test", displayData: "Test" },
                col: 0,
                row: 0,
                highlighted: false,
                hoverAmount: 0,
                hoverX: undefined,
                hoverY: undefined,
                hyperWrapping: false,
                imageLoader: {} as any,
                spriteManager: {} as any,
            },
            lastUpdate,
            frameTime,
            mockLastPrep,
            false,
            false
        );

        expect(mockLastPrep.fillStyle).toBe(mockTheme.bgSearchResult);
    });
});

describe("drawCheckbox", () => {
    it.each([false, true])("uses the disabled palette only for the disabled draw (checked %s)", checked => {
        const theme = mergeAndRealizeTheme(getDataEditorTheme(), {
            colorBgGray: "#101010",
            colorPromptHover: "#202020",
            colorFillStrongDisabled: "#303030",
            colorBorderDividerWeak: "#404040",
            colorPromptDisabled: "#505050",
            colorTextWhite: "#ffffff",
        });
        const ctx = document.createElement("canvas").getContext("2d")!;

        const draw = (disabled?: boolean) =>
            drawCheckbox(ctx, theme, checked, 0, 0, 40, 34, false, 20, 17, 16, "center", "square", false, disabled);

        draw(true);
        expect(ctx.fillStyle).toBe(checked ? theme.colorPromptDisabled : theme.colorFillStrongDisabled);
        expect(ctx.strokeStyle).toBe(checked ? theme.colorTextWhite : theme.colorBorderDividerWeak);
        expect(ctx.globalAlpha).toBe(1);

        draw();
        expect(ctx.fillStyle).toBe(checked ? theme.colorPromptHover : theme.colorBgGray);
        expect(ctx.strokeStyle).toBe(checked ? theme.colorTextWhite : theme.colorPromptHover);
    });

    it.each([undefined, 20])("draws the indeterminate palette with hoverX %s", hoverX => {
        const theme = mergeAndRealizeTheme(getDataEditorTheme(), {
            colorBgGray: "#151515",
            colorBorderDividerWeak: "#252525",
            colorPromptNormal: "#353535",
        });
        const ctx = document.createElement("canvas").getContext("2d")!;
        const fills: (typeof ctx.fillStyle)[] = [];
        vi.spyOn(ctx, "fill").mockImplementation(() => { fills.push(ctx.fillStyle); });
        const stroke = vi.spyOn(ctx, "stroke");

        drawCheckbox(ctx, theme, BooleanIndeterminate, 0, 0, 40, 34, false, hoverX, 17, 16);

        expect(fills).toEqual([theme.colorBgGray, theme.colorPromptNormal]);
        expect(stroke).toHaveBeenCalledTimes(1);
        expect(ctx.strokeStyle).toBe(theme.colorBorderDividerWeak);
        expect(ctx.lineWidth).toBe(1);
    });

    it("does not expose indeterminate inner size as a css variable", () => {
        const cssStyle = makeCSSStyle(getDataEditorTheme());

        expect(cssStyle).not.toHaveProperty("--gdg-checkbox-indeterminate-inner-size");
    });

    it("uses checkbox theme tokens for indeterminate size and corner radii", () => {
        const mockCtx: Mocked<CanvasRenderingContext2D> = {
            beginPath: vi.fn(),
            fill: vi.fn(),
            fillRect: vi.fn(),
            moveTo: vi.fn(),
            arcTo: vi.fn(),
        } as any;
        const theme = mergeAndRealizeTheme(getDataEditorTheme(), {
            roundingRadius: 5,
            checkboxBorderRadius: 2,
            checkboxIndeterminateInnerSize: 7,
            checkboxIndeterminateInnerBorderRadius: 0.5,
        });

        drawCheckbox(mockCtx, theme, BooleanIndeterminate, 10, 20, 40, 34, false, undefined, undefined, 16);

        expect(mockCtx.arcTo.mock.calls.slice(0, 4).map(call => call[4])).toEqual([2, 2, 2, 2]);
        expect(mockCtx.moveTo).toHaveBeenLastCalledWith(27, 33.5);
        expect(mockCtx.arcTo).toHaveBeenNthCalledWith(5, 33.5, 33.5, 33.5, 34, 0.5);
        expect(mockCtx.arcTo.mock.calls.slice(4).map(call => call[4])).toEqual([0.5, 0.5, 0.5, 0.5]);
    });

    it("keeps indeterminate hover visually distinct from unchecked hover", () => {
        const fillStyles: string[] = [];
        const mockCtx: Mocked<CanvasRenderingContext2D> = {
            beginPath: vi.fn(),
            fill: vi.fn(),
            fillRect: vi.fn(),
            moveTo: vi.fn(),
            arcTo: vi.fn(),
        } as any;
        Object.defineProperty(mockCtx, "fillStyle", {
            set: value => {
                fillStyles.push(value);
            },
        });
        const theme = mergeAndRealizeTheme(getDataEditorTheme());

        drawCheckbox(mockCtx, theme, BooleanIndeterminate, 10, 20, 40, 34, false, 20, 17, 16);

        expect(fillStyles).toEqual([theme.checkboxBg, theme.checkboxActiveBg]);
        expect(mockCtx.moveTo).toHaveBeenLastCalledWith(26.625, 32.625);
        expect(mockCtx.arcTo).toHaveBeenNthCalledWith(5, 34.375, 32.625, 34.375, 33.625, 1);
    });
});
