import { test } from "node:test";
import assert from "node:assert/strict";
import { UI_LIMITS as backendLimits } from "../backend/src/ui/limits.ts";
import { UI_LIMITS as frontendLimits } from "../frontend/src/generative-ui/limits.ts";
import { ALLOWED_TYPES as backendTypes } from "../backend/src/ui/allowedTypes.ts";
import { ALLOWED_TYPES as frontendTypes } from "../frontend/src/generative-ui/allowedTypes.ts";
import { TRACKING_PARAMS as backendParams } from "../backend/src/trackingParams.ts";
import { TRACKING_PARAMS as frontendParams } from "../frontend/src/generative-ui/trackingParams.ts";

test("both packages enforce the same UI limits", () => {
  assert.deepEqual(frontendLimits, backendLimits);
});

test("both packages allow the same components", () => {
  assert.deepEqual([...frontendTypes].sort(), [...backendTypes].sort());
});

test("both packages strip the same tracking parameters", () => {
  assert.deepEqual([...frontendParams].sort(), [...backendParams].sort());
});
