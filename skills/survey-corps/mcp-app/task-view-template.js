"use strict";

const fs = require("node:fs");
const path = require("node:path");

const assets = path.join(__dirname, "assets");
const scriptTag = '<script src="sc-task-view.js"></script>';
const rendererFiles = [path.join(__dirname, "snapshot-validator.js"), path.join(__dirname, "workflow-policy.js"), path.join(assets, "sc-task-view.js")];

function readTaskViewTemplate() {
  const template = fs.readFileSync(path.join(assets, "sc-task-view.html"), "utf8");
  const script = rendererFiles.map(file => fs.readFileSync(file, "utf8")).join("\n");
  if (template.split(scriptTag).length !== 2) throw new Error("Task view must reference its renderer exactly once");
  // MCP resource URIs cannot resolve a relative script URL inside the host iframe.
  return template.replace(scriptTag, () => `<script>${script.replace(/<\/script/gi, "<\\/script")}</script>`);
}

function readTaskViewDocument(systemLocale) {
  if (typeof systemLocale !== "string" || !systemLocale.trim()) throw new TypeError("Task view requires the system locale");
  const shell = fs.readFileSync(path.join(assets, "sc-task-view-app.html"), "utf8");
  const hostPath = path.join(assets, "sc-task-view-host.js");
  const host = fs.readFileSync(hostPath, "utf8").replace("__SC_SYSTEM_LOCALE__", () => JSON.stringify(systemLocale));
  const app = shell
    .replace("__SC_TASK_VIEW__", () => readTaskViewTemplate())
    .replace("__SC_APP_SCRIPT__", () => host.replace(/<\/script/gi, "<\\/script"));
  if (app.includes("__SC_")) throw new Error("Task view document has unresolved placeholders");
  return app;
}

module.exports = { readTaskViewDocument, readTaskViewTemplate };
