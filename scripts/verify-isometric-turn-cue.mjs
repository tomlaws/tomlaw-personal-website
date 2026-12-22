import assert from 'node:assert/strict';
import { createTurnCue } from '../src/isometric/turn-cue.js';

const listeners = new Map();
const element = { hidden: true,
  addEventListener(name, callback) { listeners.set(name, callback); },
  removeEventListener(name, callback) { if (listeners.get(name) === callback) listeners.delete(name); },
};
const cue = createTurnCue(element);
cue.update('preparing', 'human');
assert.equal(element.hidden, true, 'Preparation does not show a turn cue');
cue.update('turn', 'computer');
assert.equal(element.hidden, true, 'Computer turns do not show the human cue');
cue.update('turn', 'human');
assert.equal(element.hidden, false, 'The cue appears when a human turn begins');
listeners.get('animationend')({ target: {} });
assert.equal(element.hidden, false, 'Child animations cannot dismiss the cue');
listeners.get('animationend')({ target: element });
assert.equal(element.hidden, true, 'The cue disappears after its animation');
cue.update('turn', 'human');
assert.equal(element.hidden, true, 'Timer and score updates do not replay the cue');
cue.update('settling', 'human');
cue.update('turn', 'human');
assert.equal(element.hidden, false, 'A later human turn shows the cue again');
cue.update('settling', 'human');
assert.equal(element.hidden, true, 'An early throw dismisses the cue');
cue.dispose();
assert.equal(listeners.size, 0, 'The animation listener is cleaned up');
console.log('Turn cue: human turn transitions, one play per turn, dismissal and cleanup passed.');
