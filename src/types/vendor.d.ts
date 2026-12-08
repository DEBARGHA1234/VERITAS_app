declare module "picomatch" {
  const pm: {
    (glob: string | string[], opts?: { dot?: boolean }): (input: string) => boolean;
    isMatch(input: string, patterns: string | string[], opts?: { dot?: boolean }): boolean;
  };
  export default pm;
}

declare module "parse-diff" {
  export interface Change {
    type: "normal" | "add" | "del";
    add?: boolean;
    del?: boolean;
    normal?: boolean;
    ln?: number;
    ln1?: number;
    ln2?: number;
    content: string;
  }
  export interface Chunk {
    content: string;
    changes: Change[];
    oldStart: number;
    oldLines: number;
    newStart: number;
    newLines: number;
  }
  export interface File {
    chunks: Chunk[];
    deletions: number;
    additions: number;
    from?: string;
    to?: string;
    new?: boolean;
    deleted?: boolean;
  }
  export default function parseDiff(input: string): File[];
}
