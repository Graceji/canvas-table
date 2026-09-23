import {
    type CellArray,
    CompactSelection,
    type DataEditorProps,
    type DataEditorRef,
    type EditableGridCell,
    type GridCell,
    GridCellKind,
    type Item,
    type Rectangle,
} from "@glideapps/glide-data-grid";
import range from "lodash/range.js";
import chunk from "lodash/chunk.js";
import React from "react";

type Range = readonly [startIndex: number, endIndex: number];
export type RowCallback<T> = (range: Range) => Promise<readonly T[]>;
export type RowToCell<T> = (row: T, col: number) => GridCell;
export type RowEditedCallback<T> = (cell: Item, newVal: EditableGridCell, rowData: T) => T | undefined;
export function useAsyncDataSource<TRowType>(
    pageSize: number,
    maxConcurrency: number,
    getRowData: RowCallback<TRowType>,
    toCell: RowToCell<TRowType>,
    onEdited: RowEditedCallback<TRowType>,
    gridRef: React.MutableRefObject<DataEditorRef | null>
): Pick<DataEditorProps, "getCellContent" | "onVisibleRegionChanged" | "onCellEdited" | "getCellsForSelection"> {
    pageSize = Math.max(pageSize, 1);
    const loadingRef = React.useRef(CompactSelection.empty());
    const dataRef = React.useRef<TRowType[]>([]);

    const [visiblePages, setVisiblePages] = React.useState<Rectangle & { freezeRegions?: readonly Rectangle[] }>({
        x: 0,
        y: 0,
        width: 0,
        height: 0,
    });
    const visiblePagesRef = React.useRef(visiblePages);
    visiblePagesRef.current = visiblePages;

    const onVisibleRegionChanged: NonNullable<DataEditorProps["onVisibleRegionChanged"]> = React.useCallback(
        (r, _tx, _ty, extras) => {
            setVisiblePages(current => {
                const sameRect = (a: Rectangle, b: Rectangle) =>
                    a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
                // 只有右固定生效时启用分区加载，旧用法保留原有预取和刷新范围
                const nextFrozen =
                    extras?.freezeTrailingRegion === undefined ? undefined : (extras.freezeRegions ?? []);
                const currentFrozen = current.freezeRegions ?? [];
                if (
                    sameRect(r, current) &&
                    (nextFrozen === undefined) === (current.freezeRegions === undefined) &&
                    (nextFrozen?.length ?? 0) === currentFrozen.length &&
                    (nextFrozen?.every((region, i) => sameRect(region, currentFrozen[i])) ?? true)
                )
                    return current;
                return nextFrozen === undefined ? r : { ...r, freezeRegions: nextFrozen };
            });
        },
        []
    );

    const getCellContent = React.useCallback<DataEditorProps["getCellContent"]>(
        cell => {
            const [col, row] = cell;
            const rowData: TRowType | undefined = dataRef.current[row];
            if (rowData !== undefined) {
                return toCell(rowData, col);
            }
            return {
                kind: GridCellKind.Loading,
                allowOverlay: false,
            };
        },
        [toCell]
    );

    const loadPage = React.useCallback(
        async (page: number) => {
            loadingRef.current = loadingRef.current.add(page);
            const startIndex = page * pageSize;
            const d = await getRowData([startIndex, (page + 1) * pageSize]);

            const vr = visiblePagesRef.current;

            const damageList: { cell: [number, number] }[] = [];
            const data = dataRef.current;
            for (let i = 0; i < d.length; i++) {
                data[i + startIndex] = d[i];
                if (vr.freezeRegions === undefined) {
                    for (let col = vr.x; col <= vr.x + vr.width; col++) {
                        damageList.push({ cell: [col, i + startIndex] });
                    }
                    continue;
                }
                const visibleColumns = new Set<number>();
                for (const region of [vr, ...(vr.freezeRegions ?? [])]) {
                    if (i + startIndex < region.y || i + startIndex >= region.y + region.height) continue;
                    for (let col = region.x; col < region.x + region.width; col++) visibleColumns.add(col);
                }
                for (const col of visibleColumns) damageList.push({ cell: [col, i + startIndex] });
            }
            gridRef.current?.updateCells(damageList);
        },
        [getRowData, gridRef, pageSize]
    );

    const getCellsForSelection = React.useCallback(
        (r: Rectangle): (() => Promise<CellArray>) => {
            return async () => {
                const firstPage = Math.max(0, Math.floor(r.y / pageSize));
                const lastPage = Math.floor((r.y + r.height) / pageSize);

                for (const pageChunk of chunk(
                    range(firstPage, lastPage + 1).filter(i => !loadingRef.current.hasIndex(i)),
                    maxConcurrency
                )) {
                    await Promise.all(pageChunk.map(loadPage));
                }

                const result: GridCell[][] = [];

                for (let y = r.y; y < r.y + r.height; y++) {
                    const row: GridCell[] = [];
                    for (let x = r.x; x < r.x + r.width; x++) {
                        row.push(getCellContent([x, y]));
                    }
                    result.push(row);
                }

                return result;
            };
        },
        [getCellContent, loadPage, maxConcurrency, pageSize]
    );

    React.useEffect(() => {
        const r = visiblePages;
        const firstPage = Math.max(0, Math.floor((r.y - pageSize / 2) / pageSize));
        const lastPage = Math.floor((r.y + r.height + pageSize / 2) / pageSize);
        const pages = new Set(range(firstPage, lastPage + 1));
        for (const region of r.freezeRegions ?? []) {
            if (region.height === 0) continue;
            const start = Math.max(0, Math.floor(region.y / pageSize));
            const end = Math.floor((region.y + region.height - 1) / pageSize);
            for (let page = start; page <= end; page++) pages.add(page);
        }
        for (const page of pages) {
            if (loadingRef.current.hasIndex(page)) continue;
            void loadPage(page);
        }
    }, [loadPage, pageSize, visiblePages]);

    const onCellEdited = React.useCallback(
        (cell: Item, newVal: EditableGridCell) => {
            const [, row] = cell;
            const current = dataRef.current[row];
            if (current === undefined) return;

            const result = onEdited(cell, newVal, current);
            if (result !== undefined) {
                dataRef.current[row] = result;
            }
        },
        [onEdited]
    );

    return {
        getCellContent,
        onVisibleRegionChanged,
        onCellEdited,
        getCellsForSelection,
    };
}
