import { CircuitDocument } from '@/core/types';
import { SimEngine, SimFrameSnapshot } from './SimEngine';

export type WorkerInMessage =
  | { type: 'SET_DOC'; doc: CircuitDocument }
  | { type: 'SET_RUNNING'; running: boolean }
  | { type: 'SET_SPEED'; speed: number }
  | { type: 'SET_SCOPE_WINDOW'; windowSec: number }
  | { type: 'REWIND' }
  | { type: 'STEP'; dt?: number }
  | { type: 'STEP_CLOCK' };

export type WorkerOutMessage = {
  type: 'FRAME';
  frame: SimFrameSnapshot;
};

const engine = new SimEngine();
let running = true;
let simSpeed = 0.005; // 5 ms/s default (matches EveryCircuit smooth visual pace)
let timer: ReturnType<typeof setInterval> | null = null;

function postFrame(frame: SimFrameSnapshot) {
  self.postMessage({ type: 'FRAME', frame } satisfies WorkerOutMessage);
}

function ensureTimer() {
  if (running && timer === null) {
    let lastTickMs = performance.now();
    timer = setInterval(() => {
      const now = performance.now();
      const realDt = Math.min(0.05, Math.max(0.004, (now - lastTickMs) / 1000));
      lastTickMs = now;
      const clockScale = Math.max(0.05, Math.min(20, simSpeed / 0.005));
      const frame = engine.advance(realDt * simSpeed, 8, realDt * clockScale);
      postFrame(frame);
    }, 16);
  } else if (!running && timer !== null) {
    clearInterval(timer);
    timer = null;
  }
}

self.onmessage = (ev: MessageEvent<WorkerInMessage>) => {
  const msg = ev.data;
  switch (msg.type) {
    case 'SET_DOC': {
      const frame = engine.setDocument(msg.doc);
      postFrame(frame);
      break;
    }
    case 'SET_RUNNING': {
      running = msg.running;
      ensureTimer();
      break;
    }
    case 'SET_SPEED': {
      simSpeed = Math.max(1e-6, msg.speed);
      break;
    }
    case 'SET_SCOPE_WINDOW': {
      engine.setScopeWindow(msg.windowSec);
      break;
    }
    case 'REWIND': {
      running = false;
      ensureTimer();
      postFrame(engine.rewind());
      break;
    }
    case 'STEP': {
      postFrame(engine.advance(msg.dt ?? 0.0005, 4));
      break;
    }
    case 'STEP_CLOCK': {
      postFrame(engine.stepClock());
      break;
    }
  }
};
