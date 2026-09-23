import * as React from "react";
import type { DataGridSearchProps } from "../internal/data-grid-search/data-grid-search.js";
import { type CellArray, type GridCell, GridCellKind } from "../internal/data-grid/data-grid-types.js";
import type { DataEditorProps } from "./data-editor.js";
import { clipColumnSpan } from "../common/frozen-columns.js";

type CellsForSelectionCallback = NonNullable<DataGridSearchProps["getCellsForSelection"]>;
export function useCellsForSelection(
    getCellsForSelectionIn: CellsForSelectionCallback | true | undefined,
    getCellContent: DataEditorProps["getCellContent"],
    getFilterCellContent: DataEditorProps["getFilterCellContent"],
    getRowMarkerFilterCellContent: DataEditorProps["getRowMarkerFilterCellContent"],
    rowMarkerOffset: number,
    abortController: AbortController,
    rows: number,
    rightColumnStartRef?: React.RefObject<number>
) {
    const getCellsForSelectionDirectWhenValid = React.useCallback<CellsForSelectionCallback>(
        rect => {
            const rightStart = rightColumnStartRef?.current ?? Number.POSITIVE_INFINITY;
            const clipCells = (cells: CellArray): CellArray => {
                if (!Number.isFinite(rightStart)) return cells;
                return cells.map(row => row.map((cell, x) => clipColumnSpan(cell, rect.x + x, rightStart)));
            };
            if (getCellsForSelectionIn === true) {
                const result: GridCell[][] = [];

                for (let y = rect.y; y < rect.y + rect.height; y++) {
                    const row: GridCell[] = [];
                    for (let x = rect.x; x < rect.x + rect.width; x++) {
                        if (x < 0 || y >= rows) {
                            row.push({
                                kind: GridCellKind.Loading,
                                allowOverlay: false,
                            });
                        } else if (rect.y === -3) {
                            // filter行
                            row.push(
                                getFilterCellContent?.(x) ?? {
                                    kind: GridCellKind.Loading,
                                    allowOverlay: false,
                                }
                            );
                        } else {
                            row.push(getCellContent([x, y]));
                        }
                    }
                    result.push(row);
                }

                return clipCells(result);
            }
            const result = getCellsForSelectionIn?.(rect, abortController.signal) ?? [];
            if (!Number.isFinite(rightStart)) return result;
            return typeof result === "function" ? async () => clipCells(await result()) : clipCells(result);
        },
        [
            abortController.signal,
            getCellContent,
            getCellsForSelectionIn,
            getFilterCellContent,
            rows,
            rightColumnStartRef,
        ]
    );
    const getCellsForSelectionDirect =
        getCellsForSelectionIn !== undefined ? getCellsForSelectionDirectWhenValid : undefined;
    const getCellsForSelectionMangled = React.useCallback<CellsForSelectionCallback>(
        rect => {
            if (getCellsForSelectionDirect === undefined) return [];
            const newRect = {
                ...rect,
                x: rect.x - rowMarkerOffset,
            };
            if (newRect.x < 0) {
                newRect.x = 0;
                newRect.width--;
                const r = getCellsForSelectionDirect(newRect, abortController.signal);
                const rowMarkerFilterCell = getRowMarkerFilterCellContent?.() ?? {
                    kind: GridCellKind.Loading,
                    allowOverlay: false,
                };

                if (typeof r === "function") {
                    return async () =>
                        // eslint-disable-next-line unicorn/no-await-expression-member
                        (await r()).map<CellArray[0]>(row => [rowMarkerFilterCell, ...row]);
                }
                return r.map(row => [rowMarkerFilterCell, ...row]);
            }
            return getCellsForSelectionDirect(newRect, abortController.signal);
        },
        [abortController.signal, getCellsForSelectionDirect, getRowMarkerFilterCellContent, rowMarkerOffset]
    );

    const getCellsForSelection = getCellsForSelectionIn !== undefined ? getCellsForSelectionMangled : undefined;

    return [getCellsForSelection, getCellsForSelectionDirect] as const;
}
