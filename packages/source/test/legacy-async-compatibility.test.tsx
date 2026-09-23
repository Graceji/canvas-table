import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { GridCellKind, type DataEditorRef, type Rectangle } from "@glideapps/glide-data-grid";
import { useAsyncDataSource } from "../src/use-async-data-source.js";

afterEach(cleanup);

// 这些调用使用旧版公开接口，在改动前后运行同一组断言
test.each(["none", "left", "bottom"])("legacy async loading with %s frozen regions", async mode => {
    const updateCells = vi.fn();
    const getRows = vi.fn(async ([start, end]: readonly [number, number]) =>
        Array.from({ length: end - start }, (_, i) => start + i)
    );
    const toCell = (row: number, col: number) => ({
        kind: GridCellKind.Text as const,
        data: `${col}:${row}`,
        displayData: `${col}:${row}`,
        allowOverlay: false,
    });
    const gridRef = { current: { updateCells } as unknown as DataEditorRef };
    const onEdited = () => undefined;
    const { result } = renderHook(() => useAsyncDataSource(10, 2, getRows, toCell, onEdited, gridRef));
    await waitFor(() => expect(result.current.getCellContent([0, 0])).toMatchObject({ data: "0:0" }));
    getRows.mockClear();
    updateCells.mockClear();
    const freezeRegions: Rectangle[] =
        mode === "left"
            ? [{ x: 0, y: 50, width: 1, height: 5 }]
            : mode === "bottom"
              ? [{ x: 20, y: 999, width: 2, height: 1 }]
              : [];
    act(() =>
        result.current.onVisibleRegionChanged?.({ x: 20, y: 50, width: 2, height: 5 }, 0, 0, {
            selected: undefined,
            freezeRegions,
        })
    );
    await waitFor(() => expect(result.current.getCellContent([20, 69])).toMatchObject({ data: "20:69" }));
    expect(getRows.mock.calls.map(([range]) => range)).toEqual([
        [40, 50],
        [50, 60],
        [60, 70],
    ]);
    const cells = updateCells.mock.calls.flatMap(([damage]) => damage.map(({ cell }: { cell: number[] }) => cell));
    expect(cells).toEqual(Array.from({ length: 30 }, (_, i) => [20, 21, 22].map(col => [col, i + 40])).flat());
});
