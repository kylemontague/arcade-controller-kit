// SPDX-License-Identifier: Apache-2.0
import type {
  ControllerSession,
  SessionConfiguration,
  ScannerDecoder,
  KitOptions,
  TelemetryOptions,
  ControllerMemory,
  ScannerVerificationEvidence,
} from "./sdk/index.js";
export interface ControllerSetupOptions {
  container: HTMLElement;
  configuration: SessionConfiguration;
  simulation?: boolean;
  rememberControllers?: boolean;
  controllerMemory?: ControllerMemory;
  verificationStyle?: "tutorial" | "diagnostic";
  decoderFactories?: Record<string, () => ScannerDecoder>;
  filtering?: Record<string, KitOptions["filtering"]>;
  telemetry?: Record<string, TelemetryOptions>;
  commandTimeoutMs?: number;
  scannerInputMode?: "decoded-only" | "manual-attempts";
  delivery?: "frames" | "events";
  scannerDiscovery?: "fff0" | "18f0" | "all" | "profile";
  autoConnectFirstScanner?: boolean;
  preferredDeviceIds?: Record<string, string>;
  keyboardFallbacks?: Record<
    string,
    {
      mode: "held-key" | "double-trigger";
      pressCode: string;
      releaseCode: string;
      label?: string;
    }
  >;
  signal?: AbortSignal;
  save?: boolean;
}
export function runControllerSetup(options: ControllerSetupOptions): Promise<{
  session: ControllerSession;
  configuration: SessionConfiguration;
  persistence: "saved" | "unavailable" | "not-requested";
  rememberedControllers: {
    persistence: "saved" | "unavailable" | "not-requested";
    count: number;
  };
  scannerInput: {
    mode: "decoded-only" | "manual-attempts";
    sources: Record<string, ScannerVerificationEvidence>;
  };
}>;
