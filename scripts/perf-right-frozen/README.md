# 右固定列真实浏览器性能对照

从同一套测试页面构建三个生产版本，再用独立 Chrome 进程顺序测量。无需改动业务组件或安装新的项目依赖。

```sh
node scripts/perf-right-frozen/run.mjs --out /tmp/right-frozen-browser --build-only
node scripts/perf-right-frozen/run.mjs --out /tmp/right-frozen-browser --run-only --seconds 6 --repeats 3
```

- `baseline`：`--base` 指定的 Git 提交，默认 `2b678118`，不启用右固定。
- `current`：当前工作区源码，分别固定右侧 0、2、8 列。
- `staged`：当前工作区源码，但 `data-grid-render.walk.ts` 和 `data-grid-render.blit.ts` 使用暂存区版本，用于本次两处修复的前后对照。以后暂存区变化时，它不一定仍代表修复前版本；`manifest.json` 保存了基准提交和这两个文件的内容哈希。

页面使用 100,000 行、200 列、100px 列宽、32px 行高，表格 1000×600px，左固定 1 列、底部固定 1 行。右固定 8 列时，中间视口为 100px。使用生产 React、同一套依赖、DPR 1，不开启开发模式或 CPU 降速。

覆盖纵向 1920px/s、横向 960px/s、同时滚动两轴、24 段迷你折线自定义绘制、每秒最多 10 批可见数据刷新，以及窄中间视口的双缓冲。滚动速度基于经过的时间，不因丢帧降低输入负载。每个独立页面预热 1.5 秒后采样；三轮交替测试顺序。数据刷新使用普通单元格，以单独观察高频 damage 开销。

输出每轮原始帧间隔、平均 FPS、P50/P95/P99、最大帧间隔、超过 25ms 的帧比例、超过 50ms 的帧数、Long Tasks、绘制次数、取数次数，以及 Chrome Performance 的任务/脚本耗时和采样后 JS 堆大小。每轮验证右固定实际生效，并收集页面异常。第一轮保存右固定纵向场景截图。

这里的 FPS 是真实 Chrome 中 `requestAnimationFrame` 的回调频率，不是显示器实际呈现帧数，也不能单凭 60 FPS 判断 CPU 开销相同。默认使用 headless Chrome；JSON 同时记录 GPU/Canvas 加速状态。原生滚动由页面设置 `scrollTop`/`scrollLeft` 驱动，未覆盖真实鼠标滚轮、触控板、输入法及跨浏览器行为。截图和 CDP 数据在采样结束后获取，避免截图影响计时。

可选参数：

- `--only current-r8-vertical-text`：按场景名称过滤。
- `--seconds 10 --repeats 5`：加长采样。
- `--headed`：以有窗口模式复跑，需要保持页面前台可见。
- `--cpu-rate 4 --dpr 2 --only vertical-sparkline`：补充 4 倍 CPU 降速、DPR 2 的自定义绘制压力场景。降速是 Chrome 模拟，不代表特定低端设备。
- `--chrome /path/to/chrome`：指定 Chrome 可执行文件。
- `--playwright /path/to/playwright-core`：指定已有 Playwright 安装；默认先查找本地包，再查找 Codex bundled runtime。

修改页面或源码后应重新构建；`--run-only` 会测量输出目录中已经生成的版本。
