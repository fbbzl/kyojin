"use strict";

const fs = require("node:fs");
const path = require("node:path");

const assets = path.join(__dirname, "assets");
const scriptTag = '<script src="sc-task-view.js"></script>';

function readTaskViewTemplate() {
  const template = fs.readFileSync(path.join(assets, "sc-task-view.html"), "utf8");
  const script = fs.readFileSync(path.join(assets, "sc-task-view.js"), "utf8");
  if (template.split(scriptTag).length !== 2) throw new Error("Task view must reference its renderer exactly once");
  // MCP resource URIs cannot resolve a relative script URL inside the host iframe.
  return template.replace(scriptTag, () => `<script>${script.replace(/<\/script/gi, "<\\/script")}</script>`);
}

module.exports = { readTaskViewTemplate };
