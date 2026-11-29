// SPDX-License-Identifier: Apache-2.0
import type { ControllerProfile } from "./sdk/index.js";
export function mountSetup(
  root: HTMLElement,
  options?: {
    profile?: ControllerProfile;
    gameBindings?: Record<string, string>;
    onApply?: (profile: ControllerProfile) => void;
  },
): () => void;
