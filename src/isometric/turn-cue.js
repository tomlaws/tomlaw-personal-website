// React to turn transitions, not the frequent timer and score updates.
export function createTurnCue(element) {
  let wasHumanTurn = false;
  function finish(event) {
    if (event.target === element) element.hidden = true;
  }
  element.addEventListener('animationend', finish);
  return {
    update(phase, player) {
      const humanTurn = phase === 'turn' && player === 'human';
      if (humanTurn && !wasHumanTurn) element.hidden = false;
      else if (!humanTurn) element.hidden = true;
      wasHumanTurn = humanTurn;
    },
    dispose() { element.removeEventListener('animationend', finish); },
  };
}
