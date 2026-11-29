export interface ScanStart {
  readonly id: number;
  readonly time: number;
  readonly source: string;
  readonly simulated: boolean;
}
export interface SessionScanStart extends ScanStart {
  readonly slotId: string;
  readonly sourceId: string;
  readonly sourceEventId: number;
}
export interface ScanAttemptResult {
  id: number;
  start: ScanStart | SessionScanStart;
  outcome: "decoded" | "no-scan-observed" | "ambiguous" | "cancelled";
  scan: Scan | SessionScan | null;
  inferred: boolean;
  association: "time-window";
  timeoutMs: number;
}
export function createScanAttempts(
  controls: ControllerKit | ControllerSession,
  options?: { timeoutMs?: number; maxPending?: number; now?: () => number },
): {
  on(
    type: "start",
    handler: (event: {
      id: number;
      start: ScanStart | SessionScanStart;
    }) => void,
  ): () => void;
  on(type: "result", handler: (event: ScanAttemptResult) => void): () => void;
  on(
    type: "unassociatedscan",
    handler: (event: {
      scan: Scan | SessionScan;
      reason: "ambiguous" | "no-pending-start";
    }) => void,
  ): () => void;
  on(
    type: "overflow",
    handler: (event: { policy: "cancel-oldest" }) => void,
  ): () => void;
  getState(): { pending: number; destroyed: boolean };
  reset(): void;
  destroy(): void;
};
// SPDX-License-Identifier: Apache-2.0
export interface CommandResult {
  requestId: number;
  command: string;
  status: "transport-written" | "simulated";
  effectConfirmed: false;
}
export interface BatteryReading {
  percent: number;
  voltage: number;
}
export interface ScannerCommands {
  beep(): Promise<CommandResult>;
  setVolume(volume: "mute" | "low" | "medium" | "high"): Promise<CommandResult>;
  setScanMode(
    mode: "held" | "continuous" | "pulse" | "host",
  ): Promise<CommandResult>;
  triggerScan(options?: { seconds?: number }): Promise<CommandResult>;
  powerOff(): Promise<CommandResult>;
  readBattery(): Promise<BatteryReading>;
  readFirmware(): Promise<string>;
  readSleepSetting(): Promise<{ minutes: number }>;
  readModule(): Promise<string>;
}
export interface CommandCapabilities {
  beep: boolean;
  setVolume: boolean;
  setScanMode: boolean;
  triggerScan: boolean;
  powerOff: boolean;
  readBattery: boolean;
  readFirmware: boolean;
  readSleepSetting: boolean;
  readModule: boolean;
}
export type DeviceResponse =
  | (ScannerPacket & { kind: "frame"; payload: Uint8Array })
  | (ScannerPacket & { kind: "scanstart" })
  | { kind: "control"; bytes: Uint8Array; time: number }
  | {
      kind: "battery" | "firmware" | "sleepSetting" | "module";
      value: BatteryReading | string | { minutes: number };
      bytes: Uint8Array;
      time: number;
    };
export interface ScopedResult<T> {
  sourceId: string;
  slotId: string;
  result: T;
}
export interface SessionCommands {
  beep(options: { slotId: string }): Promise<ScopedResult<CommandResult>>;
  powerOff(options: { slotId: string }): Promise<ScopedResult<CommandResult>>;
  setVolume(options: {
    slotId: string;
    volume: "mute" | "low" | "medium" | "high";
  }): Promise<ScopedResult<CommandResult>>;
  setScanMode(options: {
    slotId: string;
    mode: "held" | "continuous" | "pulse" | "host";
  }): Promise<ScopedResult<CommandResult>>;
  triggerScan(options: {
    slotId: string;
    seconds?: number;
  }): Promise<ScopedResult<CommandResult>>;
  readBattery(options: {
    slotId: string;
  }): Promise<ScopedResult<BatteryReading>>;
  readFirmware(options: { slotId: string }): Promise<ScopedResult<string>>;
  readSleepSetting(options: {
    slotId: string;
  }): Promise<ScopedResult<{ minutes: number }>>;
  readModule(options: { slotId: string }): Promise<ScopedResult<string>>;
}
export function parseNetumReply(text: string): {
  kind: string;
  value: BatteryReading | string | { minutes: number };
} | null;
export interface BatteryUpdate {
  percent: number;
  updatedAt: number;
}
export interface FirmwareUpdate {
  value: string;
  updatedAt: number;
}
export interface TelemetryState {
  active: boolean;
  battery: BatteryUpdate | null;
  firmware: FirmwareUpdate | null;
}
export interface TelemetryOptions {
  /** Optional custom readers. When omitted together, kits use the captured NETUM BLE protocol. */
  readBattery?: () => Promise<number>;
  readFirmware?: () => Promise<string>;
  intervalMs?: number;
}
export interface Telemetry {
  on(type: "battery", handler: (event: BatteryUpdate) => void): () => void;
  on(type: "firmware", handler: (event: FirmwareUpdate) => void): () => void;
  on(
    type: "error",
    handler: (event: { code: string; message: string }) => void,
  ): () => void;
  start(): void;
  stop(): void;
  reset(): void;
  refresh(): Promise<TelemetryState>;
  getState(): TelemetryState;
  getCapabilities(): { battery: boolean; firmware: boolean };
  destroy(): void;
}
export function createTelemetry(
  options: TelemetryOptions & {
    canRead?: () => boolean;
    canPoll?: () => boolean;
  },
): Telemetry;
export type ResearchCommand =
  | "firmware"
  | "battery"
  | "sleepSetting"
  | "module"
  | "interface"
  | "beep"
  | "volumeMute"
  | "volumeHigh"
  | "volumeMedium"
  | "volumeLow"
  | "disableSleep"
  | "idle1"
  | "idle3"
  | "idle5"
  | "idle10"
  | "sdkHeld"
  | "sdkContinuous"
  | "sdkPulse"
  | "sdkHost"
  | "triggerScan"
  | "powerOff";
export interface ResearchCommandOptions {
  command: ResearchCommand;
  parameters?: { level?: number; seconds?: number };
  allowUnverified?: boolean;
}
export const RESEARCH_COMMANDS: Readonly<
  Record<
    ResearchCommand,
    Readonly<{
      label: string;
      text: string;
      effect: "query" | "setting" | "momentary" | "power";
      note: string;
    }>
  >
>;
export function buildResearchCommand(
  command: ResearchCommand,
  parameters?: { level?: number; seconds?: number },
): {
  command: ResearchCommand;
  text: string;
  effect: string;
  bytes: Uint8Array;
};
export interface ScannerConnectOptions {
  discovery?: "all" | "fff0" | "18f0";
  deviceId?: string;
}
export type DeviceName = "scanner" | "pedal";
export interface ControllerProfile {
  version: 1;
  pedal: {
    enabled: boolean;
    mode: "double-trigger" | "held-key";
    pressCode: string;
    releaseCode: string;
  };
  scanner: {
    discovery: "all" | "fff0" | "18f0";
    optionalServices: string[];
    namePrefix?: string;
    excludeNames?: string[];
    excludeNamePrefixes?: string[];
    transport?: "ble" | "serial";
    serialBaudRate?: number;
  };
}
export interface ScannerPacket {
  bytes: Uint8Array;
  text: string;
  characteristic: string;
  time: number;
}
export interface ScannerDecoder {
  push(packet: ScannerPacket): string[];
  reset(): void;
}
export interface Scan {
  readonly id: number;
  readonly value: string;
  readonly time: number;
  readonly source: string;
  readonly simulated: boolean;
}
export interface PedalChange {
  readonly pressed: boolean;
  readonly ready: boolean;
  readonly reset: boolean;
  readonly reason: string;
  readonly time: number;
  readonly source: string;
}
export interface ControllerState {
  paused: boolean;
  destroyed: boolean;
  ready: boolean;
  pedal: { pressed: boolean; ready: boolean };
  scanner: {
    connected: boolean;
    receiving: boolean;
    decodedInput: boolean;
    scanStartObserved: boolean;
  };
  telemetry: TelemetryState | null;
  queuedScans: number;
  droppedScans: number;
}
export interface FeedbackResult {
  command: string;
  status: "simulated" | "transport-written";
  effectConfirmed: false;
}
export interface ShutdownResult {
  scanner:
    | FeedbackResult
    | { status: "not-requested" }
    | { status: "failed"; message: string; code: string };
}
export interface Capabilities {
  commands: CommandCapabilities;
  pedal: { enabled: boolean; state: boolean; physicalDeviceIdentity: boolean };
  scanner: {
    enabled: boolean;
    rawPackets: boolean;
    transport: "ble" | "serial" | "simulation";
    decodedScans: boolean;
    scanStart: boolean;
    triggerPress: false;
    triggerRelease: false;
    missedShots: false;
  };
  feedback: { beep: boolean; powerOff: boolean; sleep: false };
  simulation: boolean;
  telemetry: { battery: boolean; firmware: boolean };
}
export interface KitEvents {
  scanstart: ScanStart;
  command: Omit<CommandResult, "status"> & {
    status: CommandResult["status"] | "device-replied";
  };
  battery: BatteryUpdate;
  firmware: FirmwareUpdate;
  commandresponse: DeviceResponse;
  feedback: FeedbackResult;
  scaninput: { value: string; time: number };
  scan: Scan;
  pedalchange: PedalChange;
  status: ControllerState;
  error: { code: string; message: string };
  overflow: { droppedScans: number; policy: "drop-oldest" };
  rawdata: ScannerPacket;
}
export interface ControllerKit {
  readonly commands: ScannerCommands;
  readonly telemetry?: Telemetry;
  on<K extends keyof KitEvents>(
    type: K,
    handler: (event: KitEvents[K]) => void,
  ): () => void;
  readonly devices: {
    pedal: PedalAdapter;
    scanner: NetumBleAdapter | NetumSerialAdapter;
  };
  readonly feedback: {
    beep(options?: { pattern?: "identify" }): Promise<FeedbackResult>;
    powerOff(): Promise<FeedbackResult>;
  };
  shutdown(options?: { powerOffScanner?: boolean }): Promise<ShutdownResult>;
  getState(): ControllerState;
  getCapabilities(): Capabilities;
  getScannerIdentity(): ScannerIdentity | null;
  readFrame(): ControllerState & { scans: Scan[] };
  listPermittedScanners(): Promise<{ id: string; name: string }[]>;
  connectScanner(options?: ScannerConnectOptions): Promise<void>;
  disconnectScanner(): void | Promise<void>;
  resume(): void;
  pause(reason?: string): void;
  destroy(): void | Promise<void>;
  simulation?: {
    scanStart(): void;
    scan(value: string): void;
    setPedalPressed(pressed: boolean): void;
  };
}
export interface KitOptions {
  commandTimeoutMs?: number;
  telemetry?: TelemetryOptions;
  profile?: ControllerProfile;
  required?: DeviceName[];
  optional?: DeviceName[];
  delivery?: "frames" | "events";
  filtering?: {
    pedalPressDebounceMs?: number;
    scanDuplicateWindowMs?: number;
    maxQueuedScans?: number;
  };
  scannerDecoder?: ScannerDecoder;
  simulation?: boolean;
  environment?: {
    target?: Window;
    document?: Document;
    bluetooth?: unknown;
    serial?: unknown;
  };
  now?: () => number;
}
export function createControllerKit(
  options: KitOptions & { simulation: true },
): ControllerKit & { simulation: NonNullable<ControllerKit["simulation"]> };
export function createControllerKit(options?: KitOptions): ControllerKit;
export function createDelimitedDecoder(options?: {
  delimiter?: string;
  maxBufferLength?: number;
}): ScannerDecoder;
export const DEFAULT_PROFILE: ControllerProfile;
export function validateProfile(input: unknown): ControllerProfile;
export function loadProfile(
  storage?: Pick<Storage, "getItem">,
): ControllerProfile;
export function saveProfile(
  profile: ControllerProfile,
  storage?: Pick<Storage, "setItem">,
): ControllerProfile;
export function bindingConflicts(
  profile: ControllerProfile,
  gameBindings?: Record<string, string>,
): { action: string; code: string }[];
export const NETUM: Readonly<{
  service: string;
  notify: string;
  write: string;
  alternate: string;
}>;
export class PedalAdapter {
  constructor(
    config: ControllerProfile["pedal"],
    environment?: { target?: Window; document?: Document },
  );
  readonly state: { pressed: boolean; armed: boolean; active: boolean };
  on(type: string, handler: (event: any) => void): () => void;
  arm(): void;
  disarm(reason?: string): void;
  destroy(): void;
}
export class NetumBleAdapter {
  constructor(
    config: ControllerProfile["scanner"],
    environment?: { bluetooth?: unknown },
  );
  on(type: string, handler: (event: any) => void): () => void;
  readonly deviceInfo: { id: string; name: string; connected: boolean } | null;
  listPermittedDevices(): Promise<{ id: string; name: string }[]>;
  testCommand(
    options: ResearchCommandOptions,
  ): Promise<{ status: "transport-written"; effectConfirmed: false }>;
  testBeep(options?: {
    level?: number;
    allowUnverified?: boolean;
  }): Promise<{ status: "transport-written"; effectConfirmed: false }>;
  connect(options?: ScannerConnectOptions): Promise<void>;
  disconnect(): void;
  destroy(): void;
}
export function createControllers(options?: {
  profile?: ControllerProfile;
  environment?: KitOptions["environment"];
}): {
  profile: ControllerProfile;
  pedal: PedalAdapter;
  scanner: NetumBleAdapter | NetumSerialAdapter;
  destroy(): void;
};
export interface ControllerSourceConfiguration {
  inputKind?: "pedal" | "keyboard";
  id: string;
  type: DeviceName;
  profile?: ControllerProfile;
}
export interface ControllerSlotConfiguration {
  id: string;
  required: DeviceName[];
  assignments: Partial<Record<DeviceName, string>>;
}
export interface SessionConfiguration {
  version: 1;
  sources: ControllerSourceConfiguration[];
  slots: ControllerSlotConfiguration[];
}
export interface ControllerSlotState {
  telemetry: TelemetryState | null;
  inputKind: "pedal" | "keyboard" | null;
  ready: boolean;
  assignments: Partial<Record<DeviceName, string>>;
  pedal: ControllerState["pedal"];
  scanner: ControllerState["scanner"];
}
export interface JoinState {
  expectedPedalId?: string | null;
  slotId: string;
  phase:
    | "scan"
    | "pedal-press"
    | "pedal-release"
    | "verify-scan"
    | "verify-pedal-press"
    | "verify-pedal-release"
    | "complete"
    | "cancelled";
  token: string;
  scannerId: string | null;
  pedalId: string | null;
  reason?: string;
}
export interface SessionState {
  paused: boolean;
  destroyed: boolean;
  slots: Record<string, ControllerSlotState>;
  sources: Record<string, ControllerState>;
  queuedScans: number;
  droppedScans: number;
  joining: JoinState | null;
}
export interface SessionScan extends Scan {
  readonly slotId: string;
  readonly sourceId: string;
  readonly sourceEventId: number;
}
export interface SessionPedalChange extends PedalChange {
  readonly slotId: string;
  readonly sourceId: string;
}
export interface SessionEvents {
  sourcescaninput: {
    sourceId: string;
    value: string;
    time: number;
    simulated: boolean;
  };
  scanstart: SessionScanStart;
  sourcescanstart: ScanStart & { sourceId: string };
  battery: BatteryUpdate & { sourceId: string; slotId: string | null };
  firmware: FirmwareUpdate & { sourceId: string; slotId: string | null };
  command: KitEvents["command"] & { sourceId: string; slotId: string | null };
  commandresponse: DeviceResponse & { sourceId: string; slotId: string | null };
  sourceinput: {
    sourceId: string;
    kind: "pedal-key";
    code: string;
    edge: "down" | "up";
    repeat: boolean;
    time: number;
  };
  scan: SessionScan;
  pedalchange: SessionPedalChange;
  status: SessionState;
  join: JoinState;
  assignment: {
    slotId: string;
    assignments: Partial<Record<DeviceName, string>>;
  };
  joinerror: { reason: string; sourceId: string };
  rawdata: ScannerPacket & { sourceId: string };
  error: { code: string; message: string; sourceId: string };
  feedback: FeedbackResult & { sourceId: string; slotId: string | null };
  overflow: { policy: "drop-oldest"; droppedScans: number };
}
export interface ControllerSession {
  readonly commands: SessionCommands;
  startTelemetry(sourceId: string): void;
  stopTelemetry(sourceId: string): void;
  on<K extends keyof SessionEvents>(
    type: K,
    handler: (event: SessionEvents[K]) => void,
  ): () => void;
  getConfiguration(): SessionConfiguration;
  getState(): SessionState;
  readFrame(): SessionState & { scans: SessionScan[] };
  getCapabilities(sourceId: string): Capabilities;
  getScannerIdentity(sourceId: string): ScannerIdentity | null;
  readScannerFirmware(sourceId: string): Promise<string>;
  getSourceAdapter(
    sourceId: string,
  ): PedalAdapter | NetumBleAdapter | NetumSerialAdapter;
  listPermittedScanners(
    sourceId: string,
  ): Promise<{ id: string; name: string }[]>;
  connectScanner(
    sourceId: string,
    options?: ScannerConnectOptions,
  ): Promise<void>;
  disconnectScanner(sourceId: string): void | Promise<void>;
  resume(): void;
  pause(reason?: string): void;
  destroy(): void | Promise<PromiseSettledResult<void>[]>;
  assign(
    slotId: string,
    assignments: Partial<Record<DeviceName, string>>,
  ): void;
  configurePedalSource(
    sourceId: string,
    options: {
      inputKind?: "pedal" | "keyboard";
      mode: "held-key" | "double-trigger";
      pressCode: string;
      releaseCode: string;
    },
  ): void;
  unassign(slotId: string): void;
  simulateScanStart(sourceId: string): void;
  setScannerScanMode(
    sourceId: string,
    mode: "held" | "continuous" | "pulse" | "host",
  ): Promise<CommandResult>;
  simulateScan(sourceId: string, value: string): void;
  simulatePedal(sourceId: string, pressed: boolean): void;
  readonly join: {
    start(
      slotId: string,
      options?: { timeoutMs?: number; token?: string; pedalSourceId?: string },
    ): JoinState;
    cancel(): void;
    getState(): JoinState | null;
  };
  readonly feedback: {
    beep(options: {
      slotId: string;
      pattern?: "identify";
    }): Promise<FeedbackResult>;
    powerOff(options: { slotId: string }): Promise<FeedbackResult>;
  };
  shutdown(options?: {
    powerOffScanners?: boolean;
  }): Promise<(ShutdownResult & { sourceId: string })[]>;
}
export function createControllerSession(options: {
  configuration: SessionConfiguration;
  simulation?: boolean;
  telemetry?: Record<string, TelemetryOptions>;
  commandTimeoutMs?: number;
  decoderFactories?: Record<string, () => ScannerDecoder>;
  filtering?: Record<string, KitOptions["filtering"]>;
  delivery?: "frames" | "events";
  maxQueuedScans?: number;
  environment?: KitOptions["environment"];
  now?: () => number;
}): ControllerSession;
export function validateSessionConfiguration(
  input: unknown,
): SessionConfiguration;
export function saveSessionConfiguration(
  configuration: SessionConfiguration,
  storage?: Pick<Storage, "setItem">,
): SessionConfiguration;
export function loadSessionConfiguration(
  storage?: Pick<Storage, "getItem">,
): SessionConfiguration | null;
export interface CoverInput<S, E> {
  on(type: "target", handler: (event: E) => void): () => void;
  on(
    type: "overflow",
    handler: (event: { droppedTargets: number }) => void,
  ): () => void;
  readFrame(): S & { targets: E[] };
  isExposed(slotId?: string): boolean;
  destroy(): void;
}
export function createCoverShooterInput(
  controls: ControllerKit,
  options?: { delivery?: "frames" | "events"; maxQueuedTargets?: number },
): CoverInput<ControllerState, Scan>;
export function createCoverShooterInput(
  controls: ControllerSession,
  options?: { delivery?: "frames" | "events"; maxQueuedTargets?: number },
): CoverInput<SessionState, SessionScan>;
export class UnsupportedCommandError extends Error {
  constructor(command: string);
  code: "unsupported-command";
}
export const NETUM_COMMAND_EVIDENCE: Readonly<
  Record<
    string,
    Readonly<{
      text: string;
      source: string;
      meaning: string;
      hardwareVerified: false;
    }>
  >
>;
export function frameNetumAscii(command: string): Uint8Array;

export class NetumSerialAdapter {
  readonly transport: "serial";
  constructor(
    config: ControllerProfile["scanner"],
    environment?: { serial?: unknown },
  );
  readonly deviceInfo: {
    connected: boolean;
    transport: "serial";
    usbVendorId?: number;
    usbProductId?: number;
  } | null;
  on(type: string, handler: (event: any) => void): () => void;
  listPermittedDevices(): Promise<{ id: string; name: string }[]>;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  destroy(): Promise<void>;
  testCommand(
    options: ResearchCommandOptions,
  ): Promise<{ status: "transport-written"; effectConfirmed: false }>;
  testBeep(options?: {
    level?: number;
    allowUnverified?: boolean;
  }): Promise<{ status: "transport-written"; effectConfirmed: false }>;
}

export function createNetumStreamRouter(options: {
  onData: (packet: ScannerPacket) => void;
  onFrame: (packet: ScannerPacket & { payload: Uint8Array }) => void;
  onScanStart?: (packet: ScannerPacket) => void;
  onError?: (error: { code: string; message: string }) => void;
}): { push(packet: ScannerPacket): void; reset(): void };

/** Browser permission identity, not a Bluetooth MAC or portable hardware serial number. */
export interface ScannerIdentity {
  transport: "ble";
  scope: "browser-origin";
  id: string;
  name: string;
}
export interface RememberedPedal {
  sourceId: string;
  inputKind: "pedal" | "keyboard";
  enabled?: boolean;
  mode: "double-trigger" | "held-key";
  pressCode: string;
  releaseCode: string;
}
export interface RememberedController {
  version: 1;
  id: string;
  name: string;
  slotId: string;
  inputMode: "decoded-only" | "manual-attempts";
  method: "tutorial" | "quick" | "diagnostic" | "pairing";
  firmware: string | null;
  verifiedAt: number;
  simulated: false;
  pedal?: RememberedPedal;
}
export interface ControllerMemory {
  list(): RememberedController[];
  get(id: string): RememberedController | null;
  match(
    identity: ScannerIdentity | null,
    options?: {
      firmware?: string;
      inputMode?: "decoded-only" | "manual-attempts";
    },
  ): RememberedController | null;
  remember(record: RememberedController): "saved" | "unavailable";
  forget(id: string): "saved" | "unavailable";
  clear(): "saved" | "unavailable";
  getState(): { persistent: boolean; count: number; maxAgeMs: number };
}
export function createControllerMemory(options?: {
  storage?: Pick<Storage, "getItem" | "setItem">;
  key?: string;
  now?: () => number;
  maxAgeMs?: number;
  maxEntries?: number;
}): ControllerMemory;
export interface ScannerVerificationState {
  sourceId: string;
  phase:
    "idle" | "quiet" | "target" | "clear" | "complete" | "failed" | "destroyed";
  reason: string | null;
  token: string;
  quick: boolean;
  requireScanStart: boolean;
  quietEvents: number;
  targetStarts: number;
  emptyStarts: number;
  simulated: boolean;
}
export interface ScannerVerificationEvidence {
  scanModeRequested: "held" | null;
  method?: "tutorial" | "quick" | "diagnostic";
  quietEvents: number;
  attemptEvents: number;
  targetScans?: number;
  emptyEvents?: number;
  verifiedAt: number;
  simulated: boolean;
}
export interface ScannerVerification {
  on(
    type: "status",
    handler: (event: ScannerVerificationState) => void,
  ): () => void;
  on(
    type: "complete",
    handler: (event: ScannerVerificationEvidence) => void,
  ): () => void;
  getState(): ScannerVerificationState;
  start(): void;
  interrupt(): void;
  destroy(): void;
}
export function createScannerVerification(
  session: ControllerSession,
  options: {
    sourceId: string;
    token: string;
    quick?: boolean;
    requireScanStart?: boolean;
    quietMs?: number;
    emptySettleMs?: number;
    timeoutMs?: number;
    now?: () => number;
  },
): ScannerVerification;
