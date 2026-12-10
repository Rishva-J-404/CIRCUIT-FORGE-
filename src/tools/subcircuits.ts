import {
  AppearanceShape,
  CircuitDocument,
  ComponentInstance,
  LOGIC_FAMILY_PRESETS,
  PinSpec,
  SubcircuitDef
} from '@/core/types';
import { DigitalSolver, DigitalPinResolver } from '@/engine/digital/DigitalSolver';
import { EvalContext } from '@/engine/digital/evaluators/coreLogic';

/** Compute West input & East output pins directly from the subcircuit's Pin components. */
export function getSubcircuitPins(sub: SubcircuitDef | undefined): PinSpec[] {
  if (!sub) {
    return [
      { id: 'in0', name: 'IN', x: -40, y: 0, role: 'input', bitWidth: 1 },
      { id: 'out0', name: 'OUT', x: 40, y: 0, role: 'output', bitWidth: 1 }
    ];
  }

  const ins = sub.components
    .filter((c) => c.defId === 'pin_in')
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const outs = sub.components
    .filter((c) => c.defId === 'pin_out')
    .sort((a, b) => a.y - b.y || a.x - b.x);

  const halfW = Math.round(sub.width / 2 / 10) * 10 || 40;
  const pins: PinSpec[] = [];

  const inY0 = -Math.floor((Math.max(1, ins.length) - 1) * 10);
  ins.forEach((p, idx) => {
    pins.push({
      id: `subin_${p.id}`,
      name: p.label.trim() || `I${idx}`,
      x: -halfW,
      y: inY0 + idx * 20,
      role: 'input',
      bitWidth: Number(p.params.width ?? 1) || 1
    });
  });

  const outY0 = -Math.floor((Math.max(1, outs.length) - 1) * 10);
  outs.forEach((p, idx) => {
    pins.push({
      id: `subout_${p.id}`,
      name: p.label.trim() || `Q${idx}`,
      x: halfW,
      y: outY0 + idx * 20,
      role: 'output',
      bitWidth: Number(p.params.width ?? 1) || 1
    });
  });

  return pins;
}

export function packageComponentsAsSubcircuit(
  name: string,
  components: ComponentInstance[],
  wires: CircuitDocument['wires']
): SubcircuitDef {
  const ins = components.filter((c) => c.defId === 'pin_in').length;
  const outs = components.filter((c) => c.defId === 'pin_out').length;
  const rows = Math.max(2, ins, outs);
  const height = Math.max(60, rows * 20 + 20);
  const width = 80;
  const defaultAppearance: AppearanceShape[] = [
    { kind: 'rect', x: -width / 2 + 4, y: -height / 2 + 4, w: width - 8, h: height - 8 },
    { kind: 'text', x: 0, y: 0, text: name.slice(0, 8), size: 11 }
  ];

  return {
    id: `sub_${Date.now()}`,
    name,
    width,
    height,
    components: structuredClone(components),
    wires: structuredClone(wires),
    appearance: defaultAppearance
  };
}

/**
 * Create a hierarchical evaluator callback for DigitalSolver so nested `subcircuit`
 * blocks run isolated child DigitalSolver instances preserving internal flip-flops/counters.
 */
export function createSubcircuitEvaluator(
  subcircuits: SubcircuitDef[] | undefined,
  baseResolver: DigitalPinResolver
): (inst: ComponentInstance, ctx: EvalContext) => boolean {
  const byId = new Map((subcircuits ?? []).map((s) => [s.id, s]));

  return (inst, ctx) => {
    const subId = String(inst.params.subcircuitId ?? '');
    const subDef = byId.get(subId);
    if (!subDef) return false;

    const childSolver = ctx.getState<DigitalSolver>(`sub_${subId}`, () => {
      const childResolver: DigitalPinResolver = (childInst) => {
        if (childInst.defId === 'subcircuit') {
          return getSubcircuitPins(byId.get(String(childInst.params.subcircuitId ?? '')));
        }
        return baseResolver(childInst);
      };
      const subDoc: CircuitDocument = {
        id: subDef.id,
        name: subDef.name,
        version: 1,
        updatedAt: 0,
        thresholds: { family: '5V_CMOS', ...LOGIC_FAMILY_PRESETS['5V_CMOS'] },
        components: structuredClone(subDef.components),
        wires: structuredClone(subDef.wires),
        probes: [],
        subcircuits
      };
      const solver = new DigitalSolver({
        resolvePins: childResolver,
        evaluateSubcircuit: createSubcircuitEvaluator(subcircuits, baseResolver)
      });
      solver.setDocument(subDoc);
      solver.propagate();
      return solver;
    });

    // Inject parent input pin values into nested subcircuit pin_in components
    for (const c of subDef.components) {
      if (c.defId === 'pin_in') {
        const val = ctx.getPort(`subin_${c.id}`);
        childSolver.setExternalInput(c.id, 'out', val);
      }
    }
    childSolver.propagate();

    // Forward nested subcircuit pin_out values back out to parent block pins
    for (const c of subDef.components) {
      if (c.defId === 'pin_out') {
        const outVal = childSolver.getPortValue(c.id, 'in');
        ctx.setPort(`subout_${c.id}`, outVal, 1);
      }
    }
    return true;
  };
}
