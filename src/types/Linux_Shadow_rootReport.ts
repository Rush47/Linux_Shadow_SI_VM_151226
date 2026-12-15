export const ROOT_TARGET = 'Mitek_1/Linux_Shadow_SI_VM';
export type RootReport = {
  id: string;
  target: string;
  status: 'executed' | 'failed' | 'rejected' | 'unknown';
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  exitCode: number | null;
  effectiveUid: number | null;
  stdout: string;
  stderr: string;
  steps: string[];
  observations: string[];
  message: string;
};
