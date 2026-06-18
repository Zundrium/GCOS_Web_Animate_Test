import { useEffect, useState } from 'react';
import { ConnectionStatus, Group, StatusBar, TabletFrame } from '@gcos/web-ui-react';
import { emit, on } from '@gcos/io';
import { connectGcos, type GcosConnectionState } from '../../shared/src/gcos-client';
import './OperatorPage.scss';

type AnimationState = 'empty' | 'intro' | 'play';

const STATE_OPTIONS: Array<{ value: AnimationState; label: string }> = [
  { value: 'empty', label: 'Empty' },
  { value: 'intro', label: 'Intro' },
  { value: 'play', label: 'Play' },
];

function isAnimationState(value: unknown): value is AnimationState {
  return value === 'empty' || value === 'intro' || value === 'play';
}

export function OperatorPage() {
  const [connectionState, setConnectionState] = useState<GcosConnectionState>('connecting');
  const [animationState, setAnimationState] = useState<AnimationState>('empty');

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    const connection = connectGcos({
      source: 'animate-test-operator',
      onStateChange: (state) => {
        setConnectionState(state);
        if (state === 'connected' && !unsubscribe) {
          unsubscribe = on('/AnimationState', (payload) => {
            if (isAnimationState(payload.state)) setAnimationState(payload.state);
          });
        }
      },
    });

    return () => {
      unsubscribe?.();
      connection.stop();
    };
  }, []);

  const connected = connectionState === 'connected';

  const changeState = (nextState: AnimationState) => {
    setAnimationState(nextState);
    void emit('/AnimationState', { state: nextState });
  };

  const triggerScore = () => {
    void emit('/Score', { id: Date.now() + Math.random() });
  };

  return (
    <TabletFrame
      subtitle="Animate Test"
      maxSize
      statusBar={
        <StatusBar className="operator__statusbar">
          <ConnectionStatus status={connectionState} fixed={false} />
        </StatusBar>
      }
    >
      <div className="operator">
        <Group title="Floor State">
          <label className="operator__field">
            <span className="operator__label">Projection mode</span>
            <select
              className="operator__select"
              value={animationState}
              onChange={(event) => changeState(event.target.value as AnimationState)}
              disabled={!connected}
            >
              {STATE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </Group>

        <Group title="Trigger">
          <button className="operator__score" type="button" onClick={triggerScore} disabled={!connected}>
            Score burst
          </button>
          <p className="operator__hint">Spam this button to stack white floor-particle explosions.</p>
        </Group>
      </div>
    </TabletFrame>
  );
}
