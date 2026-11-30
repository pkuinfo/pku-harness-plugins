import type { PhoneElement, PhoneResult, PhoneService, PhoneSnapshot } from '@pku-harness/sdk';

import type { Playbook, PlaybookStep } from './playbooks';
import { findLabel } from './restore';

/**
 * Runs a playbook without the model (docs/SELF-EVOLVING.md §4.1.4): each step is found on the live
 * screen by its label (or view id), checked by the same action policy as the model's taps, and
 * tapped; each action returns the next screen, so nothing is observed twice. It stops, with the
 * live screen, at the first step it can't do safely: the handoff step (paying is the user's),
 * any tap the policy doesn't judge an ordinary write, a choice that isn't on the screen, or a
 * screen that changed since last time. The model carries on from there.
 */

const STEP_WAIT_MS = 8000;
const SCROLLS = 6;
const SPLASH_WAITS = 3;

export type ReplayStop = 'done' | 'handoff' | 'choice' | 'uiChanged' | 'needsModel' | 'error';
export type ReplayResult = { reached: number; of: number; stopped: ReplayStop; screen: PhoneSnapshot; note: string };
/** Called after every action the replay took: the run's trace records it. */
export type ReplayStepHook = (op: 'launch' | 'tap' | 'type' | 'submit' | 'scroll' | 'back' | 'setProgress', args: Record<string, unknown>, result: PhoneResult) => Promise<void>;

const snapshotOf = (result: PhoneResult): PhoneSnapshot => ('screen' in result ? result.screen : result);
const failed = (result: PhoneResult) => 'ok' in result && !result.ok;
const squash = (s: string) => s.replace(/\s+/g, '').toLowerCase();

/** The element of a step: its label (exact, then prefix), else its view id. */
function find(screen: PhoneSnapshot, label: string | null, resourceId: string | null): PhoneElement | undefined {
  if (label) {
    const hit = findLabel(screen, label);
    if (hit) return hit;
  }
  if (resourceId) return screen.elements.find((e) => e.resourceId === resourceId && e.clickable) ?? screen.elements.find((e) => e.resourceId === resourceId);
  return undefined;
}

/** What to pick this time for a choice step: the swap the model asked for (by last pick or by group), else last time's. */
export function pickFor(step: Extract<PlaybookStep, { op: 'tap' }>, choices: Record<string, string>): string {
  if (!step.choice) return step.label;
  const direct = choices[step.choice.picked];
  if (direct) return direct;
  const group = step.choice.group.map(squash);
  // A swap named by any option of the same group ({ "中杯": "大杯" } when last time was 小杯), or a new pick of the group ({ "杯型": "中杯" }).
  for (const [from, to] of Object.entries(choices)) if (group.includes(squash(from)) || group.includes(squash(to))) return to;
  return step.choice.picked;
}

export async function replayPlaybook(phone: PhoneService, sessionId: string, playbook: Playbook, choices: Record<string, string>, hook: ReplayStepHook, signal?: AbortSignal, stepWaitMs = STEP_WAIT_MS): Promise<ReplayResult> {
  const steps = playbook.steps;
  const of = steps.filter((s) => s.op !== 'handoff').length;
  let reached = 0;
  let screen = snapshotOf(await phone.execute(sessionId, 'observe', {}, signal));
  const stop = (stopped: ReplayStop, note: string): ReplayResult => ({ reached, of, stopped, screen, note });
  const act = async (op: Parameters<ReplayStepHook>[0], args: Record<string, unknown>) => {
    const result = await phone.execute(sessionId, op, args, signal);
    await hook(op, args, result);
    screen = snapshotOf(result);
    return result;
  };
  /** Wait for [label] to show up (a page loading), reading afresh: a tap's screen can predate the page. */
  const await_ = async (label: string | null, resourceId: string | null) => {
    const deadline = Date.now() + stepWaitMs;
    let hit = find(screen, label, resourceId);
    while (!hit && Date.now() < deadline) {
      await phone.execute(sessionId, 'wait', { timeoutMs: 700 }, signal);
      screen = snapshotOf(await phone.execute(sessionId, 'observe', {}, signal));
      hit = find(screen, label, resourceId);
    }
    return hit;
  };

  for (const [index, step] of steps.entries()) {
    const n = index + 1;
    switch (step.op) {
      case 'handoff':
        return stop('handoff', `Replayed all ${of} steps to the page the user acts on last time (pay, log in, confirm). Check it shows what the user wants this time, then hand over as usual.`);
      case 'launch': {
        const result = await act('launch', { packageName: step.app });
        if (failed(result)) return stop('error', `Could not open ${step.app}. Carry on yourself.`);
        // An app still on its splash screen shows next to nothing.
        for (let i = 0; i < SPLASH_WAITS && screen.elements.filter((e) => e.text.trim()).length < 3; i++) {
          screen = snapshotOf(await phone.execute(sessionId, 'wait', { timeoutMs: 5000 }, signal));
        }
        break;
      }
      case 'back':
        if (failed(await act('back', { snapshotId: screen.snapshotId }))) return stop('error', `Step ${n} (back) failed. Carry on from this screen.`);
        break;
      case 'scroll': {
        let tries = 0;
        while (!findLabel(screen, step.until) && tries++ < SCROLLS) {
          const result = await act('scroll', { snapshotId: screen.snapshotId, direction: step.direction });
          if (failed(result) || ('changed' in result && result.changed === false)) break;
        }
        if (!findLabel(screen, step.until)) return stop('uiChanged', `Stopped before step ${n}: scrolled but 「${step.until}」 is not on this screen any more. Find your way from here; this run will be saved as the new way.`);
        break;
      }
      case 'tap': {
        const label = pickFor(step, choices);
        const swapped = label !== step.label;
        const element = await await_(label, swapped ? null : step.resourceId);
        if (!element) {
          return step.choice
            ? stop('choice', `Stopped before step ${n}: the option 「${label}」 is not on this screen. Pick what the user wants here yourself, then carry on.`)
            : stop('uiChanged', `Stopped before step ${n} (tap 「${label}」): not on this screen. Find your way from here; this run will be saved as the new way.`);
        }
        const assessment = await phone.assessTap(sessionId, screen.snapshotId, element.ref);
        if (assessment.effect !== 'write' || assessment.payment) return stop('needsModel', `Stopped before step ${n} (tap 「${label}」): it is not an ordinary tap (${assessment.payment ? 'it may pay' : assessment.effect}). Decide yourself; payment stays the user's.`);
        const result = await act('tap', { snapshotId: screen.snapshotId, ref: element.ref, authorizedEffect: 'write' });
        if (failed(result)) return stop('error', `Step ${n} (tap 「${label}」) failed. Carry on from this screen.`);
        // Tapping text that only looks like the step (an order summary) changes nothing: the page is not the one from last time.
        if (!step.choice && 'changed' in result && result.changed === false) return stop('uiChanged', `Stopped at step ${n}: tapping 「${label}」 changed nothing, so this is not the page from last time. Find your way from here; this run will be saved as the new way.`);
        break;
      }
      case 'type': {
        const field = (step.resourceId && screen.elements.find((e) => e.editable && e.resourceId === step.resourceId))
          || (step.label && screen.elements.find((e) => e.editable && squash(e.text) === squash(step.label!)))
          || screen.elements.find((e) => e.editable);
        if (!field || field.secret) return stop('uiChanged', `Stopped before step ${n}: no field to type 「${step.value}」 into. Carry on yourself.`);
        if (failed(await act('type', { snapshotId: screen.snapshotId, ref: field.ref, text: step.value }))) return stop('error', `Step ${n} (typing) failed. Carry on from this screen.`);
        if (step.submit) {
          const focused = screen.elements.find((e) => e.editable && e.ref === field.ref) ?? screen.elements.find((e) => e.editable);
          if (!focused) return stop('uiChanged', `Stopped after typing at step ${n}: the field is gone. Carry on yourself.`);
          const assessment = await phone.assessSubmit(sessionId, screen.snapshotId, focused.ref);
          if (assessment.effect !== 'write') return stop('needsModel', `Stopped at step ${n}: submitting this field is not an ordinary action (${assessment.effect}). Decide yourself.`);
          if (failed(await act('submit', { snapshotId: screen.snapshotId, ref: focused.ref, authorizedEffect: 'write' }))) return stop('error', `Step ${n} (submit) failed. Carry on from this screen.`);
        }
        break;
      }
      case 'setProgress': {
        const slider = screen.elements.find((e) => e.range && (squash(e.text) === squash(step.label) || !e.text.trim()));
        if (!slider) return stop('uiChanged', `Stopped before step ${n}: the slider 「${step.label}」 is not on this screen. Carry on yourself.`);
        if (failed(await act('setProgress', { snapshotId: screen.snapshotId, ref: slider.ref, value: step.value }))) return stop('error', `Step ${n} (slider) failed. Carry on from this screen.`);
        break;
      }
    }
    reached++;
  }
  return stop('done', `Replayed all ${of} steps. Check the screen and finish the task.`);
}
