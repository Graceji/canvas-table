import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { GridCellKind, type DataEditorRef } from "@glideapps/glide-data-grid";
import { useAsyncDataSource } from "../src/use-async-data-source.js";

afterEach(cleanup);

test("async pages load and repaint right and bottom-right regions without loading intervening rows", async () => {
    const updateCells = vi.fn();
    const getRows = vi.fn(async ([start, end]: readonly [number, number]) =>
        Array.from({ length: end - start }, (_, i) => start + i)
    );
    const gridRef = { current: { updateCells } as unknown as DataEditorRef };
    const toCell = (row: number, col: number) => ({
        kind: GridCellKind.Text as const,
        data: `${col}:${row}`,
        displayData: `${col}:${row}`,
        allowOverlay: false,
    });
    const onEdited = () => undefined;
    const { result } = renderHook(() => useAsyncDataSource(10, 2, getRows, toCell, onEdited, gridRef));
    act(() =>
        result.current.onVisibleRegionChanged?.({ x: 20, y: 50, width: 2, height: 5 }, 0, 0, {
            selected: undefined,
            freezeTrailingRegion: { x: 999, y: 50, width: 1, height: 5 },
            freezeRegions: [
                { x: 0, y: 50, width: 1, height: 5 },
                { x: 999, y: 50, width: 1, height: 5 },
                { x: 999, y: 999, width: 1, height: 1 },
            ],
        })
    );
    await waitFor(() => expect(result.current.getCellContent([999, 999])).toMatchObject({ data: "999:999" }));
    const damage = updateCells.mock.calls.flatMap(call => call[0]);
    expect(damage).toEqual(
        expect.arrayContaining([{ cell: [0, 50] }, { cell: [20, 50] }, { cell: [999, 50] }, { cell: [999, 999] }])
    );
    expect(damage.some(({ cell }: { cell: number[] }) => cell[0] === 500)).toBe(false);
    expect(getRows.mock.calls.some(([range]) => range[0] === 500)).toBe(false);
});
