/* eslint-disable sonarjs/no-duplicate-string */
/* eslint-disable unicorn/no-for-loop */
import { type Rectangle, CompactSelection } from "../data-grid-types.js";
import { CellSet } from "../cell-set.js";
import groupBy from "lodash/groupBy.js";
import { getStickyWidth, type MappedGridColumn, getFreezeTrailingHeight } from "./data-grid-lib.js";
import { mergeAndRealizeTheme, type FullTheme } from "../../../common/styles.js";
import { blendCache } from "../color-parser.js";
import { intersectRect } from "../../../common/math.js";
import { getSkipPoint, walkColumns, walkRowsInCol } from "./data-grid-render.walk.js";
import { type GetRowThemeCallback } from "./data-grid-render.cells.js";

export function drawBlanks(
    ctx: CanvasRenderingContext2D,
    effectiveColumns: readonly MappedGridColumn[],
    allColumns: readonly MappedGridColumn[],
    width: number,
    height: number,
    totalHeaderHeight: number,
    translateX: number,
    translateY: number,
    cellYOffset: number,
    rows: number,
    getRowHeight: (row: number) => number,
    getRowTheme: GetRowThemeCallback | undefined,
    selectedRows: CompactSelection,
    disabledRows: CompactSelection,
    freezeTrailingRows: number,
    hasAppendRow: boolean,
    drawRegions: readonly Rectangle[],
    damage: CellSet | undefined,
    theme: FullTheme
): void {
    const rightColumn = effectiveColumns.find(c => c.stickyRight === true);
    if (rightColumn?.stickyX !== undefined) {
        if (damage !== undefined) return;
        let left = 0;
        walkColumns(effectiveColumns, cellYOffset, translateX, translateY, totalHeaderHeight, (c, x) => {
            if (c.stickyRight !== true) left = Math.max(left, x + c.width);
        });
        const gapWidth = rightColumn.stickyX - left;
        if (gapWidth <= 0) return;
        ctx.save();
        ctx.beginPath();
        ctx.rect(left, totalHeaderHeight, gapWidth, height - totalHeaderHeight);
        ctx.clip();
        walkRowsInCol(
            cellYOffset,
            totalHeaderHeight + translateY,
            height,
            rows,
            getRowHeight,
            freezeTrailingRows,
            hasAppendRow,
            undefined,
            (y, row, rh) => {
                const rowTheme = getRowTheme?.(row);
                ctx.fillStyle = selectedRows.hasIndex(row)
                    ? (rowTheme?.accentLight ?? theme.accentLight)
                    : disabledRows.hasIndex(row)
                      ? (rowTheme?.bgHeader ?? theme.bgHeader)
                      : (rowTheme?.bgCell ?? theme.bgCell);
                ctx.fillRect(left, y, gapWidth, rh);
            }
        );
        ctx.restore();
        return;
    }
    if (
        damage !== undefined ||
        effectiveColumns[effectiveColumns.length - 1] !== allColumns[effectiveColumns.length - 1]
    )
        return;

    const skipPoint = getSkipPoint(drawRegions);

    walkColumns(
        effectiveColumns,
        cellYOffset,
        translateX,
        translateY,
        totalHeaderHeight,
        (c, drawX, colDrawY, clipX, startRow) => {
            if (c !== effectiveColumns[effectiveColumns.length - 1]) return;
            drawX += c.width;
            const x = Math.max(drawX, clipX);
            if (x > width) return;
            ctx.save();
            ctx.beginPath();
            ctx.rect(x, totalHeaderHeight + 1, 10_000, height - totalHeaderHeight - 1);
            ctx.clip();

            walkRowsInCol(
                startRow,
                colDrawY,
                height,
                rows,
                getRowHeight,
                freezeTrailingRows,
                hasAppendRow,
                skipPoint,
                (drawY, row, rh, isSticky) => {
                    if (
                        !isSticky &&
                        drawRegions.length > 0 &&
                        !drawRegions.some(dr =>
                            intersectRect(drawX, drawY, 10_000, rh, dr.x, dr.y, dr.width, dr.height)
                        )
                    ) {
                        return;
                    }

                    const rowSelected = selectedRows.hasIndex(row);
                    const rowDisabled = disabledRows.hasIndex(row);

                    ctx.beginPath();

                    const rowTheme = getRowTheme?.(row);

                    const blankTheme = rowTheme === undefined ? theme : mergeAndRealizeTheme(theme, rowTheme);

                    if (blankTheme.bgCell !== theme.bgCell) {
                        ctx.fillStyle = blankTheme.bgCell;
                        ctx.fillRect(drawX, drawY, 10_000, rh);
                    }
                    if (rowDisabled) {
                        ctx.fillStyle = blankTheme.bgHeader;
                        ctx.fillRect(drawX, drawY, 10_000, rh);
                    }
                    if (rowSelected) {
                        ctx.fillStyle = blankTheme.accentLight;
                        ctx.fillRect(drawX, drawY, 10_000, rh);
                    }
                }
            );

            ctx.restore();
        }
    );
}

export function overdrawStickyBoundaries(
    ctx: CanvasRenderingContext2D,
    effectiveCols: readonly MappedGridColumn[],
    // width: number,
    height: number,
    freezeTrailingRows: number,
    rows: number,
    verticalBorder: (col: number) => boolean,
    getRowHeight: (row: number) => number,
    theme: FullTheme
) {
    let drawFreezeBorder = false;
    for (const c of effectiveCols) {
        if (c.sticky) continue;
        drawFreezeBorder = verticalBorder(c.sourceIndex);
        break;
    }
    // const hColor = theme.horizontalBorderColor ?? theme.borderColor;
    const vColor = theme.borderColor;
    const drawX = drawFreezeBorder ? getStickyWidth(effectiveCols) : 0;

    let vStroke: string | undefined;
    if (drawX !== 0) {
        vStroke = blendCache(vColor, theme.bgCell);
        ctx.beginPath();
        ctx.moveTo(drawX + 0.5, 0);
        ctx.lineTo(
            drawX + 0.5,
            height - (freezeTrailingRows > 0 ? getFreezeTrailingHeight(rows, freezeTrailingRows, getRowHeight) : 0)
        );
        ctx.strokeStyle = vStroke;
        ctx.stroke();
    }

    const rightColumn = effectiveCols.find(c => c.stickyRight === true);
    if (rightColumn?.stickyX !== undefined && verticalBorder(rightColumn.sourceIndex)) {
        ctx.beginPath();
        ctx.moveTo(rightColumn.stickyX + 0.5, 0);
        ctx.lineTo(rightColumn.stickyX + 0.5, height);
        ctx.strokeStyle = blendCache(vColor, theme.bgCell);
        ctx.stroke();
    }

    // 滚动时会在合计行上方绘制一条线，目前不需要
    // if (freezeTrailingRows > 0) {
    //     const hStroke = vColor === hColor && vStroke !== undefined ? vStroke : blendCache(hColor, theme.bgCell);
    //     const h = getFreezeTrailingHeight(rows, freezeTrailingRows, getRowHeight);
    //     ctx.beginPath();
    //     ctx.moveTo(0, height - h + 0.5);
    //     ctx.lineTo(width, height - h + 0.5);
    //     ctx.strokeStyle = hStroke;
    //     ctx.stroke();
    // }
}

const getMinMaxXY = (drawRegions: Rectangle[] | undefined, width: number, height: number) => {
    let minX = 0;
    let maxX = width;
    let minY = 0;
    let maxY = height;

    if (drawRegions !== undefined && drawRegions.length > 0) {
        minX = Number.MAX_SAFE_INTEGER;
        minY = Number.MAX_SAFE_INTEGER;
        maxX = Number.MIN_SAFE_INTEGER;
        maxY = Number.MIN_SAFE_INTEGER;
        for (const r of drawRegions) {
            minX = Math.min(minX, r.x - 1);
            maxX = Math.max(maxX, r.x + r.width + 1);
            minY = Math.min(minY, r.y - 1);
            maxY = Math.max(maxY, r.y + r.height + 1);
        }
    }

    return { minX, maxX, minY, maxY };
};

export function drawExtraRowThemes(
    ctx: CanvasRenderingContext2D,
    effectiveCols: readonly MappedGridColumn[],
    cellYOffset: number,
    translateX: number,
    translateY: number,
    width: number,
    height: number,
    drawRegions: Rectangle[] | undefined,
    totalHeaderHeight: number,
    getRowHeight: (row: number) => number,
    getRowThemeOverride: GetRowThemeCallback | undefined,
    verticalBorder: (col: number) => boolean,
    freezeTrailingRows: number,
    rows: number,
    theme: FullTheme
) {
    const bgCell = theme.bgCell;

    const { minX, maxX, minY, maxY } = getMinMaxXY(drawRegions, width, height);

    const toDraw: { x: number; y: number; w: number; h: number; color: string }[] = [];

    const freezeY = height - getFreezeTrailingHeight(rows, freezeTrailingRows, getRowHeight);
    const scrollableRows = rows - freezeTrailingRows;
    // Skip frozen theme indices in pairs so blank stripes keep their visual row parity.
    const blankThemeOffset = freezeTrailingRows + (freezeTrailingRows % 2);

    // row overflow
    let y = totalHeaderHeight;
    let row = cellYOffset;
    let extraRowsStartY = 0;
    while (y + translateY < freezeY) {
        const ty = y + translateY;
        const isBlank = row >= scrollableRows;
        // Frozen rows are drawn at the bottom. Blank rows start after all real row indices.
        const rowIndex = isBlank ? row + freezeTrailingRows : row;
        const rh = getRowHeight(rowIndex);
        if (isBlank && ty >= minY && ty <= maxY - 1) {
            const themeRow = row < rows ? row + blankThemeOffset : row;
            const rowThemeBgCell = getRowThemeOverride?.(themeRow)?.bgCell;
            if (rowThemeBgCell !== undefined && rowThemeBgCell !== bgCell) {
                toDraw.push({
                    x: minX,
                    y: ty,
                    w: maxX - minX,
                    h: ty + rh > freezeY ? freezeY - ty : rh, // 余量不够时，不能将h设置为行高，否则会遮挡合计行
                    color: rowThemeBgCell,
                });
            }
        }

        y += rh;
        if (!isBlank) extraRowsStartY = y;
        row++;
    }

    // column overflow
    let x = 0;
    const h = Math.min(freezeY, maxY) - extraRowsStartY;
    if (h > 0) {
        for (let index = 0; index < effectiveCols.length; index++) {
            const c = effectiveCols[index];
            if (c.width === 0) continue;
            const tx = c.stickyX ?? (c.sticky ? x : x + translateX);
            const colThemeBgCell = c.themeOverride?.bgCell;
            if (
                colThemeBgCell !== undefined &&
                colThemeBgCell !== bgCell &&
                tx >= minX &&
                tx <= maxX &&
                verticalBorder(index + 1)
            ) {
                toDraw.push({
                    x: c.clipRight === undefined ? tx : Math.max(tx, c.sticky ? 0 : getStickyWidth(effectiveCols)),
                    y: extraRowsStartY,
                    w:
                        c.clipRight === undefined
                            ? c.width
                            : Math.max(
                                  0,
                                  Math.min(tx + c.width, c.clipRight ?? width) -
                                      Math.max(tx, c.sticky ? 0 : getStickyWidth(effectiveCols))
                              ),
                    h,
                    color: colThemeBgCell,
                });
            }

            // if (selection.columns.hasIndex(c.sourceIndex)) {
            //     toDraw.push({
            //         x: tx,
            //         y: extraRowsStartY,
            //         w: c.width,
            //         h,
            //         color: theme.bgHeaderAccent,
            //     });
            // }

            x += c.width;
        }
    }

    if (toDraw.length === 0) return;

    let color: string | undefined;
    ctx.beginPath();
    // render in reverse order because we computed and added the columns last, but they should actually be lower
    // priority than the rows.
    for (let i = toDraw.length - 1; i >= 0; i--) {
        const r = toDraw[i];
        if (color === undefined) {
            color = r.color;
        } else if (r.color !== color) {
            ctx.fillStyle = color;
            ctx.fill();
            ctx.beginPath();
            color = r.color;
        }
        ctx.rect(r.x, r.y, r.w, r.h);
    }
    if (color !== undefined) {
        ctx.fillStyle = color;
        ctx.fill();
    }
    ctx.beginPath();
}

// lines are effectively drawn on the top left edge of a cell.
export function drawGridLines(
    ctx: CanvasRenderingContext2D,
    effectiveCols: readonly MappedGridColumn[],
    cellYOffset: number,
    translateX: number,
    translateY: number,
    width: number,
    height: number,
    drawRegions: Rectangle[] | undefined,
    spans: Rectangle[] | undefined,
    groupHeaderHeight: number,
    totalHeaderHeight: number,
    getRowHeight: (row: number) => number,
    getRowThemeOverride: GetRowThemeCallback | undefined,
    verticalBorder: (col: number) => boolean,
    horizontalBorder: (col: number, row: number) => boolean,
    freezeTrailingRows: number,
    rows: number,
    theme: FullTheme,
    verticalOnly: boolean = false,
    isHeader: boolean = false
) {
    if (spans !== undefined) {
        ctx.beginPath();
        ctx.save();
        ctx.rect(0, 0, width, height);
        for (const span of spans) {
            ctx.rect(span.x + 1, span.y + 1, span.width - 1, span.height - 1);
        }
        ctx.clip("evenodd");
    }
    const hColor = isHeader ? theme.headerBorderColor : (theme.horizontalBorderColor ?? theme.borderColor);
    const vColor = isHeader ? theme.headerBorderColor : theme.borderColor;

    const { minX, maxX, minY, maxY } = getMinMaxXY(drawRegions, width, height);

    const toDraw: { x1: number; y1: number; x2: number; y2: number; color: string }[] = [];

    ctx.beginPath();

    // vertical lines
    let x = 0.5;
    for (let index = 0; index < effectiveCols.length; index++) {
        const c = effectiveCols[index];
        if (c.width === 0) continue;
        x += c.width;
        const tx = c.stickyX === undefined ? (c.sticky ? x : x + translateX) : c.stickyX + c.width + 0.5;
        if (
            tx >= (c.clipRight === undefined ? minX : Math.max(minX, c.sticky ? 0 : getStickyWidth(effectiveCols))) &&
            tx <= Math.min(maxX, (c.clipRight ?? Number.POSITIVE_INFINITY) + 0.5) &&
            verticalBorder(c.clipRight === undefined ? index + 1 : c.sourceIndex + 1)
        ) {
            toDraw.push({
                x1: tx,
                y1: Math.max(effectiveCols[index + 1]?.group === undefined ? minY : groupHeaderHeight, minY),
                x2: tx,
                y2: Math.min(height, maxY),
                color: vColor,
            });
        }
    }

    let freezeY = height + 0.5;
    for (let i = rows - freezeTrailingRows; i < rows; i++) {
        const rh = getRowHeight(i);
        freezeY -= rh;
        // toDraw.push({ x1: minX, y1: freezeY, x2: maxX, y2: freezeY, color: hColor });
    }

    if (verticalOnly !== true) {
        // horizontal lines
        let rowX = 0.5;
        let endX = 0.5;
        const target = freezeY;

        for (let index = 0; index < effectiveCols.length; index++) {
            let row = cellYOffset;
            const c = effectiveCols[index];
            if (c.width === 0) continue;
            endX += c.width;
            const rawStart = c.stickyX ?? (c.sticky ? endX - c.width : endX - c.width + translateX);
            if (c.clipRight !== undefined)
                rowX = Math.max(rawStart, c.sticky ? 0.5 : getStickyWidth(effectiveCols) + 0.5);
            const txEnd =
                c.clipRight === undefined
                    ? c.sticky
                        ? endX
                        : endX + translateX
                    : Math.min(rawStart + c.width, c.clipRight + 0.5);
            let y = totalHeaderHeight + 0.5 + getRowHeight(row); // 绘制下划线

            while (y + translateY < target) {
                const ty = y + translateY;
                if (
                    (c.clipRight === undefined || txEnd > rowX) &&
                    ty >= minY &&
                    ty <= maxY - 1 &&
                    row < rows - freezeTrailingRows &&
                    horizontalBorder(c.sourceIndex, row)
                ) {
                    const rowTheme = getRowThemeOverride?.(row);
                    toDraw.push({
                        x1: rowX,
                        y1: ty,
                        x2: txEnd,
                        y2: ty,
                        color: rowTheme?.horizontalBorderColor ?? rowTheme?.borderColor ?? hColor,
                    });
                }
                row++;
                y += getRowHeight(row);
            }

            rowX = txEnd;
        }
    }

    const groups = groupBy(toDraw, line => line.color);
    ctx.lineWidth = theme.lineWidth;
    for (const g of Object.keys(groups)) {
        ctx.strokeStyle = g;
        for (const line of groups[g]) {
            ctx.moveTo(line.x1, line.y1);
            ctx.lineTo(line.x2, line.y2);
        }
        ctx.stroke();
        ctx.beginPath();
    }

    if (spans !== undefined) {
        ctx.restore();
    }
}
