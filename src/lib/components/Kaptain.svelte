<script lang="ts">
  import { Anchor, Ship, Users } from 'lucide-svelte';
  import KaptainBestiary from './KaptainBestiary.svelte';
  import { socket } from '../socket';
  import { arcadeStates, storyArcadeStates } from '../stores/arcade';
  import { campaignState } from '../stores/campaign';
  import { libraryState } from '../stores/library';
  import location from '../stores/location';
  import { setMinigameSessionActive, storyMinigameView } from '../stores/minigameSessions';
  import { sessionState, type PlayerId } from '../stores/session';

  type Response = { ok: boolean; error?: string; waitingForPartner?: boolean };

  let error = '';
  let waitingForPartner = false;

  $: story = $storyMinigameView && $campaignState?.activeMinigame?.id === 'kaptain';
  $: scope = story ? 'story' : 'main';
  $: game = (story ? $storyArcadeStates : $arcadeStates).kaptain;
  $: connection = $sessionState.playerId ?? 'p1';
  $: player = story && $campaignState?.sessionMode === 'multiplayer'
    ? (Object.entries($libraryState.seatClaims).find(([, owner]) => owner === connection)?.[0] as PlayerId) ?? connection
    : connection;
  $: rival = player === 'p1' ? 'p2' : 'p1';
  $: joined = game?.participants[player];
  $: captain = game?.captains?.[player];
  $: enemy = game?.encounter;
  $: finished = game?.status === 'finished';
  $: versus = game?.mode === 'versus';
  $: setMinigameSessionActive('kaptain', Boolean($arcadeStates.kaptain?.participants[connection]));

  $: if (!finished || !story) {
    waitingForPartner = false;
  }

  function acknowledge(result: Response): void {
    error = result.ok ? '' : result.error ?? 'Order refused.';
    waitingForPartner = Boolean(result.waitingForPartner);
  }

  function begin(mode: 'solo' | 'versus'): void {
    socket.emit('arcade:join', 'kaptain', mode, scope, acknowledge);
  }

  function command(type: string, details = {}): void {
    socket.emit('arcade:action', {
      game: 'kaptain',
      scope,
      action: { type, voyage: game?.voyage, turn: game?.turn, ...details }
    }, acknowledge);
  }

  function exit(toLibrary = false): void {
    error = '';

    if (story) {
      socket.emit(finished ? 'arcade:story-complete' : 'arcade:story-cancel', 'kaptain', acknowledge);
      return;
    }

    if (joined) {
      socket.emit('arcade:leave', 'kaptain', scope);
    }

    if (toLibrary) {
      location.set('minigames');
    }
  }

  function rematch(): void {
    socket.emit('arcade:rematch', 'kaptain', true, scope, acknowledge);
  }
</script>

{#if $location === 'kaptain'}
  <section class="kaptain" aria-label="Kaptain terminal">
    <header>
      <span><Anchor size={17} /> DEJAVU://KAPTAIN</span>
      <button on:click={() => exit(true)} disabled={waitingForPartner}>
        {story ? 'Exit to story' : 'Exit'}
      </button>
    </header>

    <main>
      {#if error}
        <p class="alert" role="alert">{error}</p>
      {/if}
      {#if !game || !joined}
        <div class="welcome">
          <img src="/media/minigames/kaptain.svg" alt="A tall ship between two tentacles at sunset">
          <div>
            <small>Three seas · Sixteen encounters</small>
            <h1>Kaptain</h1>
            <p>The sea lies. Read each sighting and choose one of four orders. Several orders may be safe. Others cost different numbers of lives.</p>
            <p>After every five encounters, recruit sailors or study the bestiary. Survive three chapters and a final boss. In a duel, outlast the other captain. Sink together or both finish and you draw.</p>
            {#if story}
              <button class="primary" on:click={() => begin($campaignState?.sessionMode === 'multiplayer' ? 'versus' : 'solo')}>Board ship</button>
            {:else if game?.participantCount && !versus}
              <p class="alert">Another captain is sailing solo.</p>
            {:else}
              <div class="orders">
                <button class="primary" disabled={Boolean(game?.participantCount)} on:click={() => begin('solo')}>1P · Solo voyage</button>
                <button on:click={() => begin('versus')}>{game?.participantCount ? 'Join rival' : '2P · Duel'}</button>
              </div>
            {/if}
          </div>
        </div>
      {:else if game.status === 'waiting'}
        <small>Harbor / 1 of 2</small>
        <h2>Waiting for a second captain</h2>
        <p>{game.departureNotice || 'Your rival can join from Kaptain on their device.'}</p>
      {:else if game.phase === 'ships'}
        <small>Port of departure</small>
        <h2>Choose your ship</h2>
        <p>Crew totals include you. At zero, your voyage ends.</p>
        <details>
          <summary>Captain’s Bestiary · Study before sailing</summary>
          <KaptainBestiary sections={game.bestiary} />
        </details>
        <div class="fleet">
          {#each game.fleet as ship, index}
            <button class:selected={captain.ship === index} disabled={captain.ship !== null} on:click={() => command('ship', { ship: index })}>
              <Ship size={28} />
              <strong>{ship.name}</strong>
              <b>{ship.crew} aboard</b>
              {ship.ability}
            </button>
          {/each}
        </div>
        {#if captain.ship !== null}
          <p role="status">Waiting for your rival to choose a ship…</p>
        {/if}
      {:else if enemy}
        <div class="progress" aria-label="Encounter {game.turn} of 16">
          {#each Array(16) as _, i}
            <i class:past={i + 1 < game.turn} class:current={i + 1 === game.turn}></i>
          {/each}
        </div>
        <div class="manifest">
          {#each versus ? [player, rival] : [player] as id}
            {@const sailor = game.captains[id]}
            <div>
              <small>{id === player ? 'You' : game.players[id].name} · {game.fleet[sailor.ship].name}</small>
              <strong><Users size={18} /> {sailor.crew} aboard</strong>
            </div>
          {/each}
        </div>
        {#if game.phase === 'shore'}
          <small>Shore leave · {game.turn} encounters survived</small>
          <h2>{game.turn === 15 ? 'Before the final boss' : 'Chapter ' + enemy.chapter + ' complete'}</h2>
          {#if game.ready[player]}
            <p role="status">Waiting for your rival to depart…</p>
          {:else if !game.visit}
            <p>Time for one action. The book closes when you sail.</p>
            <div class="orders">
              <button on:click={() => command('recruit')}>Recruit {game.recruits} sailors</button>
              <button on:click={() => command('study')}>Study the Captain’s Bestiary</button>
            </div>
          {:else}
            {#if game.visit === 'study'}
              <KaptainBestiary sections={game.bestiary} />
            {:else}
              <p>{game.recruits} new sailors have joined your crew.</p>
            {/if}
            <button class="primary" on:click={() => command('depart')}>Depart →</button>
          {/if}
        {:else}
          <small>Chapter {enemy.chapter} / {enemy.sea} · {enemy.boss ? 'Final boss' : game.turn + ' of 16'}</small>
          {#if game.phase === 'orders'}
            <h2>{enemy.name}</h2>
            <div class="sighting">
              <svg viewBox="0 0 360 160" role="img" aria-label={enemy.description} fill="none" stroke="#85e7ea" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <use href={`/media/minigames/kaptain-scenes.svg#scene-${enemy.scene}`} />
              </svg>
              <p class="clue">{enemy.sighting} {enemy.clue}</p>
            </div>
            <p class:alert={enemy.lethal}>Maximum loss · {enemy.loss} people. {enemy.lethal ? 'Captain at risk.' : 'Captain spared.'}</p>
            {#if game.submitted.includes(player)}
              <p role="status">Order sealed. Waiting for your rival…</p>
            {:else}
              {#if captain.crew === 1 && captain.ship === 0}
                <button class="primary" on:click={() => command('hire')}>Hire 10 sailors · Free action</button>
              {/if}
              <div class="orders">
                {#each enemy.options as order, index}
                  <button on:click={() => command('order', { order })}>
                    <b>{'ABCD'[index]}</b> {order}
                  </button>
                {/each}
              </div>
            {/if}
          {:else if game.report}
            {@const outcome = game.report.results[player]}
            {#if finished}
              <h2>{game.winner === 'tie' ? 'Draw' : game.winner === player ? 'Victory' : 'Lost at sea'}</h2>
            {:else}
              <h2>{outcome.safe ? 'Unscathed' : 'Wrong call'}</h2>
            {/if}
            <small>{enemy.name} · {outcome.order}</small>
            <p class="clue narrative">{outcome.narrative}</p>
            <details>
              <summary>{outcome.safe ? 'Why it worked' : 'What went wrong'}</summary>
              <p>{enemy.clue}</p>
              <p>{game.report.explanation}</p>
            </details>
            <p class="answer">{game.report.safeOrders.length === 1 ? 'Safe order' : 'Safe orders'} — {game.report.safeOrders.join(' · ')}</p>
            {#each versus ? [player, rival] : [player] as id}
              {@const result = game.report.results[id]}
              <div class="result">
                <span>{id === player ? 'You' : game.players[id].name} · {result.order}</span>
                <b class:alert={result.lost}>{result.lost ? '−' + result.lost : 'No losses'}</b>
              </div>
            {/each}
            {#if finished}
              <p>{captain.crew ? game.turn : game.turn - 1} of 16 encounters survived.</p>
              {#if story}
                <button class="primary" disabled={waitingForPartner} on:click={() => exit()}>{waitingForPartner ? 'Waiting for partner…' : 'Return to story'}</button>
              {:else}
                <div class="orders">
                  <button class="primary" disabled={game.rematchVotes[player]} on:click={rematch}>
                    {game.rematchVotes[player] ? 'Waiting for rival…' : 'Sail again'}
                  </button>
                  <button on:click={() => exit()}>Main menu</button>
                </div>
              {/if}
            {:else}
              <button class="primary" disabled={game.ready[player]} on:click={() => command('next')}>
                {game.ready[player] ? 'Waiting for rival…' : game.turn % 5 === 0 ? 'Go ashore →' : 'Sail onward →'}
              </button>
            {/if}
          {/if}
        {/if}
      {/if}
    </main>
  </section>
{/if}

<style lang="scss">
  .kaptain {
    width: min(100%, 1050px);
    height: 100%;
    display: flex;
    flex-direction: column;
    background: radial-gradient(ellipse at top, #192344, #070c1b 70%);
    color: #d4e4f7;
    border: 1px solid #a582ed;
    border-radius: 8px;
    overflow: hidden;
    font: 0.94rem/1.55 "Space Mono", monospace;
  }

  header, header span, .manifest, .manifest strong, .result {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  header, .manifest, .result {
    justify-content: space-between;
    flex-wrap: wrap;
  }

  header {
    padding: 8px 16px;
    background: #1d1637;
    color: #dbbfff;
    border-bottom: 1px solid #614a90;
    font-size: 0.8rem;

    button {
      min-height: 36px;
      padding: 5px 12px;
    }
  }

  main {
    overflow-y: auto;
    padding: clamp(16px, 4vw, 50px);
    margin: auto 0;
    overflow-wrap: anywhere;
  }

  summary {
    color: #70ecdb;
    padding: 12px 0;
    cursor: pointer;
  }

  .welcome {
    display: grid;
    grid-template-columns: 2fr 3fr;
    gap: 32px;
    align-items: center;
  }

  img {
    width: 100%;
    border-radius: 10px;
    border: 1px solid #9152ae;
  }

  h1, h2 {
    font: 800 clamp(1.6rem, 4vw, 3rem) "Orbitron", sans-serif;
    color: #f6eaff;
    margin: 8px 0 16px;
  }

  h1 {
    text-transform: uppercase;
    text-shadow: 0 0 24px #ac5ffc88;
  }

  small, .answer, b {
    color: #70ecdb;
  }

  small {
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  p {
    margin: 14px 0;
  }

  .sighting {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
    align-items: center;
    gap: 20px;

    svg {
      display: block;
      width: 100%;
      aspect-ratio: 9 / 4;
      border: 1px solid #67588f;
      border-radius: 8px;
      overflow: hidden;
    }
  }

  .clue {
    margin: 0;
    font-size: 1.13rem;
    color: #f4f6ff;
  }

  .narrative {
    margin-block: 12px;
    max-width: 65ch;
  }

  .alert {
    color: #ff9b9f;
  }

  .fleet, .orders {
    display: grid;
    gap: 12px;
    margin-top: 20px;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .fleet {
    grid-template-columns: repeat(3, minmax(0, 1fr));

    button {
      align-items: start;
      flex-direction: column;
      padding: 22px;
    }

    strong {
      font-size: 1.1rem;
      color: #ffda98;
    }
  }

  button {
    display: flex;
    align-items: center;
    gap: 12px;
    text-align: left;
    font: inherit;
    color: #e6eaff;
    padding: 14px;
    border: 1px solid #67588f;
    background: #1b1c38;
    border-radius: 6px;
    cursor: pointer;

    &:hover:not(:disabled), &:focus-visible, &.selected {
      background: #392959;
      border-color: #d5abff;
    }

    &:disabled:not(.selected) {
      cursor: default;
      opacity: 0.6;
    }
  }

  .primary {
    background: #144045;
    color: #9effec;
    border-color: #50c8c0;
    margin-top: 16px;
  }

  .orders .primary {
    margin: 0;
  }

  .progress {
    display: flex;
    gap: 4px;

    i {
      flex: 1;
      height: 5px;
      background: #41435a;

      &:nth-child(5n) {
        margin-right: 8px;
      }

      &.past {
        background: #5ce5ce;
      }

      &.current {
        background: #ffba75;
      }
    }
  }

  .manifest {
    padding: 16px 0;
    margin-bottom: 24px;
    border-bottom: 1px solid #333556;

    strong {
      font-size: 1.3rem;
    }
  }

  .result {
    padding: 12px 0;
    border-top: 1px solid #363553;
  }

  @media (max-width: 900px) {
    .sighting {
      grid-template-columns: 1fr;
      gap: 12px;

      svg {
        max-width: 360px;
        margin-inline: auto;
      }
    }

    .fleet, .orders, .welcome {
      grid-template-columns: 1fr;
    }

    img {
      max-height: 180px;
      object-fit: cover;
    }
  }
</style>
