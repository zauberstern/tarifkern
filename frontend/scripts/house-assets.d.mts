export declare const SCALE: number;
export declare const MODELS: readonly string[];
export declare const PALETTE: Readonly<
  Record<string, { color: string; roughness: number; metalness: number; opacity?: number; emissive?: string }>
>;
export declare function pack(sourceDir: string, target: string): Promise<void>;
