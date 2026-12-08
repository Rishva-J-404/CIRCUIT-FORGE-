import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '@/App';
import { useCircuitStore } from '@/store/circuitStore';

describe('M1 CircuitForge UI shell', () => {
  beforeEach(() => {
    act(() => {
      useCircuitStore.getState().loadStarterCircuit();
      useCircuitStore.getState().setPaletteOpen(true);
      useCircuitStore.getState().setPaletteSearch('');
    });
  });

  it('renders clean shell without community/AI clutter and filters palette by search', () => {
    render(<App />);
    expect(screen.getByText('CircuitForge')).toBeInTheDocument();
    expect(screen.queryByText(/Muse AI/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Community/i)).not.toBeInTheDocument();

    const search = screen.getByLabelText('Search components');
    fireEvent.change(search, { target: { value: '7400' } });
    expect(screen.getByTitle('7400 Quad NAND')).toBeInTheDocument();
    expect(screen.queryByTitle('Resistor')).not.toBeInTheDocument();
  });

  it('shows EveryCircuit parameter card and Analog Rotary Dial when selecting a component', () => {
    render(<App />);
    const res = useCircuitStore.getState().doc.components.find((c) => c.defId === 'resistor')!;
    act(() => {
      useCircuitStore.getState().selectOnlyComponent(res.id);
    });

    expect(screen.getByRole('region', { name: 'Component properties' })).toBeInTheDocument();
    const resistanceInput = screen.getByLabelText('Resistance') as HTMLInputElement;
    expect(resistanceInput.value).toBe('220 Ω');

    const incBtn = screen.getByLabelText('Increase Resistance');
    fireEvent.click(incBtn);
    expect(useCircuitStore.getState().doc.components.find((c) => c.id === res.id)?.params.resistance).toBe(230);
  });
});
