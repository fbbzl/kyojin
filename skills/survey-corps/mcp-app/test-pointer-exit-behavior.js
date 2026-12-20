"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const playwright = process.env.SC_PLAYWRIGHT_PATH || path.join(os.homedir(), ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
const { chromium } = require(playwright);
const executablePath = [process.env.SC_BROWSER_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
].filter(Boolean).find(fs.existsSync);
assert.ok(executablePath, "Chrome or Edge is required for the SC pointer regression test");
const rendererPath = "skills/survey-corps/mcp-app/assets/sc-task-view.html";
const source = process.env.SC_POINTER_BASELINE
  ? spawnSync("git", ["show", process.env.SC_POINTER_BASELINE + ":" + rendererPath], { encoding: "utf8" })
  : { status: 0, stdout: require("./task-view-template").readTaskViewTemplate() };
assert.equal(source.status, 0, source.stderr);
const template = source.stdout;
// SC-UI-POINTER-001: recorded finished payload from the user-reported layout, excluding unused audit fields.
const finished = {
  "view_id": "sc-task-view:sc-summary-top-gap-20261026",
  "state": "workflow_ready",
  "work_unit": {
    "work_unit_id": "sc-summary-top-gap-20261026",
    "target": "总结收起文件栏，进行中显示完整路径并压缩文件栏加框",
    "task_type": "缺陷修复",
    "roles": [
      "dev",
      "cr",
      "qa"
    ],
    "role_selection_reason": "最小样式修复及独立审查验收",
    "reference_version": "f505cfb + FINAL:a64e92e11c5585fd5f316c6fe7ddab89b2a9bd6000f340349f53d0311646e891",
    "git": {
      "repository": "kyojin",
      "branch": "codex/sc-git-animated-emoji"
    },
    "summary": "文件栏内容高度26px、外高30px，保留2px圆角边框；进行中显示真实上报的完整路径，总结时不再保留文件栏和顶部空位。",
    "verified_scope": [
      "320/960下文件条内容26px、外高30px、四边2px；当前完整路径行无截字",
      "总结移除文件框与顶部占位；悬停及返回无高度抖动",
      "六项正式验证通过，同最终基线CR及QA通过，阻断0",
      "本机技能目录与插件缓存共6个副本hash一致；两处服务和UI contract烟测通过"
    ],
    "unverified_scope": [
      "跨浏览器与其他系统字体；宿主旧面板可能缓存模板"
    ],
    "risks": [],
    "metrics": {
      "elapsed_ms": 1488899
    }
  },
  "role_details": {
    "dev": {
      "status": "passed",
      "summary": "总结紧凑、文件半高加框及悬停尺寸修复完成",
      "metrics": {
        "elapsed_ms": 522746
      },
      "evidence": [
        "320/960长详情总结→悬停→返回外框尺寸一致",
        "总结标题距框16px；文件框内容26px、总30px，完整路径可读"
      ]
    },
    "cr": {
      "status": "passed",
      "metrics": {
        "elapsed_ms": 350068
      },
      "summary": "最终实现、三文件及高度探针均复审通过，阻断0",
      "evidence": [
        "最终聚合a64e92e11c5585fd5f316c6fe7ddab89b2a9bd6000f340349f53d0311646e891",
        "内容区裁切、边框外高及总结切换等高断言有效"
      ]
    },
    "qa": {
      "status": "passed",
      "metrics": {
        "elapsed_ms": 616085
      },
      "summary": "320/960布局与实际字形检查通过，未关闭阻断0",
      "evidence": [
        "behavior、UI contract、motion、gap、compact、height六项正式命令exit0",
        "当前完整行中英文字形无截字，内容26px/框总高30px/四边2px",
        "总结无文件栏及顶部占位；hover切换严格等高；页面和console错误0"
      ]
    }
  }
};
// SC-HANDOFF-FILES: retained delivery history must not show labels or disrupt finished iframe exit.
finished.handoffs = [{ work_unit_id: finished.work_unit.work_unit_id, reference_version: finished.work_unit.reference_version, handoff_id: "pointer:files", state: "ready_for_cr", from: "dev", to: "cr", handoff_result: "accepted", files: ["D:/workspace/kyojin/skills/survey-corps/mcp-app/assets/sc-task-view.html", "D:/workspace/kyojin/skills/survey-corps/mcp-app/test-ui-behavior.js"] }];
const evidence = fs.mkdtempSync(path.join(os.tmpdir(), "sc-pointer-exit-qa-"));
const report = { baseline: process.env.SC_POINTER_BASELINE || "working-tree", errors: [], console: [], cases: [], naturalHeights: [] };

async function fixture(browser, zoom, width = 680, reduced = false, payload = finished) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 1700 }, reducedMotion: reduced ? "reduce" : "no-preference" });
  page.on("pageerror", error => report.errors.push(error.message));
  page.on("console", message => { if (["error", "warning"].includes(message.type())) report.console.push(message.text()); });
  await page.setContent('<style>body{margin:0}iframe{position:absolute;left:20px;top:20px;height:1200px;border:0}</style><iframe></iframe>');
  await page.locator("iframe").evaluate((node, value) => { node.style.width = value.width + "px"; node.srcdoc = '<main id="root">' + value.html + '</main>'; }, { width, html: template });
  const frame = await page.locator("iframe").contentFrame();
  await frame.locator("body").evaluate((_, value) => {
    document.documentElement.style.zoom = value.zoom;
    renderSurveyCorpsTaskView(document.getElementById("root"), value.payload, { systemLocale: "zh-CN" });
    window.measure = () => {
      const view = document.querySelector(".sc-task-view").getBoundingClientRect();
      const panel = document.querySelector("[data-sc-role-preview]").getBoundingClientRect(), doc = document.documentElement;
      const body = document.querySelector("[data-sc-preview-body]");
      const frame = document.querySelector("[data-sc-lane-frame]").getBoundingClientRect();
      return { owner: document.getElementById("root").__scPreviewRole, view: [view.width, view.height, view.bottom], panel: [panel.width, panel.height, panel.top, panel.bottom], frameDeltas: [panel.top - frame.top, panel.bottom - frame.bottom], scroll: [doc.scrollWidth, doc.clientWidth, doc.scrollHeight, doc.clientHeight], gutter: innerWidth - doc.clientWidth, summaryVisible: document.querySelector("[data-sc-preview-summary] .sc-task-view__summary-title").checkVisibility({ visibilityProperty: true }), roleDetailsVisible: body.checkVisibility({ visibilityProperty: true }), roleDetailsText: body.textContent };
    };
  }, { zoom, payload });
  return { page, frame };
}

async function stableSummary(frame) {
  const sample = await frame.locator("body").evaluate(async () => {
    const sameGeometry = (left, right) => ["view", "panel"].every(key => left[key].length === right[key].length && left[key].every((value, index) => Math.abs(value - right[key][index]) < .02));
    let previous = measure(), stableFrames = 0;
    for (let index = 0; index < 60; index++) {
      await new Promise(requestAnimationFrame);
      const current = measure();
      stableFrames = current.owner === null && current.summaryVisible && sameGeometry(current, previous) ? stableFrames + 1 : 0;
      if (stableFrames === 3) return { ...current, stableFrames };
      previous = current;
    }
    return { ...measure(), stableFrames };
  });
  assert.equal(sample.owner, null, "the summary owns the preview after blur");
  assert.equal(sample.summaryVisible, true, "the summary is visible after blur");
  assert.equal(sample.stableFrames, 3, "summary geometry settles before pointer-exit tracing starts");
  return sample;
}

async function naturalLayout(frame) {
  return frame.locator("body").evaluate(() => {
    const root = document.getElementById("root"), workspace = root.querySelector("[data-sc-workspace]"), lane = root.querySelector(".sc-task-view__role-lane"), panel = root.querySelector("[data-sc-role-preview]"), sharedFrame = root.querySelector("[data-sc-lane-frame]");
    const inline = { workspaceAlignItems: workspace.style.alignItems, laneAlignSelf: lane.style.alignSelf, panelAlignSelf: panel.style.alignSelf };
    workspace.style.alignItems = "start"; lane.style.alignSelf = "start"; panel.style.alignSelf = "start"; void workspace.offsetHeight;
    const naturalLaneHeight = lane.getBoundingClientRect().height, naturalPanelHeight = panel.getBoundingClientRect().height, naturalFrameHeight = sharedFrame.getBoundingClientRect().height;
    workspace.style.alignItems = inline.workspaceAlignItems; lane.style.alignSelf = inline.laneAlignSelf; panel.style.alignSelf = inline.panelAlignSelf; void workspace.offsetHeight;
    const panelRect = panel.getBoundingClientRect(), frameRect = sharedFrame.getBoundingClientRect();
    return { naturalLaneHeight, naturalPanelHeight, naturalFrameHeight, expectedSharedHeight: Math.max(naturalFrameHeight, naturalPanelHeight), sharedPanelHeight: panelRect.height, sharedFrameHeight: frameRect.height, frameDeltas: [panelRect.top - frameRect.top, panelRect.bottom - frameRect.bottom] };
  });
}

function assertSharedNaturalHeight(sample, label) {
  assert.ok(Math.abs(sample.sharedPanelHeight - sample.expectedSharedHeight) < 1.5, label + " uses the larger natural lane or preview height");
  assert.ok(Math.abs(sample.sharedFrameHeight - sample.expectedSharedHeight) < 1.5, label + " sizes the role frame from the same natural maximum");
  assert.ok(sample.frameDeltas.every(delta => Math.abs(delta) < 1.5), label + " aligns panel and role frame at both edges");
}

async function pointerExit(browser, zoom, width = 680, reduced = false) {
  const { page, frame } = await fixture(browser, zoom, width, reduced);
  assert.equal(await frame.locator('.sc-task-view__connector-file').count(), 0, "finished tasks hide delivered file labels even when history is retained");
  let pointerBaseline = null;
  for (const role of ["dev", "cr", "qa"]) {
    await frame.locator('[data-sc-role="' + role + '"] > summary').hover();
    await page.waitForTimeout(60);
    let height = await frame.locator("body").evaluate(() => Math.ceil(document.querySelector(".sc-task-view").getBoundingClientRect().bottom + parseFloat(getComputedStyle(document.body).marginBottom) * parseFloat(getComputedStyle(document.documentElement).zoom)));
    await page.locator("iframe").evaluate((node, height) => node.style.height = height + "px", height);
    await page.waitForTimeout(40);
    const before = await stableSummary(frame);
    assert.equal(before.owner, null, "finished role hover keeps the task summary as owner");
    assert.equal(before.summaryVisible, true, "finished hover preserves the visible task summary");
    if (width > 560) assert.ok(before.frameDeltas.every(delta => Math.abs(delta) < 1.5), "desktop finished summary aligns with the shared role-frame edges");
    else assert.equal(before.roleDetailsVisible, false, "narrow finished layout keeps role details inline instead of in the preview");

    if (width <= 560) {
      for (const role of ["dev", "cr", "qa"]) {
        const summary = frame.locator('[data-sc-role="' + role + '"] > summary');
        await summary.click();
        const selected = await frame.locator('[data-sc-role="' + role + '"] > [data-sc-detail-body]').evaluate(node => ({ visible: node.checkVisibility({ visibilityProperty: true }), text: node.textContent }));
        assert.equal((await frame.locator("body").evaluate(() => measure())).summaryVisible, true, "narrow role selection retains the task summary");
        assert.equal(selected.visible, true, "narrow role selection exposes inline details");
        assert.match(selected.text, new RegExp(role === "dev" ? "总结紧凑" : role === "cr" ? "最终实现" : "320/960"), "narrow role selection shows the matching detail");
        await frame.locator("body").evaluate(() => document.activeElement.blur());
        await stableSummary(frame);
      }
      height = await frame.locator("body").evaluate(() => Math.ceil(document.querySelector(".sc-task-view").getBoundingClientRect().bottom + parseFloat(getComputedStyle(document.body).marginBottom) * parseFloat(getComputedStyle(document.documentElement).zoom)));
      await page.locator("iframe").evaluate((node, height) => node.style.height = height + "px", height);
      await page.waitForTimeout(40);
      pointerBaseline = await stableSummary(frame);
      await frame.locator("body").evaluate(() => {
        window.trace = []; window.tracing = true;
        function sample() { trace.push(measure()); if (tracing) requestAnimationFrame(sample); }
        sample();
      });
      await page.mouse.move(1100, 10, { steps: 5 });
      await page.waitForTimeout(100);
      const frames = await frame.locator("body").evaluate(() => { tracing = false; return trace; });
      const item = { zoom, width, reduced, iframeHeight: height, before: pointerBaseline, frames };
      report.cases.push(item);
      assert.ok(frames.length >= 3, "capture stable pointer-exit frames on narrow layout");
      for (const current of [pointerBaseline, ...frames]) {
        assert.equal(current.scroll[0], current.scroll[1], "narrow layout has no horizontal overflow");
        assert.equal(current.scroll[2], current.scroll[3], "narrow pointer exit has no vertical overflow");
        for (const key of ["view", "panel"]) current[key].forEach((value, index) => assert.ok(Math.abs(value - pointerBaseline[key][index]) < .02, "narrow summary exit preserves " + key + " geometry"));
      }
      assert.equal(frames.at(-1).summaryVisible, true, "narrow pointer exit keeps the task summary visible");
      break;
    }

    await frame.locator('[data-sc-role="' + role + '"] > summary').click();
    const selected = await frame.locator("body").evaluate(() => measure());
    assert.equal(selected.owner, role, "finished role click selects that role's task details");
    assert.equal(selected.summaryVisible, false, "selected finished role temporarily replaces the task summary");
    assert.equal(selected.roleDetailsVisible, true, "selected finished role details are visible");
    assert.match(selected.roleDetailsText, new RegExp(role === "dev" ? "总结紧凑" : role === "cr" ? "最终实现" : "320/960"), "selected finished role renders its own task information");
    assert.ok(selected.frameDeltas.every(delta => Math.abs(delta) < 1.5), "selected role details align with the shared role-frame edges");
    if (role === "dev" && width > 560) {
      const nextSummary = frame.locator('[data-sc-role="cr"] > summary');
      await nextSummary.hover();
      await page.mouse.down();
      try {
        await page.waitForTimeout(40);
        const pressed = await frame.locator("body").evaluate(() => measure());
        assert.equal(pressed.owner, "dev", "holding the mouse on the next finished role preserves the current preview");
        assert.equal(pressed.summaryVisible, false, "holding the mouse does not flash the task summary");
      } finally {
        await page.mouse.up();
      }
      const switched = await frame.locator("body").evaluate(() => measure());
      assert.equal(switched.owner, "cr", "releasing the mouse selects the next finished role");
      assert.equal(switched.summaryVisible, false, "the next role preview remains visible after release");
      await frame.locator('[data-sc-role="qa"] > summary').hover();
      await page.mouse.down();
      await page.waitForTimeout(40);
      assert.equal((await frame.locator("body").evaluate(() => measure())).owner, "cr", "a canceled role switch keeps the current preview while pressed");
      await page.mouse.move(1100, 10, { steps: 5 });
      await page.mouse.up();
      await page.waitForTimeout(40);
      const canceled = await frame.locator("body").evaluate(() => measure());
      assert.equal(canceled.owner, null, "releasing outside the role lane clears the pending switch");
      assert.equal(canceled.summaryVisible, true, "a canceled role switch restores the task summary");
    }
    await frame.locator("body").evaluate(() => document.activeElement.blur());
    const restored = await stableSummary(frame);
    assert.deepEqual(restored.panel, before.panel, "finished role blur preserves the shared panel geometry");
    assert.ok(restored.frameDeltas.every(delta => Math.abs(delta) < 1.5), "restored summary stays aligned with the shared role-frame edges");
    await frame.locator('[data-sc-role="' + role + '"] > summary').focus();
    const focused = await frame.locator("body").evaluate(() => measure());
    assert.equal(focused.owner, null, "finished keyboard focus keeps the task summary as owner");
    assert.deepEqual(focused.panel, before.panel, "finished keyboard focus preserves summary geometry");
    await frame.locator("body").evaluate(() => document.activeElement.blur());
    pointerBaseline = await stableSummary(frame);
    if (!pointerBaseline) throw new Error("Stable pointer-exit baseline was not measured.");
    if (width > 560) assertSharedNaturalHeight(await naturalLayout(frame), "finished task summary");
    await frame.locator("body").evaluate(() => {
      window.trace = []; window.tracing = true;
      function sample() { trace.push(measure()); if (tracing) requestAnimationFrame(sample); }
      sample();
    });
    await page.mouse.move(1100, 10, { steps: 5 });
    await page.waitForTimeout(100);
    const frames = await frame.locator("body").evaluate(() => { tracing = false; return trace; });
    const item = { zoom, width, reduced, role, iframeHeight: height, before: pointerBaseline, frames };
    report.cases.push(item);
    assert.ok(frames.length >= 3, "capture real animation frames during iframe exit");
    for (const current of [pointerBaseline, ...frames]) {
      assert.equal(current.scroll[0], current.scroll[1], "no horizontal overflow");
      assert.equal(current.scroll[2], current.scroll[3], "pointer exit must not introduce vertical overflow");
      for (const key of ["view", "panel"]) current[key].forEach((value, index) => assert.ok(Math.abs(value - pointerBaseline[key][index]) < .02, role + " stable summary exit preserves " + key + " geometry"));
    }
    assert.equal(frames.at(-1).summaryVisible, true, "pointer outside iframe returns to visible task summary");
  }
  await page.close();
}

const running = {
  view_id: "sc-task-view:height-pointer",
  state: "ready_for_qa",
  work_unit: { work_unit_id: "height-pointer", target: "角色间距与当前详情自然高度", task_type: "功能开发", reference_version: "test:v1", roles: ["cr", "qa"] },
  role_details: {
    cr: { status: "passed", summary: "长审查记录 ".repeat(260), evidence: ["已审查 ".repeat(50)], risks: ["边界检查"] },
    qa: { status: "running", summary: "执行测试", evidence: ["本轮检查"] },
  },
  handoffs: [{ work_unit_id: "height-pointer", reference_version: "test:v1", handoff_id: "height:files", state: "ready_for_qa", from: "cr", to: "qa", handoff_result: "accepted", files: ["XmlSchemaParser.java", "BasicSchemaType.java", "SchemaContext.java", "SchemaSerializer.java", "SchemaView.java", "SchemaSerializerConfiguration.java"] }],
};

async function heightSample(frame) {
  const sample = await frame.locator("body").evaluate(() => {
    const root = document.getElementById("root"), owner = root.__scPreviewRole;
    const box = selector => root.querySelector(selector).getBoundingClientRect();
    const panel = box("[data-sc-role-preview]"), lane = box(".sc-task-view__role-lane");
    const link = box("[data-sc-preview-link]:not([hidden])");
    const connector = box(".sc-task-view__connector"), labels = box(".sc-task-view__connector-files");
    return {
      owner, lane: lane.height, panel: panel.height, width: panel.width,
      frameTopDelta: panel.top - box("[data-sc-lane-frame]").top,
      frameBottomDelta: panel.bottom - box("[data-sc-lane-frame]").bottom, linkDelta: link.right - panel.left,
      linkInside: link.top >= panel.top && link.bottom <= panel.bottom,
      connectorExtra: connector.height - labels.height,
      fits: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    };
  });
  return { ...sample, ...await naturalLayout(frame) };
}

function assertNatural(sample, zoom) {
  assert.ok(sample.connectorExtra <= 40 * zoom, "file connector retains only its natural stems and padding");
  assert.ok(Math.abs(sample.frameTopDelta) < 1.5, "the detail panel top aligns with the shared role frame");
  assert.ok(Math.abs(sample.frameBottomDelta) < 1.5, "the detail panel bottom aligns with the shared role frame");
  assert.ok(Math.abs(sample.linkDelta) < 1.5 && sample.linkInside, "the ownership line meets the current panel");
  assertSharedNaturalHeight(sample, "the selected role detail");
  assert.equal(sample.fits, true, "current detail does not overflow horizontally");
}

// SC-HEIGHT-001, P1: six-file handoff, short/long previews, real pointer and keyboard routes.
async function naturalHeight(browser, zoom, width) {
  const { page, frame } = await fixture(browser, zoom, width, true, running);
  await frame.locator("[data-sc-role=qa] > summary").hover();
  const short = await heightSample(frame);
  assert.equal(await frame.locator(".sc-task-view__connector-file").count(), 6);
  assert.equal(short.owner, "qa"); assertNatural(short, zoom);
  assert.ok(short.naturalFrameHeight > short.naturalPanelHeight, "short right detail lets the taller role frame determine the shared height");
  await frame.locator("[data-sc-role=cr] > summary").hover();
  const long = await heightSample(frame);
  assert.equal(long.owner, "cr"); assertNatural(long, zoom);
  assert.ok(long.naturalPanelHeight > long.naturalFrameHeight, "long right detail determines the shared height");
  assert.ok(long.panel > short.panel + 100 * zoom, "long details expand only their own preview");
  assert.ok(Math.abs(long.naturalLaneHeight - short.naturalLaneHeight) < 1.5, "detail changes do not expand the natural role chain height");
  await frame.locator("[data-sc-role=qa] > summary").hover();
  const restored = await heightSample(frame);
  assert.equal(restored.owner, "qa"); assertNatural(restored, zoom);
  assert.ok(Math.abs(restored.panel - short.panel) < 1.5, "short details shrink back after a long preview");
  await crossPreviewGap(page, frame);
  await frame.locator("[data-sc-role=cr] > summary").focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await frame.locator("[data-sc-preview-body]").evaluate(node => document.activeElement === node), true, "keyboard enters the owning detail");
  assert.equal((await heightSample(frame)).owner, "cr");
  await page.keyboard.press("Escape");
  assert.equal(await frame.locator("[data-sc-role=cr] > summary").evaluate(node => document.activeElement === node), true, "Escape returns to the owner");
  await frame.locator("body").evaluate(() => document.activeElement.blur());
  await frame.locator("[data-sc-role=qa] > summary").hover();
  const resized = await resizeAndLifecycle(page, frame, width, zoom);
  if (zoom === 1 && width === 680) await frame.locator(".sc-task-view").screenshot({ path: path.join(evidence, "six-files-qa.png") });
  report.naturalHeights.push({ zoom, width, short, long, restored, resized });
  await page.close();
}

async function crossPreviewGap(page, frame) {
  const card = await frame.locator("[data-sc-role=qa] > summary").boundingBox();
  const panel = await frame.locator("[data-sc-role-preview]").boundingBox();
  const y = card.y + card.height / 2;
  await page.mouse.move(card.x + card.width - 2, y);
  await page.mouse.move((card.x + card.width + panel.x) / 2, y, { steps: 5 });
  assert.equal((await heightSample(frame)).owner, "qa", "the workspace gap keeps the current owner");
  await page.mouse.move(panel.x + 8, y, { steps: 5 });
  assert.equal((await heightSample(frame)).owner, "qa", "the pointer can enter the short preview");
  await page.mouse.move(1100, 10, { steps: 5 });
  const exited = await frame.locator("body").evaluate(() => {
    const root = document.getElementById("root");
    return { owner: root.__scPreviewRole, text: root.querySelector("[data-sc-preview-body]").textContent };
  });
  assert.equal(exited.owner, null, "iframe exit leaves the preview empty without a user-selected role");
  assert.equal(exited.text, "", "iframe exit does not substitute the active role detail");
}

// SC-HEIGHT-002, P1: iframe resize, rerender and root reattachment cannot leave the panel detached.
async function resizeAndLifecycle(page, frame, width, zoom) {
  await page.locator("iframe").evaluate((node, width) => node.style.width = width + "px", width === 960 ? 590 : 960);
  await page.waitForTimeout(80);
  await frame.locator("[data-sc-role=qa] > summary").hover();
  const resized = await heightSample(frame); assertNatural(resized, zoom);
  await frame.locator("body").evaluate((_, payload) => {
    renderSurveyCorpsTaskView(document.getElementById("root"), payload, { systemLocale: "zh-CN" });
    renderSurveyCorpsTaskView(document.getElementById("root"), payload, { systemLocale: "zh-CN" });
  }, running);
  assertNatural(await heightSample(frame), zoom);
  await frame.locator("body").evaluate(() => { window.detachedRoot = document.getElementById("root"); detachedRoot.remove(); });
  await frame.locator("body").evaluate((_, payload) => { document.body.append(detachedRoot); renderSurveyCorpsTaskView(detachedRoot, payload, { systemLocale: "zh-CN" }); }, running);
  assertNatural(await heightSample(frame), zoom);
  return resized;
}

// SC-HEIGHT-003, P2: narrow screens retain native inline detail expansion.
async function narrowHeight(browser, zoom) {
  const { page, frame } = await fixture(browser, zoom, 320, true, running);
  assert.equal(await frame.locator("[data-sc-role-preview]").isVisible(), false);
  assert.equal(await frame.locator("[data-sc-role=qa] > [data-sc-detail-body]").isVisible(), false);
  await frame.locator("[data-sc-role=qa] > summary").click();
  assert.equal(await frame.locator("[data-sc-role=qa] > [data-sc-detail-body]").isVisible(), true);
  await frame.locator("[data-sc-role=cr] > summary").click();
  assert.equal(await frame.locator("[data-sc-role=cr] > [data-sc-detail-body]").isVisible(), true);
  assert.equal(await frame.locator("[data-sc-role=qa] > [data-sc-detail-body]").isVisible(), false);
  assert.equal(await frame.locator("body").evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  report.naturalHeights.push({ zoom, width: 320, inline: true });
  await page.close();
}

// SC-HOVER-002, P1: a constrained host must stay geometrically stable while a
// role preview changes, and pending roles must not become selectable controls.
async function constrainedHoverAndPending(browser) {
  const pendingPayload = structuredClone(running);
  pendingPayload.view_id = "sc-task-view:hover-pending";
  pendingPayload.state = "ready_for_cr";
  pendingPayload.role_details.cr.status = "running";
  pendingPayload.role_details.qa.status = "pending";
  pendingPayload.handoffs = [];
  const { page, frame } = await fixture(browser, 1, 680, true, pendingPayload);
  await page.locator("iframe").evaluate(node => {
    node.style.height = "260px";
    node.style.overflow = "auto";
  });
  const sample = () => frame.locator("body").evaluate(() => {
    const root = document.getElementById("root");
    const view = document.querySelector(".sc-task-view");
    const doc = document.documentElement;
    const panel = document.querySelector("[data-sc-role-preview]");
    return {
      owner: root.__scPreviewRole,
      previewText: root.querySelector("[data-sc-preview-body]").textContent,
      clicked: root.__scClickedRole || null,
      open: [...root.querySelectorAll("details[data-sc-role][open]")].map(node => node.dataset.scRole),
      view: [view.getBoundingClientRect().width, view.getBoundingClientRect().height],
      panel: [panel.getBoundingClientRect().width, panel.getBoundingClientRect().height],
      panelVisibility: getComputedStyle(panel).visibility,
      pendingSummary: (() => {
        const summary = root.querySelector("[data-sc-role=qa] > summary");
        return { ariaDisabled: summary.getAttribute("aria-disabled"), tabIndex: summary.tabIndex };
      })(),
      document: [doc.scrollWidth, doc.clientWidth, doc.scrollHeight, doc.clientHeight],
      body: [document.body.scrollWidth, document.body.clientWidth, document.body.scrollHeight, document.body.clientHeight],
    };
  });
  const before = await sample();
  await frame.locator("[data-sc-role=cr] > summary").hover();
  await page.waitForTimeout(60);
  const hovered = await sample();
  assert.equal(hovered.owner, "cr", "hovering a running role selects its preview");
  assert.equal(hovered.clicked, null, "hover does not create a click selection");
  assert.equal(hovered.document[0], hovered.document[1], "running-role hover has no horizontal document overflow");
  assert.equal(hovered.body[0], hovered.body[1], "running-role hover has no horizontal body overflow");
  assert.equal(hovered.view[0], before.view[0], "running-role hover preserves view width");
  await frame.locator("[data-sc-role=cr] > summary").click();
  await page.waitForTimeout(40);
  const selected = await sample();
  assert.equal(selected.clicked, "cr", "started role click selects its detail");
  await frame.locator("[data-sc-role=qa] > summary").hover();
  const pinned = await sample();
  assert.equal(pinned.owner, "cr", "an explicit click keeps its detail selected over pending-role hover");
  assert.equal(pinned.previewText, selected.previewText, "pending hover does not replace the explicitly selected detail");
  assert.equal(pinned.panelVisibility, "visible", "the selected detail keeps its information frame visible");
  await frame.locator("[data-sc-role=cr] > summary").click();
  assert.equal((await sample()).clicked, null, "clicking the selected role again clears the pinned preview");
  await frame.locator("[data-sc-role=qa] > summary").hover();
  await page.waitForTimeout(40);
  const pendingHover = await sample();
  assert.equal(pendingHover.owner, null, "pending role clears the prior detail preview");
  assert.equal(pendingHover.previewText, "", "pending role hover does not leave stale detail content in the preview");
  assert.notEqual(pendingHover.owner, "qa", "pending role does not become a detail preview target");
  assert.equal(pendingHover.panelVisibility, "hidden", "pending role hover hides the empty task information frame");
  assert.ok(pendingHover.panel[1] < selected.panel[1], "clearing the stale preview returns the hidden panel to its content-free height");
  assert.equal(pendingHover.clicked, null, "pending hover does not create or restore a click selection");
  assert.deepEqual(pendingHover.pendingSummary, { ariaDisabled: "true", tabIndex: -1 }, "pending summary is disabled and excluded from sequential tab order");
  await frame.locator("[data-sc-role=cr] > summary").focus();
  await page.keyboard.press("Tab");
  const tabFocus = await frame.locator("body").evaluate(() => ({
    leftStartedSummary: document.activeElement !== document.querySelector("[data-sc-role=cr] > summary"),
    skippedPendingSummary: document.activeElement !== document.querySelector("[data-sc-role=qa] > summary"),
  }));
  assert.deepEqual(tabFocus, { leftStartedSummary: true, skippedPendingSummary: true }, "sequential Tab leaves the started summary without focusing the pending summary");
  await frame.locator("[data-sc-role=qa] > summary .sc-task-view__role-name").hover();
  assert.equal((await sample()).panelVisibility, "hidden", "moving within the pending card keeps the empty frame hidden");

  const iframeBox = await page.locator("iframe").boundingBox();
  const pendingConnector = await frame.locator("[data-sc-role=qa]").evaluate(node => {
    const rect = node.previousElementSibling.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await page.mouse.move(iframeBox.x + pendingConnector.x, iframeBox.y + pendingConnector.y, { steps: 4 });
  await page.waitForTimeout(40);
  const workspaceGapRestored = await sample();
  assert.equal(workspaceGapRestored.panelVisibility, "visible", "leaving pending card for workspace gap restores the detail frame");
  assert.equal(workspaceGapRestored.owner, null, "workspace gap does not substitute the current started-role detail");
  assert.equal(workspaceGapRestored.previewText, "", "workspace gap leaves unselected role detail empty");

  await frame.locator("[data-sc-role=qa] > summary").hover();
  const reservedPreview = await frame.locator("[data-sc-role-preview]").evaluate(node => {
    const rect = node.getBoundingClientRect();
    const viewport = { left: 0, top: 0, right: document.documentElement.clientWidth, bottom: document.documentElement.clientHeight };
    const intersection = {
      left: Math.max(rect.left, viewport.left),
      top: Math.max(rect.top, viewport.top),
      right: Math.min(rect.right, viewport.right),
      bottom: Math.min(rect.bottom, viewport.bottom),
    };
    const x = (intersection.left + intersection.right) / 2;
    const y = (intersection.top + intersection.bottom) / 2;
    const hitRole = document.elementFromPoint(x, y)?.closest("[data-sc-role]")?.dataset.scRole || null;
    return { x, y, viewport, intersection, hitRole };
  });
  assert.ok(reservedPreview.intersection.left < reservedPreview.intersection.right, "the preview overlaps the iframe viewport horizontally");
  assert.ok(reservedPreview.intersection.top < reservedPreview.intersection.bottom, "the preview overlaps the iframe viewport vertically");
  assert.ok(reservedPreview.x >= reservedPreview.viewport.left && reservedPreview.x < reservedPreview.viewport.right, "the preview target stays inside the iframe viewport horizontally");
  assert.ok(reservedPreview.y >= reservedPreview.viewport.top && reservedPreview.y < reservedPreview.viewport.bottom, "the preview target stays inside the iframe viewport vertically");
  assert.equal(reservedPreview.hitRole, null, "the hidden preview target does not hit a role card");
  await frame.locator("body").evaluate(() => {
    window.lastPointerMove = null;
    document.addEventListener("pointermove", event => { window.lastPointerMove = { x: event.clientX, y: event.clientY }; }, true);
  });
  await page.mouse.move(iframeBox.x + reservedPreview.x, iframeBox.y + reservedPreview.y, { steps: 4 });
  await page.waitForTimeout(40);
  const pointerLanding = await frame.locator("body").evaluate(() => window.lastPointerMove);
  assert.ok(pointerLanding, "the pointer move reaches the iframe document");
  assert.ok(Math.abs(pointerLanding.x - reservedPreview.x) < 1 && Math.abs(pointerLanding.y - reservedPreview.y) < 1, "the pointer stays inside the iframe at the reserved preview target");
  const previewAreaRestored = await sample();
  assert.equal(previewAreaRestored.panelVisibility, "visible", "moving over the reserved preview area restores the detail frame");
  assert.equal(previewAreaRestored.owner, null, "reserved preview area does not substitute the current started-role detail");
  assert.equal(previewAreaRestored.previewText, "", "reserved preview area leaves unselected role detail empty");

  await frame.locator("[data-sc-role=qa] > summary").hover();
  await frame.locator("[data-sc-role=cr] > summary").hover();
  await page.waitForTimeout(40);
  const nextRoleTakesOver = await sample();
  assert.equal(nextRoleTakesOver.panelVisibility, "visible", "moving from pending to a started role restores the detail frame");
  assert.equal(nextRoleTakesOver.owner, "cr", "the started role takes over preview after pending hover");

  await frame.locator("[data-sc-role=cr] > summary").click();
  const beforePendingClick = await sample();
  assert.equal(beforePendingClick.clicked, "cr", "a started-role click pins its detail before pending interaction checks");
  await frame.locator("[data-sc-role=qa] > summary").click();
  await page.waitForTimeout(40);
  const pendingClick = await sample();
  assert.equal(pendingClick.clicked, "cr", "pending click cannot replace the started-role selection");
  assert.deepEqual(pendingClick.open, beforePendingClick.open, "pending click cannot toggle a role details panel");
  await frame.locator("[data-sc-role=qa] > summary").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  const pendingKeyboard = await sample();
  assert.equal(pendingKeyboard.clicked, "cr", "pending Enter and Space cannot select the role");
  assert.deepEqual(pendingKeyboard.open, beforePendingClick.open, "pending Enter and Space cannot toggle details");
  await frame.locator("[data-sc-role=cr] > summary").hover();
  const restoredPreview = await sample();
  assert.equal(restoredPreview.panelVisibility, "visible", "hovering a started role restores its detail frame");
  assert.equal(restoredPreview.owner, "cr", "started role remains a valid detail preview");
  assert.equal(await frame.locator("body").evaluate(() => {
    const panel = document.querySelector("[data-sc-role-preview]");
    const body = document.querySelector("[data-sc-preview-body]");
    return panel.checkVisibility({ visibilityProperty: true }) && body.checkVisibility({ visibilityProperty: true });
  }), true, "started-role preview and its detail body are visible before pending ArrowRight");
  await frame.locator("[data-sc-role=qa] > summary").focus();
  const beforePendingArrowRight = await sample();
  await page.keyboard.press("ArrowRight");
  const afterPendingArrowRight = await sample();
  assert.equal(afterPendingArrowRight.clicked, beforePendingArrowRight.clicked, "pending ArrowRight cannot change the selected role");
  assert.deepEqual(afterPendingArrowRight.open, beforePendingArrowRight.open, "pending ArrowRight cannot change expanded role details");
  assert.equal(await frame.locator("body").evaluate(() => document.querySelector("[data-sc-role-preview]").contains(document.activeElement)), false, "pending ArrowRight cannot move focus into preview details");

  const startedConnector = await frame.locator("[data-sc-role=qa]").evaluate(node => {
    const rect = node.previousElementSibling.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await page.mouse.move(iframeBox.x + startedConnector.x, iframeBox.y + startedConnector.y, { steps: 4 });
  await page.waitForTimeout(40);
  const startedRoleAcrossGap = await sample();
  assert.equal(startedRoleAcrossGap.panelVisibility, "visible", "started-role hover remains visible across the workspace gap");
  assert.equal(startedRoleAcrossGap.owner, "cr", "workspace gap preserves the started-role preview owner");

  await frame.locator("[data-sc-role=qa] > summary").hover();
  await page.waitForTimeout(40);
  const pendingHoverAgain = await sample();
  assert.equal(pendingHoverAgain.panelVisibility, "visible", "a pinned role keeps the information frame visible during pending hover");
  assert.equal(pendingHoverAgain.owner, "cr", "pending hover does not replace the pinned role preview");
  await page.mouse.move(1100, 10, { steps: 5 });
  await page.waitForTimeout(40);
  const pointerExitRestored = await sample();
  assert.equal(pointerExitRestored.panelVisibility, "visible", "leaving the pending role preserves the pinned information frame");
  assert.equal(pointerExitRestored.owner, "cr", "leaving the pending role preserves the pinned preview owner");
  report.constrainedHover = { before, hovered, selected, pendingHover, workspaceGapRestored, previewAreaRestored, nextRoleTakesOver, pendingClick, pendingKeyboard, restoredPreview, startedRoleAcrossGap, pendingHoverAgain, pointerExitRestored };
  await page.close();
}

async function readingAndScroll(browser) {
  const { page, frame } = await fixture(browser, 1);
  const file = "D:/workspace/kyojin/skills/survey-corps/mcp-app/" + "long-directory/".repeat(30) + "Abc_gjpqy_中文.js";
  const payload = structuredClone(finished);
  payload.view_id = "pointer-exit:running"; payload.state = "dev_in_progress";
  payload.role_details.dev = { status: "running", summary: "真实长内容 ".repeat(1200), evidence: ["evidence"], file_activity: { previous: "D:/workspace/kyojin/src/A.js", current: file, next: "D:/workspace/kyojin/test/C.js" } };
  payload.role_details.cr.status = "pending"; payload.role_details.qa.status = "pending";
  await frame.locator("body").evaluate((_, payload) => renderSurveyCorpsTaskView(document.getElementById("root"), payload, { systemLocale: "zh-CN" }), payload);
  await page.locator("iframe").evaluate(node => node.style.height = "480px");
  await frame.locator("[data-sc-role=dev] > summary").hover();
  const line = frame.locator("[data-sc-role-preview] > [data-sc-file-activity] [data-sc-file-current]");
  assert.equal(await line.textContent(), file, "running paths remain complete");
  await line.focus(); await line.evaluate(node => { node.scrollLeft = node.scrollWidth; });
  const scroll = await line.evaluate(node => node.scrollLeft); assert.ok(scroll > 0, "long path can be read horizontally");
  await frame.locator("body").evaluate((_, payload) => renderSurveyCorpsTaskView(document.getElementById("root"), payload, { systemLocale: "zh-CN" }), payload);
  assert.deepEqual(await line.evaluate(node => [document.activeElement === node, node.scrollLeft]), [true, scroll], "same-file refresh preserves reading focus and position");
  await frame.locator("body").evaluate(() => { document.activeElement.blur(); window.scrollTo(0, 0); });
  await page.mouse.move(650, 400); await page.mouse.wheel(0, 500); await page.waitForTimeout(120);
  const state = await frame.locator("body").evaluate(() => ({ y: scrollY, scroll: document.documentElement.scrollHeight, client: document.documentElement.clientHeight, overflow: getComputedStyle(document.documentElement).overflowY }));
  report.reading = { file, horizontalScroll: scroll, ...state };
  assert.ok(state.scroll > state.client && state.y > 0, "real long content retains native vertical scrolling");
  assert.ok(!["hidden", "clip"].includes(state.overflow), "scrollbars remain usable for long content");
  assert.equal(await frame.locator("body").evaluate(() => getComputedStyle(document.documentElement).scrollbarWidth), "none", "document scrollbar rail is hidden");
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath });
  try {
    for (const zoom of [.8, 1, 1.25]) await pointerExit(browser, zoom);
    await pointerExit(browser, 1, 320, true);
    for (const zoom of [.8, 1, 1.25]) {
      for (const width of [960, 680]) await naturalHeight(browser, zoom, width);
      await narrowHeight(browser, zoom);
    }
    await constrainedHoverAndPending(browser);
    await readingAndScroll(browser);
    assert.deepEqual(report.errors, []); assert.deepEqual(report.console, []);
    console.log("SC pointer and natural-height regression passed (three zooms, six-file handoff, gap, keyboard, resize, rerender, narrow layout and native scroll).");
  } finally {
    fs.writeFileSync(path.join(evidence, "result.json"), JSON.stringify(report, null, 2));
    console.log("Browser evidence retained: " + evidence);
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
