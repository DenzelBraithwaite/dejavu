import { randomUUID } from 'node:crypto';
import { bosses, chapters } from './kaptainEncounters.js';
import { outcomes } from './kaptainOutcomes.js';

const fleet = [
  { name: 'Git Rebase', crew: 90, ability: 'Whenever only the captain remains, hire 10 sailors for free.' },
  { name: 'Auto Increment', crew: 100, ability: 'One sailor joins at the start of every encounter.' },
  { name: 'Stack Overflow', crew: 200, ability: 'A double complement of sailors. No special ability.' }
];
const seas = ['The Singing Shoals', 'The Crooked Strait', 'The Black Meridian'];
const recruits = 15;

// The field guide contains observations only, never the answer key.
const bestiary = [...chapters, bosses].map((group, index) => ({
  title: seas[index] ?? 'Final bosses',
  entries: group.map(({ name, sighting, fieldNotes }) => ({ name, sighting, fieldNotes }))
}));

function shuffle(items) {
  const copy = [...items];

  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));

    [copy[i], copy[j]] = [copy[j], copy[i]];
  }

  return copy;
}

function encounter(creature, chapter, boss = false) {
  const { scene, description, clue, costs, lethal } = shuffle(creature.situations)[0];

  return {
    name: creature.name,
    sighting: creature.sighting,
    scene,
    description,
    clue,
    options: shuffle(Object.keys(costs)),
    costs,
    chapter: chapter + 1,
    sea: seas[chapter],
    loss: Math.max(...Object.values(costs)),
    lethal,
    boss
  };
}

export function resetKaptain(state) {
  state.voyage = randomUUID();
  state.fleet = fleet;
  state.phase = 'ships';
  state.turn = 0;
  state.orders = {};
  state.ready = {};
  state.shore = {};
  state.report = null;
  state.encounter = null;
  state.deck = [];
  state.captains = {};

  for (const id of Object.keys(state.participants)) {
    if (state.participants[id]) {
      state.captains[id] = { ship: null, crew: 0 };
    }
  }
}

function sail(state) {
  state.phase = 'orders';
  state.turn += 1;
  state.encounter = state.deck.shift();
  state.report = null;
  state.orders = {};
  state.ready = {};
  state.shore = {};

  for (const captain of Object.values(state.captains)) {
    if (captain.ship === 1) {
      captain.crew += 1;
    }
  }
}

function resolveOrders(state) {
  const { scene, costs, lethal, boss } = state.encounter;
  const story = outcomes[scene];
  const results = {};
  const survivors = [];

  for (const [id, captain] of Object.entries(state.captains)) {
    const order = state.orders[id];
    const before = captain.crew;

    // A raid targets sailors. A shipwreck can take the captain as well.
    captain.crew = Math.max(lethal ? 0 : 1, before - costs[order]);

    // A lone captain may survive a dangerous order without losing anyone.
    const safe = costs[order] === 0;

    results[id] = {
      order,
      safe,
      lost: before - captain.crew,
      narrative: story.byOrder?.[order] ?? (safe ? story.safe : story.danger)
    };

    if (captain.crew > 0) {
      survivors.push(id);
    }
  }

  state.report = { results };
  state.phase = 'report';

  if (boss || survivors.length < Object.keys(state.captains).length) {
    state.status = 'finished';
    state.winner = survivors.length === 1 ? survivors[0] : 'tie';

    if (state.mode === 'solo' && !survivors.length) {
      state.winner = 'sea';
    }
  }
}

export function playKaptain(state, id, action) {
  const captain = state.captains[id];
  const ids = Object.keys(state.captains);
  const invalid = { ok: false, error: 'That order is no longer available.' };

  if (!captain || action?.voyage !== state.voyage || action.turn !== state.turn) {
    return invalid;
  }

  if (state.phase === 'ships' && action.type === 'ship') {
    if (captain.ship !== null || !Number.isInteger(action.ship) || !fleet[action.ship]) {
      return invalid;
    }

    captain.ship = action.ship;
    captain.crew = fleet[action.ship].crew;

    if (ids.every((key) => state.captains[key].ship !== null)) {
      state.deck = chapters.flatMap((group, chapter) => {
        return shuffle(group).map((enemy) => encounter(enemy, chapter));
      });

      state.deck.push(encounter(shuffle(bosses)[0], 2, true));
      sail(state);
    }
  } else if (state.phase === 'orders' && !state.orders[id]) {
    if (action.type === 'hire' && captain.ship === 0 && captain.crew === 1) {
      captain.crew += 10;
    } else if (action.type === 'order' && state.encounter.options.includes(action.order)) {
      state.orders[id] = action.order;

      if (ids.every((key) => state.orders[key])) {
        resolveOrders(state);
      }
    } else {
      return invalid;
    }
  } else if (state.phase === 'report' && action.type === 'next' && !state.ready[id]) {
    state.ready[id] = true;

    if (ids.every((key) => state.ready[key])) {
      if (state.turn % 5 === 0) {
        state.phase = 'shore';
        state.ready = {};
        state.report = null;
      } else {
        sail(state);
      }
    }

  // Studying spends the action immediately. The reader decides when to close the book.
  } else if (state.phase === 'shore' && !state.shore[id] && ['study', 'recruit'].includes(action.type)) {
    state.shore[id] = action.type;

    if (action.type === 'recruit') {
      captain.crew += recruits;
    }
  } else if (state.phase === 'shore' && state.shore[id] && !state.ready[id] && action.type === 'depart') {
    state.ready[id] = true;

    if (ids.every((key) => state.ready[key])) {
      sail(state);
    }
  } else {
    return invalid;
  }

  return { ok: true };
}

// Both captains get identical clues. Keep future encounters and orders private.
export function hideKaptainSecrets(snapshot, playerId) {
  delete snapshot.deck;

  if (snapshot.encounter) {
    delete snapshot.encounter.costs;
  }

  // Showing a rival’s successful order would give away the solution.
  for (const [id, result] of Object.entries(snapshot.report?.results ?? {})) {
    if (id !== playerId) {
      snapshot.report.results[id] = { lost: result.lost };
    }
  }

  if (snapshot.phase === 'shore') {
    snapshot.recruits = recruits;
    snapshot.visit = snapshot.shore[playerId];
  }

  delete snapshot.shore;

  if (snapshot.phase === 'ships' || (snapshot.visit === 'study' && !snapshot.ready[playerId])) {
    snapshot.bestiary = bestiary;
  }

  snapshot.submitted = Object.keys(snapshot.orders ?? {});
  delete snapshot.orders;
}
