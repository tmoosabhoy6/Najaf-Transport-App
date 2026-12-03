import { createContext, useContext } from 'react';
import type { BoardState } from '../shared/types.ts';

/** Run a change against the server: the new board replaces the old one, and a toast says how it went. */
export type Run = (p: Promise<BoardState>, ok?: string) => Promise<boolean>;
export const RunCtx = createContext<Run>(async () => false);
export const useRun = () => useContext(RunCtx);
