# Checkbox 样式配置

内置 BooleanCell、marker-cell、索引列表头和外部调用的 `drawCheckbox` 共用同一个 Canvas 绘制函数，样式通过 `theme` 配置，不通过 CSS 修改。

默认外框尺寸为 14px，外框圆角为 1px，半选内方块尺寸为 8.75px、圆角为 1px，与外部 `CanvasTable/cells/checkbox-cell.ts` 的默认规格一致。原有 `roundingRadius` 仍可控制外框圆角；新增的 `checkboxBorderRadius` 优先级更高，仅影响 checkbox。`checkboxStyle: "circle"` 仍绘制圆形外框。

## 全局配置

在外部将业务颜色 token 映射到 grid 的主题字段，内部无需依赖业务 token 名称：

```tsx
import type { Theme } from "aim-data-grid";

const checkboxTheme: Partial<Theme> = {
    checkboxMaxSize: 14,
    checkboxBorderRadius: 1,
    checkboxIndeterminateInnerSize: 8.75,
    checkboxIndeterminateInnerBorderRadius: 1,
    checkboxBg: token.colorFillBtnRegular,
    checkboxActiveBg: token.colorPromptNormal,
    checkboxInnerColor: "#fff",
};

<DataEditor
    {...props}
    theme={{ ...theme, ...checkboxTheme }}
/>
```

`checkboxBg` 控制未选中及半选时的底色；`checkboxActiveBg` 控制选中底色、未选中 hover 底色和半选内方块颜色；`checkboxInnerColor` 控制勾选符号颜色。BooleanCell 的选中高亮仍使用原有 `accentColor` 逻辑。

## 只配置索引列

```tsx
<DataEditor
    {...props}
    rowMarkers={{
        kind: "both",
        fns: [{ type: "checkbox" }, { type: "number" }],
        theme: checkboxTheme,
        headerTheme: checkboxTheme,
        headerAlwaysVisible: true,
    }}
/>
```

`rowMarkers.theme` 覆盖索引列主题，`rowMarkers.headerTheme` 可进一步覆盖索引列表头。表头绘制尺寸也会采用覆盖后的 `checkboxMaxSize`。单个 marker 功能的 `size`、BooleanCell 的 `maxSize` 和 `drawCheckbox` 的显式 `maxSize` 参数，优先于主题尺寸。

## 与外部自定义 checkbox 共用配置

外部 `checkbox-cell.ts` 和筛选行 `rowMarkerCol-cell.ts` 统一读取主题规格。自定义 cell 的 `data.borderRadius`、`data.maxSize` 等作为单个 cell 的显式覆盖；未设置时继承主题。两者的字段对应关系如下：

| 外部 cell.data | 内部 theme |
| --- | --- |
| `maxSize` | `checkboxMaxSize` |
| `borderRadius` | `checkboxBorderRadius` |
| `indeterminateInnerSize` | `checkboxIndeterminateInnerSize` |
| `indeterminateInnerBorderRadius` | `checkboxIndeterminateInnerBorderRadius` |

外部 renderer 的半选状态现在也使用公共 `drawCheckbox`，`data.borderRadius` 映射为 `checkboxBorderRadius`，优先于主题配置。只读透明度和单元格级颜色 token 覆盖继续生效。

外部 `rowMarkerCol-cell.ts` 已移除写死的 18px 和垂直 padding，绘制、功能项布局及点击区域按主题尺寸同步计算；`item.size` 可单独覆盖尺寸。外部主题生成函数统一将 `colorFillBtnRegular`、`colorPromptNormal` 映射到 `checkboxBg`、`checkboxActiveBg`，显式 checkbox 颜色配置优先。

需要保留旧版默认外观时，可设置 `checkboxMaxSize: 18`、`checkboxBorderRadius: 2`、`checkboxIndeterminateInnerSize: 7`、`checkboxIndeterminateInnerBorderRadius: 0`。
