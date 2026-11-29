import type { PluginScreenProps } from '@pku-harness/sdk';
import { useCallback, useEffect, useState } from 'react';
import { Alert } from 'react-native';

import { fill, strings } from './strings';

type Learned = { id: string; task: string; path: string[]; choices: string[]; stats: { runs: number; first: { calls: number }; last: { calls: number } } };

/**
 * What Copilot learned (playbooks.ts): the switch, and every route with its choices and how much
 * faster it got. Delete one by tapping it.
 */
export function LearnedSection({ host, invoke, focused = true }: Pick<PluginScreenProps, 'host' | 'invoke' | 'focused'>) {
  const { ListGroup, ListRow, Switch } = host.components;
  const s = strings[host.useLocale()];
  const [learning, setLearning] = useState(true);
  const [items, setItems] = useState<Learned[] | null>(null);

  const load = useCallback(async () => {
    const r = await invoke('copilot.playbooks') as { learning: boolean; playbooks: Learned[] };
    setLearning(r.learning);
    setItems(r.playbooks);
  }, [invoke]);
  useEffect(() => { if (focused) void load().catch(() => {}); }, [focused, load]);

  const toggle = (on: boolean) => {
    setLearning(on);
    void invoke('copilot.setLearning', { learning: on }).catch(() => setLearning(!on));
  };
  const forget = (p: Learned) =>
    Alert.alert(s.forgetTitle, fill(s.forgetBody, { task: p.task }), [
      { text: s.cancel, style: 'cancel' },
      { text: s.forget, style: 'destructive', onPress: () => {
        setItems((cur) => cur?.filter((x) => x.id !== p.id) ?? null);
        void invoke('copilot.forgetPlaybook', { id: p.id }).catch(() => load());
      } },
    ]);

  return (
    <ListGroup variant="plain" title={s.learnedTitle} footer={s.learningWhy}>
      <ListRow compact title={s.learning} accessory={<Switch label={s.learning} value={learning} onValueChange={toggle} />} />
      {items && !items.length ? <ListRow compact title={s.learnedEmpty} titleLines={3} chevron={false} /> : null}
      {(items ?? []).map((p) => (
        <ListRow key={p.id} compact icon="repeat" title={p.task} titleLines={1} chevron={false}
          subtitle={[[...p.path, ...p.choices].join(' · '), fill(s.learnedRuns, { runs: p.stats.runs }), p.stats.runs > 1 ? fill(s.learnedFaster, { first: p.stats.first.calls, last: p.stats.last.calls }) : ''].filter(Boolean).join('  ')}
          onPress={() => forget(p)} />
      ))}
    </ListGroup>
  );
}
