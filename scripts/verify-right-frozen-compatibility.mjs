import { spawn, execFileSync } from "node:child_process";
import { createWriteStream } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, readdir, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// 对照版本固定在右固定功能引入之前，也可通过第一个参数指定其他基准
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const baseRef = process.argv[2] ?? "2b678118";
const baseSha = execFileSync("git", ["rev-parse", `${baseRef}^{commit}`], { cwd: root, encoding: "utf8" }).trim();
const output = await mkdtemp(path.join(tmpdir(), "right-frozen-verification-"));
const baseline = path.join(output, "baseline");
await mkdir(baseline);
const archive = execFileSync("git", ["archive", baseSha], { cwd: root, maxBuffer: 128 * 1024 * 1024 });
execFileSync("tar", ["-x", "-C", baseline], { input: archive });

// 两个版本复用相同的运行时和依赖，避免版本差异污染对照结果
for (const relative of ["", "packages/core", "packages/source", "packages/cells"]) {
    try {
        await readdir(path.join(root, relative, "node_modules"));
        await symlink(path.join(root, relative, "node_modules"), path.join(baseline, relative, "node_modules"), "dir");
    } catch (error) {
        if (error.code !== "ENOENT" && error.code !== "EEXIST") throw error;
    }
}

// 同一组兼容性用例在旧版和候选版本运行，快照只允许来自旧版
for (const relative of [
    "packages/core/test/legacy-compatibility.test.tsx",
    "packages/core/test/__snapshots__/legacy-compatibility.test.tsx.snap",
    "packages/source/test/legacy-async-compatibility.test.tsx",
]) {
    await mkdir(path.dirname(path.join(baseline, relative)), { recursive: true });
    await copyFile(path.join(root, relative), path.join(baseline, relative));
}

async function run(version, workspace) {
    const name = `${version}-${workspace}`;
    const reportPath = path.join(output, `${name}.json`);
    const log = createWriteStream(path.join(output, `${name}.log`));
    const cwd = path.join(version === "baseline" ? baseline : root, "packages", workspace);
    const exitCode = await new Promise((resolve, reject) => {
        const child = spawn(
            process.execPath,
            [
                path.join(root, "node_modules/vitest/vitest.mjs"),
                "run",
                "--threads=false",
                "--reporter=json",
                `--outputFile=${reportPath}`,
            ],
            {
                cwd,
                env: { ...process.env, CI: "true", FORCE_COLOR: "0" },
                stdio: ["ignore", "pipe", "pipe"],
            }
        );
        child.stdout.pipe(log, { end: false });
        child.stderr.pipe(log, { end: false });
        child.on("error", reject);
        child.on("close", code => {
            log.end();
            resolve(code);
        });
    });
    const report = JSON.parse(await readFile(reportPath, "utf8"));
    if (
        report.numTotalTests === 0 ||
        report.testResults.some(suite => suite.status === "failed" && suite.assertionResults.length === 0) ||
        report.numRuntimeErrorTestSuites > 0 ||
        (exitCode !== 0 && report.numFailedTests === 0)
    ) {
        throw new Error(`${name} 未正常完成，详见 ${output}`);
    }
    console.log(`${name}: ${report.numPassedTests} 通过，${report.numFailedTests} 失败`);
    return report;
}

function assertions(report) {
    return new Map(
        report.testResults.flatMap(suite =>
            suite.assertionResults.map(test => [
                `${suite.name.split("/test/").at(-1)} :: ${test.fullName.trim()}`,
                { status: test.status, failures: test.failureMessages },
            ])
        )
    );
}

console.log(`基准 ${baseSha}\n报告目录 ${output}`);
const comparisons = [];
for (const workspace of ["core", "source", "cells"]) {
    const results = await Promise.allSettled([run("baseline", workspace), run("candidate", workspace)]);
    const rejected = results.find(result => result.status === "rejected");
    if (rejected !== undefined) throw rejected.reason;
    const [before, after] = results.map(result => result.value);
    const oldTests = assertions(before);
    const newTests = assertions(after);
    const changed = [];
    const inheritedFailures = [];
    for (const [name, oldTest] of oldTests) {
        const nextTest = newTests.get(name);
        if (
            nextTest === undefined ||
            nextTest.status !== oldTest.status ||
            JSON.stringify(nextTest.failures) !== JSON.stringify(oldTest.failures)
        ) {
            changed.push({ name, before: oldTest, after: nextTest });
        } else if (oldTest.status === "failed") inheritedFailures.push(name);
    }
    const added = [...newTests].filter(([name]) => !oldTests.has(name));
    const newFailures = added.filter(([, result]) => result.status !== "passed");
    const compatibilityFailures = [...oldTests].filter(
        ([name, result]) => name.includes("legacy-") && result.status !== "passed"
    );
    comparisons.push({
        workspace,
        baseline: { passed: before.numPassedTests, failed: before.numFailedTests },
        candidate: { passed: after.numPassedTests, failed: after.numFailedTests },
        added: added.length,
        changed,
        newFailures,
        compatibilityFailures,
        inheritedFailures,
    });
}

const passed = comparisons.every(
    result =>
        result.changed.length === 0 && result.newFailures.length === 0 && result.compatibilityFailures.length === 0
);
const report = { baseSha, node: process.version, createdAt: new Date().toISOString(), passed, comparisons };
await writeFile(path.join(output, "comparison.json"), JSON.stringify(report, null, 2) + "\n");
const lines = [
    "# 右固定兼容性对照",
    "",
    `基准：${baseSha}`,
    `运行时：${process.version}`,
    "",
    "| 包 | 旧版通过 / 失败 | 候选通过 / 失败 | 新增测试 | 已有断言差异 |",
    "| --- | --- | --- | --- | --- |",
    ...comparisons.map(
        r =>
            `| ${r.workspace} | ${r.baseline.passed} / ${r.baseline.failed} | ${r.candidate.passed} / ${r.candidate.failed} | ${r.added} | ${r.changed.length} |`
    ),
    "",
    passed ? "兼容性对照通过" : "兼容性对照未通过，不能作为兼容性验收依据",
    "",
    "通过条件：旧测试逐项状态和失败信息一致，兼容性用例在两个版本均通过，新增测试全部通过",
    "",
    "该结果不表示原有测试全部通过，也不替代浏览器、设备和性能验收",
    "",
    "## 原有失败",
    "",
    ...comparisons.flatMap(r => r.inheritedFailures.map(name => `- ${r.workspace}: ${name}`)),
    "",
];
await writeFile(path.join(output, "comparison.md"), lines.join("\n"));
console.log(`${passed ? "对照通过" : "对照失败"}：${path.join(output, "comparison.md")}`);
if (!passed) process.exitCode = 1;
