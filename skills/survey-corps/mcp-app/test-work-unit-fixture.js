"use strict";

// Shared complete work_unit base for test snapshots; negative contract cases
// should construct an incomplete object directly so they exercise validation.
function testWorkUnit(overrides = {}) {
  return {
    work_unit_id: "test-work-unit",
    target: "Test task",
    task_type: "功能开发",
    reference_version: "test:v1",
    ...overrides,
  };
}

module.exports = { testWorkUnit };
