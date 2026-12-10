import { CircuitDocument } from '@/core/types';
import { SimEngine, SimFrameSnapshot } from './SimEngine';
import type { WorkerInMessage, WorkerOutMessage } from './simWorker';

export class SimClient {
  private worker: Worker | null = null;
  private fallbackEngine: SimEngine | null = null;
  private listeners = new Set<(frame: SimFrameSnapshot) => void>();
  private latestFrame: SimFrameSnapshot | null = null;

  constructor() {
    if (typeof Worker !== 'undefined') {
      try {
        this.worker = new Worker(new URL('./simWorker.ts', import.meta.url), { type: 'module' });
        this.worker.onmessage = (ev: MessageEvent<WorkerOutMessage>) => {
          if (ev.data.type === 'FRAME') {
            this.latestFrame = ev.data.frame;
            for (const fn of this.listeners) fn(ev.data.frame);
          }
        };
      } catch {
        this.worker = null;
        this.fallbackEngine = new SimEngine();
      }
    } else {
      this.fallbackEngine = new SimEngine();
    }
  }

  public getLatestFrame(): SimFrameSnapshot | null {
    return this.latestFrame;
  }

  public subscribe(listener: (frame: SimFrameSnapshot) => void): () => void {
    this.listeners.add(listener);
    if (this.latestFrame) listener(this.latestFrame);
    return () => this.listeners.delete(listener);
  }

  public setDocument(doc: CircuitDocument): void {
    if (this.worker) {
      this.post({ type: 'SET_DOC', doc });
    } else if (this.fallbackEngine) {
      const frame = this.fallbackEngine.setDocument(doc);
      this.emitFallback(frame);
    }
  }

  public setRunning(running: boolean): void {
    this.post({ type: 'SET_RUNNING', running });
  }

  public setSpeed(speed: number): void {
    this.post({ type: 'SET_SPEED', speed });
  }

  public setScopeWindow(windowSec: number): void {
    if (this.worker) {
      this.post({ type: 'SET_SCOPE_WINDOW', windowSec });
    } else {
      this.fallbackEngine?.setScopeWindow(windowSec);
    }
  }

  public rewind(): void {
    if (this.worker) {
      this.post({ type: 'REWIND' });
    } else if (this.fallbackEngine) {
      this.emitFallback(this.fallbackEngine.rewind());
    }
  }

  public step(dt?: number): void {
    if (this.worker) {
      this.post({ type: 'STEP', dt });
    } else if (this.fallbackEngine) {
      this.emitFallback(this.fallbackEngine.advance(dt ?? 0.0005, 4));
    }
  }

  public stepClock(): void {
    if (this.worker) {
      this.post({ type: 'STEP_CLOCK' });
    } else if (this.fallbackEngine) {
      this.emitFallback(this.fallbackEngine.stepClock());
    }
  }

  private post(msg: WorkerInMessage): void {
    this.worker?.postMessage(msg);
  }

  private emitFallback(frame: SimFrameSnapshot): void {
    this.latestFrame = frame;
    for (const fn of this.listeners) fn(frame);
  }

  public dispose(): void {
    this.worker?.terminate();
    this.worker = null;
  }
}

export const sharedSimClient = new SimClient();
