<script lang="ts">
  import { createEventDispatcher, onDestroy, onMount, tick } from 'svelte';
  import {
    applySceneAudio,
    stopMusic,
    stopSounds,
    unlockAudioPlayback
  } from '../audio/audioManager';
  import { socket } from '../socket';
  import {
    developerSessionState,
    type CampaignPlayer,
    type TerminalOutputEntry
  } from '../stores/campaign';
  import type { RichTextFormat, StoryNode } from '../stores/library';
  import type { PlayerId } from '../stores/session';
  import { createRichTextSegments, richTextSegmentStyle } from '../story/richText';
  import { interpolateSceneText } from '../story/sceneTypes.js';

  export let storyId = '';
  export let mode: 'singleplayer' | 'multiplayer' = 'multiplayer';

  type JumpRequirement = {
    kind: string;
    playerId: PlayerId;
    sceneId: string;
    key: string;
    value?: unknown;
    expected?: unknown;
    missing: boolean;
    description: string;
  };

  type JumpPlan = {
    ok: boolean;
    requirements: JumpRequirement[];
    blockingIssues: string[];
  };

  type DeveloperPlayerPanel = {
    playerId: PlayerId;
    player: CampaignPlayer | null;
    scene: StoryNode | null;
    companions: StoryNode[];
    colorEffect?: StoryNode;
    shakeEffect?: StoryNode;
    blinkEffect?: StoryNode;
    mirrorEffect?: StoryNode;
    spinEffect?: StoryNode;
    glowEffect?: StoryNode;
    scanEffect?: StoryNode;
  };

  type DeveloperTerminalOptions = {
    demoMode: boolean;
    presentation: boolean;
    audio: boolean;
    automaticTimers: boolean;
  };

  const dispatch = createEventDispatcher<{ close: void }>();

  let playerIds: PlayerId[] = mode === 'singleplayer' ? ['p1'] : ['p1', 'p2'];
  let errorMessage = '';
  let actionPending: Record<PlayerId, boolean> = {
    p1: false,
    p2: false
  };
  let inputValues: Record<PlayerId, string> = {
    p1: '',
    p2: ''
  };
  let forcedRolls: Record<PlayerId, number> = {
    p1: 1,
    p2: 1
  };
  let jumpOpen = false;
  let jumpTargets: Record<PlayerId, string> = {
    p1: '',
    p2: ''
  };
  let jumpPlan: JumpPlan | null = null;
  let applyJumpRequirements = true;
  let stateScope = 'flag';
  let statePlayerId: PlayerId = 'p1';
  let stateKey = '';
  let stateValue = '';
  let playerPanels: DeveloperPlayerPanel[] = [];
  let terminalOptions: Record<PlayerId, DeveloperTerminalOptions> = {
    p1: createDefaultTerminalOptions(),
    p2: createDefaultTerminalOptions()
  };
  let lastAutomaticSceneIds: Record<PlayerId, string> = {
    p1: '',
    p2: ''
  };
  let lastAutomaticCheckpointIds: Record<PlayerId, string> = {
    p1: '',
    p2: ''
  };
  let lastDeveloperAudioKey = '';
  let developerAudioUsed = false;
  let now = Date.now();
  let clock: number;
  let developerScreenElements: Partial<Record<PlayerId, HTMLDivElement>> = {};
  let developerSceneKey = '';
  let currentDeveloperSceneKey = '';

  $: campaign = $developerSessionState?.campaign ?? null;
  $: story = campaign?.story ?? null;
  $: events = $developerSessionState?.events ?? [];
  $: playerIds = campaign?.sessionMode === 'singleplayer'
    ? ['p1']
    : mode === 'singleplayer'
      ? ['p1']
      : ['p1', 'p2'];
  $: playerPanels = campaign && story
    ? playerIds.map(createPlayerPanel)
    : [];
  $: currentDeveloperSceneKey = playerPanels
    .map((panel) => `${panel.playerId}:${panel.scene?.id ?? ''}:${campaign?.terminalOutput[panel.playerId].length ?? 0}`)
    .join('|');
  $: if (currentDeveloperSceneKey !== developerSceneKey) {
    developerSceneKey = currentDeveloperSceneKey;
    void scrollDeveloperScreensToBottom();
  }
  $: syncAutomaticTimers(playerPanels, terminalOptions);
  $: syncDemoCheckpoints(playerPanels, terminalOptions);
  $: syncDeveloperAudio(playerPanels, terminalOptions);

  onMount(() => {
    // A developer session belongs to the current socket and cartridge. Starting
    // afresh prevents a reconnect or cartridge change from reusing stale state.
    developerSessionState.set(null);
    unlockAudioPlayback();
    socket.emit('campaign:dev-start', { storyId, mode }, handleResult);
    clock = window.setInterval(() => {
      now = Date.now();
    }, 200);
  });

  onDestroy(() => {
    window.clearInterval(clock);
    stopDeveloperAudio();
  });

  function createDefaultTerminalOptions(): DeveloperTerminalOptions {
    return {
      demoMode: true,
      presentation: true,
      audio: true,
      automaticTimers: true
    };
  }

  function registerDeveloperScreen(
    node: HTMLDivElement,
    playerId: PlayerId
  ): { destroy: () => void } {
    developerScreenElements = {
      ...developerScreenElements,
      [playerId]: node
    };

    return {
      destroy(): void {
        const remainingElements = {
          ...developerScreenElements
        };

        delete remainingElements[playerId];
        developerScreenElements = remainingElements;
      }
    };
  }

  async function scrollDeveloperScreensToBottom(): Promise<void> {
    await tick();

    for (const playerId of playerIds) {
      const screen = developerScreenElements[playerId];

      if (!screen || !terminalOptions[playerId].demoMode) {
        continue;
      }

      screen.scrollTo({
        top: screen.scrollHeight,
        behavior: 'smooth'
      });
    }
  }

  function sceneFor(playerId: PlayerId): StoryNode | null {
    const sceneId = campaign?.currentScene[playerId];

    return story?.nodes.find((node) => node.id === sceneId) ?? null;
  }

  function playerFor(playerId: PlayerId): CampaignPlayer | null {
    return campaign?.players[playerId] ?? null;
  }

  function createPlayerPanel(playerId: PlayerId): DeveloperPlayerPanel {
    const scene = sceneFor(playerId);
    const companions = scene
      ? story?.nodes.filter((node) => (
        node.attachedTo === scene.id
        && (
          node.audience === 'both'
          || node.audience === playerId
          || (campaign?.sessionMode === 'singleplayer' && node.audience === 'p1')
        )
      )) ?? []
      : [];
    const screenEffects = companions.filter((node) => node.type === 'screen-effect');

    return {
      playerId,
      player: playerFor(playerId),
      scene,
      companions,
      colorEffect: screenEffects.find((node) => node.screenEffect === 'color'),
      shakeEffect: screenEffects.find((node) => node.screenEffect === 'shake'),
      blinkEffect: screenEffects.find((node) => node.screenEffect === 'blink'),
      mirrorEffect: screenEffects.find((node) => node.screenEffect === 'mirror'),
      spinEffect: screenEffects.find((node) => node.screenEffect === 'spin'),
      glowEffect: screenEffects.find((node) => node.screenEffect === 'glow'),
      scanEffect: screenEffects.find((node) => node.screenEffect === 'scan')
    };
  }

  function effectDuration(effect: StoryNode | undefined, fallback: number): string {
    const minimumDuration = effect?.effectLoop ? 0.25 : 0.1;
    const configuredDuration = Number(effect?.effectDurationSeconds ?? fallback);
    const safeDuration = Number.isFinite(configuredDuration)
      ? Math.min(60, Math.max(minimumDuration, configuredDuration))
      : fallback;

    return `${safeDuration}s`;
  }

  function effectIterations(effect: StoryNode): string {
    const configuredIterations = Math.trunc(Number(effect.effectIterations ?? 1));

    return effect.effectLoop
      ? 'infinite'
      : String(Math.min(50, Math.max(1, configuredIterations || 1)));
  }

  function panelAnimation(panel: DeveloperPlayerPanel): string {
    const animations: string[] = [];

    if (panel.shakeEffect) {
      animations.push(
        `developer-terminal-shake ${effectDuration(panel.shakeEffect, 0.6)} cubic-bezier(0.36, 0.07, 0.19, 0.97) ${effectIterations(panel.shakeEffect)} both`
      );
    }

    if (panel.blinkEffect) {
      animations.push(
        `developer-terminal-blink ${effectDuration(panel.blinkEffect, 0.75)} steps(2, end) ${effectIterations(panel.blinkEffect)} both`
      );
    }

    if (panel.spinEffect) {
      const spinDirection = panel.spinEffect.spinDirection === 'counterclockwise'
        ? 'reverse'
        : 'normal';

      animations.push(
        `developer-terminal-spin ${effectDuration(panel.spinEffect, 1.5)} linear ${effectIterations(panel.spinEffect)} ${spinDirection} both`
      );
    }

    if (panel.glowEffect) {
      animations.push(
        `developer-terminal-glow ${effectDuration(panel.glowEffect, 1.4)} ease-in-out ${effectIterations(panel.glowEffect)} alternate`
      );
    }

    return animations.join(', ');
  }

  function setDemoMode(playerId: PlayerId, enabled: boolean): void {
    if (enabled) {
      unlockAudioPlayback();
    }

    terminalOptions = {
      ...terminalOptions,
      [playerId]: {
        demoMode: enabled,
        presentation: enabled,
        audio: enabled,
        automaticTimers: enabled
      }
    };

    if (!enabled) {
      cancelAutomaticTimer(playerId);
    }
  }

  function setTerminalOption(
    playerId: PlayerId,
    option: keyof DeveloperTerminalOptions,
    enabled: boolean
  ): void {
    if (option === 'audio' && enabled) {
      unlockAudioPlayback();
    }

    terminalOptions = {
      ...terminalOptions,
      [playerId]: {
        ...terminalOptions[playerId],
        demoMode: false,
        [option]: enabled
      }
    };

    if (option === 'automaticTimers' && !enabled) {
      cancelAutomaticTimer(playerId);
    }
  }

  function cancelAutomaticTimer(playerId: PlayerId): void {
    const scene = sceneFor(playerId);

    if ((!scene?.timed && scene?.type !== 'timed-choice')
      || !campaign?.deadlines[playerId]) {
      return;
    }

    sendSceneAction(playerId, scene, {
      type: 'cancel-timer'
    });
  }

  function sceneImages(panel: DeveloperPlayerPanel): StoryNode[] {
    const images = panel.companions.filter((node) => node.type === 'image' && node.src);

    if (panel.scene?.type === 'image' && panel.scene.src) {
      return [panel.scene, ...images];
    }

    return images;
  }

  function panelBackground(panel: DeveloperPlayerPanel): string {
    const backgroundCompanion = [...panel.companions]
      .reverse()
      .find((node) => Boolean(node.background));

    return backgroundCompanion?.background ?? panel.scene?.background ?? '';
  }

  function speakerPortrait(panel: DeveloperPlayerPanel): string {
    const scene = panel.scene;

    if (!scene) {
      return '';
    }

    const character = campaign?.characters.find(
      (candidate) => candidate.id === scene.characterId
    );

    return character?.images?.[scene.expression ?? 'normal']
      ?? scene.portrait
      ?? '';
  }

  function speakerName(panel: DeveloperPlayerPanel): string {
    const scene = panel.scene;

    if (!scene) {
      return '';
    }

    const character = campaign?.characters.find(
      (candidate) => candidate.id === scene.characterId
    );

    return character?.name ?? scene.speaker ?? '';
  }

  function playerTextValues(playerId: PlayerId): Record<string, string | number> {
    if (!campaign) {
      return {};
    }

    return {
      PLAYER_1: campaign.players.p1.name,
      PLAYER_2: campaign.players.p2.name,
      PLAYER_NAME: campaign.players[playerId].name,
      ...Object.fromEntries(
        Object.entries(campaign.inputs[playerId] ?? {}).map(([key, value]) => [
          `INPUT_${key}`,
          value
        ])
      )
    };
  }

  function formattedSegments(
    text: string,
    formats: RichTextFormat[] | undefined,
    playerId: PlayerId
  ) {
    const interpolatedText = interpolateSceneText(text, playerTextValues(playerId));

    return createRichTextSegments(interpolatedText, formats ?? []);
  }

  function visibleSceneText(scene: StoryNode): string {
    return scene.text ?? scene.prompt ?? scene.alt ?? '';
  }

  function visibleSceneFormats(scene: StoryNode): RichTextFormat[] {
    return scene.text ? scene.textFormats ?? [] : scene.promptFormats ?? [];
  }

  function remainingSeconds(playerId: PlayerId): number {
    const deadline = campaign?.deadlines[playerId];

    if (!deadline) {
      return 0;
    }

    return Math.max(0, Math.ceil((deadline - now) / 1000));
  }

  function dialogueButtonText(scene: StoryNode): string {
    return scene.continueLabel?.trim() || 'Continue';
  }

  function choiceButtonText(scene: StoryNode, label: string): string {
    return scene.type === 'vote' ? `Vote: ${label}` : label;
  }

  function historyEntryText(
    entry: TerminalOutputEntry,
    playerId: PlayerId
  ) {
    return formattedSegments(entry.text, entry.textFormats, playerId);
  }

  function syncAutomaticTimers(
    panels: DeveloperPlayerPanel[],
    optionsByPlayer: Record<PlayerId, DeveloperTerminalOptions>
  ): void {
    for (const panel of panels) {
      const scene = panel.scene;
      const playerId = panel.playerId;
      const automaticTimersEnabled = optionsByPlayer[playerId].automaticTimers;

      if (!automaticTimersEnabled
        || (!scene?.timed && scene?.type !== 'timed-choice')) {
        lastAutomaticSceneIds[playerId] = '';
        continue;
      }

      if (lastAutomaticSceneIds[playerId] === scene.id) {
        continue;
      }

      lastAutomaticSceneIds = {
        ...lastAutomaticSceneIds,
        [playerId]: scene.id
      };
      sendSceneAction(playerId, scene, {
        type: 'start-timer'
      });
    }
  }

  function syncDemoCheckpoints(
    panels: DeveloperPlayerPanel[],
    optionsByPlayer: Record<PlayerId, DeveloperTerminalOptions>
  ): void {
    for (const panel of panels) {
      const scene = panel.scene;
      const playerId = panel.playerId;

      if (!optionsByPlayer[playerId].demoMode || scene?.type !== 'checkpoint') {
        lastAutomaticCheckpointIds[playerId] = '';
        continue;
      }

      if (lastAutomaticCheckpointIds[playerId] === scene.id) {
        continue;
      }

      lastAutomaticCheckpointIds = {
        ...lastAutomaticCheckpointIds,
        [playerId]: scene.id
      };
      sendSceneAction(playerId, scene, {
        type: 'arrive-checkpoint'
      });
    }
  }

  function syncDeveloperAudio(
    panels: DeveloperPlayerPanel[],
    optionsByPlayer: Record<PlayerId, DeveloperTerminalOptions>
  ): void {
    const enabledPanels = panels.filter((panel) => optionsByPlayer[panel.playerId].audio);
    const audioKey = enabledPanels.map((panel) => {
      const cueIds = [panel.scene, ...panel.companions]
        .filter((node): node is StoryNode => Boolean(node))
        .map((node) => node.id)
        .join(',');

      return `${panel.playerId}:${cueIds}`;
    }).join('|');

    if (audioKey === lastDeveloperAudioKey) {
      return;
    }

    lastDeveloperAudioKey = audioKey;

    if (developerAudioUsed) {
      stopMusic();
      stopSounds();
    }

    if (enabledPanels.length === 0) {
      return;
    }

    developerAudioUsed = true;

    for (const panel of enabledPanels) {
      applySceneAudio(
        [panel.scene, ...panel.companions]
          .filter((node): node is StoryNode => Boolean(node))
      );
    }
  }

  function stopDeveloperAudio(): void {
    if (!developerAudioUsed) {
      return;
    }

    stopMusic();
    stopSounds();
    developerAudioUsed = false;
    lastDeveloperAudioKey = '';
  }

  function eligibleJumpNodes(playerId: PlayerId): StoryNode[] {
    const activeMap = campaign?.sessionMode === 'singleplayer'
      ? 'singleplayer'
      : 'multiplayer';

    return story?.nodes.filter((node) => (
      node.map === activeMap
      && !node.attachedTo
      && node.type !== 'label'
      && (
        node.audience === playerId
        || node.audience === 'both'
        || (activeMap === 'singleplayer' && node.audience === 'p1')
      )
    )) ?? [];
  }

  function sendAction(playerId: PlayerId, action: Record<string, unknown>): void {
    actionPending = {
      ...actionPending,
      [playerId]: true
    };
    errorMessage = '';
    socket.emit('campaign:dev-action', { playerId, action }, (result: {
      ok: boolean;
      error?: string;
    }) => {
      actionPending = {
        ...actionPending,
        [playerId]: false
      };

      if (!result.ok) {
        errorMessage = result.error ?? 'The test action failed.';
      }
    });
  }

  function sendSceneAction(
    playerId: PlayerId,
    scene: StoryNode | null,
    action: Record<string, unknown>
  ): void {
    if (!scene) {
      return;
    }

    sendAction(playerId, {
      ...action,
      sceneId: scene.id
    });
  }

  function chooseSceneOption(
    playerId: PlayerId,
    scene: StoryNode | null,
    choiceId: string
  ): void {
    if (!scene) {
      return;
    }

    sendSceneAction(playerId, scene, {
      type: scene.type === 'vote' ? 'vote' : 'choose',
      choiceId
    });
  }

  function choiceIsAvailable(
    playerId: PlayerId,
    choice: NonNullable<StoryNode['choices']>[number]
  ): boolean {
    if (choice.disabled || !choice.condition || !campaign) {
      return !choice.disabled;
    }

    const condition = choice.condition;
    const player = campaign.players[playerId];

    switch (condition.type) {
      case 'has-item':
        return player.inventory.includes(condition.key);
      case 'flag-equals':
        return campaign.flags[condition.key] === condition.value;
      case 'stat-at-least':
        return Number(player.stats[condition.key] ?? 0) >= Number(condition.value ?? 0);
      case 'relationship-at-least':
        return Number(player.relationships[condition.key] ?? 0) >= Number(condition.value ?? 0);
      case 'relationship-at-most':
        return Number(player.relationships[condition.key] ?? 0) <= Number(condition.value ?? 0);
      case 'decision-made':
        return campaign.decisions.some((decision) => (
          decision.playerId === playerId
          && `${decision.sceneId}:${decision.choiceId}` === condition.key
        ));
      default:
        return false;
    }
  }

  function conversationIsAvailable(playerId: PlayerId, scene: StoryNode): boolean {
    if (scene.type !== 'conversation') {
      return true;
    }

    return campaign?.conversations[scene.id]?.activePlayer === playerId;
  }

  function diceControllerId(panel: DeveloperPlayerPanel): PlayerId {
    const audience = panel.scene?.audience;

    if (campaign?.sessionMode === 'multiplayer'
      && panel.scene?.spectatorRoll
      && (audience === 'p1' || audience === 'p2')) {
      return audience;
    }

    return panel.playerId;
  }

  function diceResult(panel: DeveloperPlayerPanel) {
    return campaign?.pendingDice[diceControllerId(panel)];
  }

  function isDiceSpectator(panel: DeveloperPlayerPanel): boolean {
    return diceControllerId(panel) !== panel.playerId;
  }

  function submitInput(playerId: PlayerId, scene: StoryNode | null): void {
    if (!scene) {
      return;
    }

    const value = inputValues[playerId].trim();

    if (!value) {
      errorMessage = 'Enter a test response first.';
      return;
    }

    const actionType = scene.type === 'conversation'
      ? 'send-message'
      : 'submit-input';

    sendAction(playerId, {
      type: actionType,
      sceneId: scene.id,
      value
    });
    inputValues[playerId] = '';
  }

  function rollDice(
    playerId: PlayerId,
    scene: StoryNode | null,
    forceResult = true
  ): void {
    if (!scene) {
      return;
    }

    const action: Record<string, unknown> = {
      type: 'roll-dice',
      sceneId: scene.id
    };

    if (forceResult) {
      action.forcedRoll = forcedRolls[playerId];
    }

    sendAction(playerId, action);
  }

  function resolveDeveloperMinigame(resultId: string): void {
    errorMessage = '';
    socket.emit('campaign:dev-minigame-result', { resultId }, handleResult);
  }

  function openJump(): void {
    if (!campaign) {
      return;
    }

    jumpTargets = {
      p1: campaign.currentScene.p1,
      p2: campaign.currentScene.p2
    };
    jumpPlan = null;
    jumpOpen = true;
  }

  function previewJump(): void {
    errorMessage = '';
    socket.emit('campaign:dev-jump-preview', jumpTargets, (result: {
      ok: boolean;
      error?: string;
      plan?: JumpPlan;
    }) => {
      if (!result.ok || !result.plan) {
        errorMessage = result.error ?? 'Could not inspect that jump.';
        return;
      }

      jumpPlan = result.plan;
    });
  }

  function performJump(): void {
    socket.emit('campaign:dev-jump', {
      targets: jumpTargets,
      applyRequirements: applyJumpRequirements
    }, (result: { ok: boolean; error?: string; plan?: JumpPlan }) => {
      jumpPlan = result.plan ?? jumpPlan;

      if (!result.ok) {
        errorMessage = result.error ?? 'Could not jump to those nodes.';
        return;
      }

      jumpOpen = false;
      errorMessage = '';
    });
  }

  function updateTestState(): void {
    let value: unknown = stateValue;
    const update: {
      scope: string;
      playerId?: PlayerId;
      key: string;
      value: unknown;
    } = {
      scope: stateScope,
      key: stateKey,
      value: stateValue
    };

    if (['stat', 'relationship'].includes(stateScope)) {
      value = Number(stateValue);
    } else if (stateScope === 'flag') {
      value = normalizeStateValue(stateValue);
    }

    update.value = value;

    if (stateScope !== 'flag') {
      update.playerId = statePlayerId;
    }

    socket.emit('campaign:dev-update-state', update, handleResult);
  }

  function normalizeStateValue(value: string): string | number | boolean {
    if (value === 'true') {
      return true;
    }

    if (value === 'false') {
      return false;
    }

    const number = Number(value);

    return value.trim() !== '' && Number.isFinite(number)
      ? number
      : value;
  }

  function closeDeveloperMode(): void {
    stopDeveloperAudio();
    socket.emit('campaign:dev-stop', () => {
      dispatch('close');
    });
  }

  function handleResult(result: { ok: boolean; error?: string }): void {
    if (!result.ok) {
      errorMessage = result.error ?? 'The developer action failed.';
    }
  }

  function formatState(value: unknown): string {
    return JSON.stringify(value, null, 2);
  }

  function playerLabel(playerId: PlayerId): string {
    return playerId === 'p1' ? 'Player 1' : 'Player 2';
  }
</script>

<section
  class:single-player={playerIds.length === 1}
  class="developer-shell"
  aria-label={`${mode === 'singleplayer' ? 'Single-player' : 'Multiplayer'} developer playtest`}
>
  <header class="developer-toolbar">
    <div>
      <p>DEVELOPER PLAYTEST</p>
      <h1>{story?.title ?? 'Starting isolated test session…'}</h1>
      <span>
        {mode === 'singleplayer'
          ? 'Test the inserted solo cartridge in an isolated session.'
          : 'One tester controls both players in an isolated session.'}
      </span>
    </div>
    <div class="developer-actions">
      <button type="button" disabled={!campaign} on:click={openJump}>Jump to nodes</button>
      <button type="button" on:click={closeDeveloperMode}>Exit developer mode</button>
    </div>
  </header>

  {#if errorMessage}
    <p class="developer-error" role="alert">{errorMessage}</p>
  {/if}

  {#if campaign && story}
    <div class="developer-terminals">
      {#each playerPanels as panel (panel.playerId)}
        <article
          class="developer-terminal developer-terminal--{panel.playerId}"
          class:developer-terminal--demo={terminalOptions[panel.playerId].demoMode}
          class:developer-terminal--shake={terminalOptions[panel.playerId].presentation && Boolean(panel.shakeEffect)}
          class:developer-terminal--blink={terminalOptions[panel.playerId].presentation && Boolean(panel.blinkEffect)}
          class:developer-terminal--mirror={terminalOptions[panel.playerId].presentation && Boolean(panel.mirrorEffect)}
          class:developer-terminal--spin={terminalOptions[panel.playerId].presentation && Boolean(panel.spinEffect)}
          class:developer-terminal--glow={terminalOptions[panel.playerId].presentation && Boolean(panel.glowEffect)}
          class:developer-terminal--scan={terminalOptions[panel.playerId].presentation && Boolean(panel.scanEffect)}
          style:--developer-accent={terminalOptions[panel.playerId].presentation
            ? panel.colorEffect?.effectColor ?? undefined
            : undefined}
          style:--developer-effect-color={panel.glowEffect?.effectColor ?? panel.scanEffect?.effectColor ?? '#39ff88'}
          style:--developer-effect-duration={effectDuration(
            panel.shakeEffect
              ?? panel.blinkEffect
              ?? panel.spinEffect
              ?? panel.glowEffect
              ?? panel.scanEffect,
            0.7
          )}
          style:--developer-scan-iterations={panel.scanEffect
            ? effectIterations(panel.scanEffect)
            : '1'}
          style:animation={terminalOptions[panel.playerId].presentation
            ? panelAnimation(panel) || undefined
            : undefined}
          style:scale={terminalOptions[panel.playerId].presentation && panel.mirrorEffect
            ? panel.mirrorEffect.mirrorAxis === 'vertical'
              ? '1 -1'
              : panel.mirrorEffect.mirrorAxis === 'both'
                ? '-1 -1'
                : '-1 1'
            : undefined}
          aria-label={`${playerLabel(panel.playerId)} test terminal`}
        >
          <header>
            <div>
              <span>{playerLabel(panel.playerId).toUpperCase()}</span>
              <strong>{panel.player?.name}</strong>
            </div>
            <code>{panel.scene?.id ?? 'ENDED'}</code>
          </header>

          <div class="developer-terminal-options" aria-label={`${playerLabel(panel.playerId)} demo options`}>
            <label class="demo-mode-toggle">
              <input
                type="checkbox"
                checked={terminalOptions[panel.playerId].demoMode}
                on:click={() => setDemoMode(
                  panel.playerId,
                  !terminalOptions[panel.playerId].demoMode
                )}
              >
              <span>Player demo mode</span>
            </label>
            {#if terminalOptions[panel.playerId].demoMode}
              <p class="demo-mode-description">
                Full player view · story history, media, effects, audio, and timers are active.
              </p>
            {:else}
              <label>
                <input
                  type="checkbox"
                  checked={terminalOptions[panel.playerId].presentation}
                  on:change={(event) => setTerminalOption(
                    panel.playerId,
                    'presentation',
                    event.currentTarget.checked
                  )}
                >
                <span>Photos + effects</span>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={terminalOptions[panel.playerId].audio}
                  on:change={(event) => setTerminalOption(
                    panel.playerId,
                    'audio',
                    event.currentTarget.checked
                  )}
                >
                <span>Audio</span>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={terminalOptions[panel.playerId].automaticTimers}
                  on:change={(event) => setTerminalOption(
                    panel.playerId,
                    'automaticTimers',
                    event.currentTarget.checked
                  )}
                >
                <span>Auto-select + timers</span>
              </label>
            {/if}
          </div>

          {#if panel.scene}
            <div
              class="developer-scene"
              class:developer-scene--background={terminalOptions[panel.playerId].demoMode
                && Boolean(panelBackground(panel))}
              style:background-image={terminalOptions[panel.playerId].demoMode && panelBackground(panel)
                ? `linear-gradient(#071523dd, #071523ee), url(${panelBackground(panel)})`
                : undefined}
              use:registerDeveloperScreen={panel.playerId}
            >
              {#if terminalOptions[panel.playerId].presentation && panel.scanEffect}
                <span class="developer-scan-line" aria-hidden="true"></span>
              {/if}

              {#if terminalOptions[panel.playerId].demoMode}
                <div class="developer-terminal-history" aria-label="Previous terminal output">
                  {#each campaign.terminalOutput[panel.playerId] as entry}
                    <article class:history-image={entry.kind === 'image'}>
                      {#if entry.kind === 'image' && entry.src}
                        <img
                          class="developer-history-scene-image"
                          src={entry.src}
                          alt={entry.logText ?? entry.alt ?? ''}
                          style:border-color={entry.imageBorderColor ?? undefined}
                          style:object-position={`${entry.imagePositionX ?? 50}% ${entry.imagePositionY ?? 50}%`}
                        >
                      {/if}
                      <div class:history-copy--portrait={Boolean(entry.portrait)}>
                        {#if entry.portrait}
                          <img
                            class="developer-history-portrait"
                            src={entry.portrait}
                            alt={entry.portraitAlt ?? ''}
                            style:object-position={`${entry.portraitPosition?.x ?? 50}% ${entry.portraitPosition?.y ?? 50}%`}
                          >
                        {/if}
                        <div>
                          {#if entry.speaker}
                            <strong>{interpolateSceneText(entry.speaker, playerTextValues(panel.playerId))}</strong>
                          {/if}
                          {#if entry.text}
                            <p>
                              {#each historyEntryText(entry, panel.playerId) as segment}
                                <span style={richTextSegmentStyle(segment)}>{segment.text}</span>
                              {/each}
                            </p>
                          {/if}
                          <small>{entry.sceneId}</small>
                        </div>
                      </div>
                    </article>
                  {/each}
                </div>
              {:else}
                <div class="scene-badges">
                  <small>{panel.scene.type.toUpperCase()}</small>
                  {#if panel.scene.audience === 'both'}
                    <small class="shared-badge">SHARED · MAY UPDATE BOTH TERMINALS</small>
                  {/if}
                  {#if panel.companions.length > 0}
                    <small class="companion-badge">{panel.companions.length} COMPANION EFFECT{panel.companions.length === 1 ? '' : 'S'}</small>
                  {/if}
                </div>
              {/if}

              {#if speakerName(panel)}
                <h2>{interpolateSceneText(speakerName(panel), playerTextValues(panel.playerId))}</h2>
              {/if}
              {#if terminalOptions[panel.playerId].presentation}
                {#if speakerPortrait(panel)}
                  <img
                    class="developer-speaker-portrait"
                    src={speakerPortrait(panel)}
                    alt={panel.scene.portraitAlt ?? `${panel.scene.speaker ?? 'Speaker'} portrait`}
                  >
                {/if}
                {#each sceneImages(panel) as image}
                  <img
                    class="developer-scene-image"
                    src={image.src}
                    alt={image.alt ?? image.logText ?? 'Story image'}
                    style:border-color={image.imageBorderColor ?? undefined}
                    style:object-position={`${image.imagePositionX ?? 50}% ${image.imagePositionY ?? 50}%`}
                  >
                {/each}
              {/if}
              <p class="developer-current-scene-text">
                {#if visibleSceneText(panel.scene)}
                  {#each formattedSegments(
                    visibleSceneText(panel.scene),
                    visibleSceneFormats(panel.scene),
                    panel.playerId
                  ) as segment}
                    <span style={richTextSegmentStyle(segment)}>{segment.text}</span>
                  {/each}
                {:else}
                  This node has no visible text.
                {/if}
              </p>
            </div>

            <div class="developer-node-controls" aria-label={`${playerLabel(panel.playerId)} controls`}>
              {#if !terminalOptions[panel.playerId].demoMode}
                <p>{playerLabel(panel.playerId)} diagnostic controls</p>
              {/if}
              {#if ['dialogue', 'image', 'ambience', 'effect'].includes(panel.scene.type)}
                {#if panel.scene.timed && terminalOptions[panel.playerId].demoMode}
                  {#if panel.scene.showCountdown !== false}
                    <p class="developer-timer">
                      CONTINUING IN {remainingSeconds(panel.playerId)}s
                    </p>
                  {/if}
                {:else}
                  <button
                    type="button"
                    disabled={actionPending[panel.playerId]}
                    on:click={() => sendSceneAction(panel.playerId, panel.scene, { type: 'advance' })}
                  >{dialogueButtonText(panel.scene)}</button>
                {/if}
              {:else if ['choice', 'timed-choice', 'vote'].includes(panel.scene.type)}
                {#if terminalOptions[panel.playerId].demoMode
                  && (panel.scene.timed || panel.scene.type === 'timed-choice')
                  && panel.scene.showCountdown !== false
                  && remainingSeconds(panel.playerId) > 0}
                  <p class="developer-timer">
                    AUTO-SELECT IN {remainingSeconds(panel.playerId)}s
                  </p>
                {/if}
                {#each panel.scene.choices ?? [] as choice}
                  <button
                    type="button"
                    disabled={actionPending[panel.playerId]
                      || !choiceIsAvailable(panel.playerId, choice)}
                    on:click={() => chooseSceneOption(panel.playerId, panel.scene, choice.id)}
                  >
                    {choiceButtonText(panel.scene, choice.label)}
                    {choiceIsAvailable(panel.playerId, choice) ? '' : ' · LOCKED'}
                  </button>
                {/each}
              {:else if ['input', 'conversation'].includes(panel.scene.type)}
                <textarea
                  rows="2"
                  disabled={!conversationIsAvailable(panel.playerId, panel.scene)}
                  bind:value={inputValues[panel.playerId]}
                ></textarea>
                {#if conversationIsAvailable(panel.playerId, panel.scene)}
                  <button
                    type="button"
                    disabled={actionPending[panel.playerId] || !inputValues[panel.playerId].trim()}
                    on:click={() => submitInput(panel.playerId, panel.scene)}
                  >{panel.scene.type === 'conversation' ? 'Send' : 'Submit'}</button>
                {:else}
                  <button type="button" disabled>
                    Waiting for the other test player to speak
                  </button>
                {/if}
              {:else if panel.scene.type === 'checkpoint'}
                {#if terminalOptions[panel.playerId].demoMode}
                  <button type="button" disabled>Waiting for partner</button>
                {:else}
                  <button
                    type="button"
                    disabled={actionPending[panel.playerId]}
                    on:click={() => sendSceneAction(panel.playerId, panel.scene, { type: 'arrive-checkpoint' })}
                  >Mark checkpoint arrival</button>
                {/if}
              {:else if panel.scene.type === 'dice-check'}
                {#if !terminalOptions[panel.playerId].demoMode}
                  <label>
                    <span>Forced d{panel.scene.die ?? 20} result</span>
                    <input
                      type="number"
                      min="1"
                      max={panel.scene.die ?? 20}
                      disabled={isDiceSpectator(panel)}
                      bind:value={forcedRolls[diceControllerId(panel)]}
                    >
                  </label>
                {/if}
                {#if diceResult(panel)}
                  <p class="dice-result">
                    Roll {diceResult(panel)?.roll} · total {diceResult(panel)?.total}
                    · {diceResult(panel)?.successful ? 'SUCCESS' : 'FAILURE'}
                  </p>
                  {#if isDiceSpectator(panel)}
                    <button type="button" disabled>
                      Spectating {playerLabel(diceControllerId(panel))}’s roll
                    </button>
                  {:else}
                    <button
                      type="button"
                      on:click={() => sendSceneAction(panel.playerId, panel.scene, { type: 'close-dice' })}
                    >Close dice</button>
                  {/if}
                {:else if isDiceSpectator(panel)}
                  <button type="button" disabled>
                    Waiting for {playerLabel(diceControllerId(panel))} to roll
                  </button>
                {:else}
                  <button
                    type="button"
                    disabled={actionPending[panel.playerId]}
                    on:click={() => rollDice(
                      panel.playerId,
                      panel.scene,
                      !terminalOptions[panel.playerId].demoMode
                    )}
                  >
                    {terminalOptions[panel.playerId].demoMode
                      ? `Prepare D${panel.scene.die ?? 20} roll`
                      : `Roll controlled die for ${playerLabel(panel.playerId)}`}
                  </button>
                {/if}
              {:else if panel.scene.type === 'minigame'}
                {#if campaign.activeMinigame?.sceneId === panel.scene.id}
                  <div class="developer-minigame-results">
                    <strong>{panel.scene.minigameId} is active</strong>
                    <span>
                      Choose the result needed for this branch test. Full minigame gameplay remains available through the cartridge runtime.
                    </span>
                    {#each Object.keys(panel.scene.resultNext ?? {}) as resultId}
                      <button
                        type="button"
                        on:click={() => resolveDeveloperMinigame(resultId)}
                      >Resolve as {resultId}</button>
                    {/each}
                    {#if !Object.keys(panel.scene.resultNext ?? {}).includes('cancelled')}
                      <button
                        type="button"
                        on:click={() => resolveDeveloperMinigame('cancelled')}
                      >Exit early</button>
                    {/if}
                  </div>
                {:else if campaign.minigames[panel.scene.id]?.readyPlayers.includes(panel.playerId)}
                  <button type="button" disabled>
                    Waiting for partner to launch {panel.scene.minigameId}
                  </button>
                {:else}
                  <button
                    type="button"
                    disabled={actionPending[panel.playerId]}
                    on:click={() => sendSceneAction(
                      panel.playerId,
                      panel.scene,
                      { type: 'launch-minigame' }
                    )}
                  >Launch {panel.scene.minigameId}</button>
                {/if}
              {:else if panel.scene.type === 'clear-terminal'}
                <p class="unsupported-control">Clearing this terminal and continuing automatically…</p>
              {:else}
                <p class="unsupported-control">Use Jump to nodes to move beyond this node in the current tester.</p>
              {/if}
            </div>
          {:else}
            <p class="ended-message">This player’s branch has ended.</p>
          {/if}
        </article>
      {/each}
    </div>

    <div class="developer-inspection-grid">
      <section class="state-inspector">
        <header>
          <h2>Current state</h2>
          <span>Isolated from the real cartridge session</span>
        </header>

        <div class="state-columns">
          {#each playerIds as playerId}
            <article>
              <h3>{playerId.toUpperCase()} · {campaign.players[playerId].name}</h3>
              <details>
                <summary>Stats</summary>
                <pre>{formatState(campaign.players[playerId].stats)}</pre>
              </details>
              <details>
                <summary>Inventory</summary>
                <pre>{formatState(campaign.players[playerId].inventory)}</pre>
              </details>
              <details>
                <summary>Relationships</summary>
                <pre>{formatState(campaign.players[playerId].relationships)}</pre>
              </details>
              <details>
                <summary>Inputs</summary>
                <pre>{formatState(campaign.inputs[playerId])}</pre>
              </details>
            </article>
          {/each}
        </div>

        <details class="shared-state">
          <summary>Shared flags, checkpoints and decisions</summary>
          <pre>{formatState({
            flags: campaign.flags,
            checkpoints: campaign.checkpoints,
            decisions: campaign.decisions,
            audioAndEffects: {
              appliedCompanions: campaign.appliedCompanions,
              activeMinigame: campaign.activeMinigame
            }
          })}</pre>
        </details>

        <div class="state-editor">
          <h3>Edit temporary state</h3>
          <label>
            <span>Field</span>
            <select bind:value={stateScope}>
              <option value="flag">Story flag</option>
              <option value="stat">Player stat</option>
              <option value="relationship">Relationship</option>
              <option value="inventory">Inventory, comma separated</option>
              <option value="input">Saved input</option>
              <option value="name">Player name</option>
            </select>
          </label>
          {#if stateScope !== 'flag'}
            <label>
              <span>Player</span>
              <select bind:value={statePlayerId}>
                {#each playerIds as playerId}
                  <option value={playerId}>{playerLabel(playerId)}</option>
                {/each}
              </select>
            </label>
          {/if}
          {#if stateScope !== 'inventory' && stateScope !== 'name'}
            <label>
              <span>ID / key</span>
              <input bind:value={stateKey}>
            </label>
          {/if}
          <label>
            <span>Value</span>
            <input bind:value={stateValue}>
          </label>
          <button type="button" on:click={updateTestState}>Apply test value</button>
        </div>
      </section>

      <section class="event-log">
        <header>
          <h2>Event log</h2>
          <span>{events.length} events</span>
        </header>
        <div>
          {#each [...events].reverse() as event (event.id)}
            <article>
              <time>{new Date(event.createdAt).toLocaleTimeString()}</time>
              <strong>{event.type}</strong>
              <p>{event.message}</p>
              <small>
                P1 {event.scenes.p1}
                {campaign.sessionMode === 'multiplayer' ? ` · P2 ${event.scenes.p2}` : ''}
              </small>
            </article>
          {/each}
        </div>
      </section>
    </div>
  {:else}
    <div class="developer-loading">
      Creating isolated {mode === 'singleplayer' ? 'single-player terminal' : 'multiplayer terminals'}…
    </div>
  {/if}
</section>

{#if jumpOpen && campaign && story}
  <div class="developer-modal-backdrop" role="presentation" on:click|self={() => jumpOpen = false}>
    <section class="jump-modal" role="dialog" aria-modal="true" aria-labelledby="jump-title">
      <header>
        <div>
          <p>PREREQUISITE-AWARE NAVIGATION</p>
          <h2 id="jump-title">
            {mode === 'singleplayer' ? 'Jump the test player' : 'Jump both test players'}
          </h2>
        </div>
        <button type="button" aria-label="Close jump dialog" on:click={() => jumpOpen = false}>×</button>
      </header>

      <div class="jump-targets">
        {#each playerIds as playerId}
          <label>
            <span>{playerId === 'p1' ? 'Player 1 destination' : 'Player 2 destination'}</span>
            <select bind:value={jumpTargets[playerId]} on:change={() => jumpPlan = null}>
              {#each eligibleJumpNodes(playerId) as node}
                <option value={node.id}>{node.id} · {node.type}</option>
              {/each}
            </select>
          </label>
        {/each}
      </div>

      <button class="preview-jump" type="button" on:click={previewJump}>Check prerequisites</button>

      {#if jumpPlan}
        {#if jumpPlan.blockingIssues.length > 0}
          <div class="jump-blockers">
            <strong>This jump would break synchronization</strong>
            {#each jumpPlan.blockingIssues as issue}
              <p>{issue}</p>
            {/each}
          </div>
        {/if}

        <div class="jump-requirements">
          <h3>Path setup</h3>
          {#if jumpPlan.requirements.length === 0}
            <p>No earlier decisions or state changes are required.</p>
          {:else}
            {#each jumpPlan.requirements as requirement}
              <article class:missing={requirement.missing}>
                <span>{requirement.kind}</span>
                <p>{requirement.description}</p>
                <strong>{requirement.missing ? 'MISSING' : 'READY'}</strong>
              </article>
            {/each}
          {/if}
        </div>

        <label class="apply-requirements">
          <input type="checkbox" bind:checked={applyJumpRequirements}>
          <span>Apply missing decisions, flags, stats, relationships, dice outcomes and checkpoints to the test state</span>
        </label>

        <button
          class="perform-jump"
          type="button"
          disabled={!jumpPlan.ok}
          on:click={performJump}
        >Jump to selected nodes</button>
      {/if}
    </section>
  </div>
{/if}

<style lang="scss">
  .developer-shell {
    width: 100%;
    min-width: 0;
    min-height: 100%;
    box-sizing: border-box;
    background: #050912;
    border: 1px solid #7f5cff;
    color: #e9f1ff;
    display: grid;
    gap: 1rem;
    align-content: start;
    padding: 1rem;
  }

  .developer-toolbar,
  .developer-actions,
  .developer-terminal > header,
  .state-inspector > header,
  .event-log > header,
  .jump-modal > header {
    align-items: center;
    display: flex;
    gap: 0.75rem;
    justify-content: space-between;
  }

  .developer-toolbar {
    position: sticky;
    z-index: 5;
    top: 0;
    padding: 0.85rem 0;
    background: #050912f5;
    border-bottom: 1px solid #493b79;

    h1,
    p {
      margin: 0;
    }

    p {
      color: #bba8ff;
      font-size: 0.72rem;
      letter-spacing: 0.14em;
    }

    span {
      display: block;
      margin-top: 0.35rem;
      color: #8292aa;
      font-size: 0.72rem;
    }
  }

  button,
  input,
  select,
  textarea {
    font: inherit;
  }

  button {
    background: #151c31;
    border: 1px solid #6755a9;
    color: #f1edff;
    padding: 0.62rem 0.8rem;
  }

  button:disabled {
    cursor: not-allowed;
    opacity: 0.45;
  }

  .developer-error {
    background: #411922;
    border: 1px solid #ff6878;
    margin: 0;
    padding: 0.75rem;
  }

  .developer-terminals,
  .developer-inspection-grid,
  .state-columns,
  .jump-targets {
    display: grid;
    gap: 1rem;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .developer-shell.single-player {
    .developer-terminals,
    .state-columns,
    .jump-targets {
      grid-template-columns: minmax(0, 1fr);
    }

    .developer-terminal {
      max-width: 960px;
    }
  }

  .developer-terminal {
    --developer-accent: #236da3;
    --developer-effect-color: #39ff88;
    --developer-effect-duration: 0.7s;

    position: relative;
    min-width: 0;
    background: #071523;
    border: 2px solid var(--developer-accent);
    box-shadow: inset 0 0 2rem #06345266;
    overflow: hidden;

    display: grid;
    grid-template-rows: auto auto minmax(12rem, auto) auto;

    &.developer-terminal--p2 {
      --developer-accent: #a556d3;

      box-shadow: inset 0 0 2rem #5b1d7666;

      > header {
        background: #281337;

        span {
          color: #e3a7ff;
        }
      }

      .developer-node-controls {
        > p {
          color: #e3a7ff;
        }
      }
    }

    &.developer-terminal--shake {
      animation: developer-terminal-shake var(--developer-effect-duration) cubic-bezier(0.36, 0.07, 0.19, 0.97) both;
    }

    &.developer-terminal--blink {
      animation: developer-terminal-blink var(--developer-effect-duration) steps(2, end) both;
    }

    &.developer-terminal--spin {
      animation: developer-terminal-spin var(--developer-effect-duration) linear both;
    }

    &.developer-terminal--glow {
      box-shadow:
        0 0 2.5rem color-mix(in srgb, var(--developer-effect-color) 65%, transparent),
        inset 0 0 2rem color-mix(in srgb, var(--developer-effect-color) 35%, transparent);
    }

    &.developer-terminal--demo {
      grid-template-rows: auto auto minmax(32rem, 68vh) auto;

      .developer-scene {
        min-height: 32rem;
        max-height: 68vh;
        padding: 1.2rem;
      }

      .developer-node-controls {
        min-height: 4.5rem;

        button {
          text-align: center;
        }
      }
    }

    > header {
      background: #0b2237;
      border-bottom: 1px solid var(--developer-accent);
      padding: 0.7rem;

      > div {
        display: grid;
        gap: 0.2rem;
      }

      span {
        color: #51c8ff;
        font-weight: 900;
      }

      code {
        max-width: 50%;
        color: #839db4;
        font-size: 0.67rem;
        overflow-wrap: anywhere;
        text-align: right;
      }
    }
  }

  .developer-terminal-options {
    padding: 0.7rem;
    background: #050b14;
    border-bottom: 1px solid color-mix(in srgb, var(--developer-accent) 55%, transparent);

    display: grid;
    gap: 0.55rem;
    grid-template-columns: repeat(2, minmax(0, 1fr));

    label {
      min-width: 0;
      padding: 0.5rem 0.6rem;
      background: #0a1220;
      border: 1px solid #2b3a53;
      cursor: pointer;

      display: flex;
      align-items: center;
      gap: 0.45rem;
    }

    input {
      width: auto;
      margin: 0;
    }

    span {
      font-size: 0.7rem;
    }

    .demo-mode-toggle {
      grid-column: 1 / -1;
      color: #f4efff;
      background: #261a43;
      border-color: #8062dd;
      font-weight: 900;
    }

    .demo-mode-description {
      grid-column: 1 / -1;
      margin: 0;
      color: #95abc2;
      font-size: 0.68rem;
      line-height: 1.45;
    }
  }

  .developer-scene,
  .developer-node-controls,
  .ended-message {
    padding: 1rem;
  }

  .developer-scene {
    position: relative;
    min-width: 0;
    min-height: 12rem;
    max-height: 32rem;
    overflow-y: auto;

    small {
      color: #52d2ff;
    }

    h2 {
      color: #77dcff;
      margin-bottom: 0.35rem;
    }

    p {
      line-height: 1.6;
      white-space: pre-wrap;
    }

    &.developer-scene--background {
      background-position: center;
      background-repeat: no-repeat;
      background-size: cover;
    }
  }

  .developer-terminal-history {
    display: grid;
    gap: 1rem;
    margin-bottom: 1.2rem;

    > article {
      padding-bottom: 1rem;
      border-bottom: 1px dashed color-mix(in srgb, var(--developer-accent) 50%, transparent);

      display: grid;
      gap: 0.75rem;

      strong {
        color: #7ddcff;
      }

      p {
        margin: 0.3rem 0;
      }

      small {
        color: #60758b;
        font-size: 0.62rem;
      }
    }
  }

  .history-copy--portrait {
    display: grid;
    gap: 0.8rem;
    grid-template-columns: 5.5rem minmax(0, 1fr);
  }

  .developer-history-portrait {
    width: 5.5rem;
    height: 6.5rem;
    background: #02060d;
    border: 1px solid var(--developer-accent);
    object-fit: cover;
  }

  .developer-history-scene-image {
    display: block;
    width: 100%;
    max-height: 24rem;
    background: #02060d;
    border: 1px solid var(--developer-accent);
    object-fit: contain;
  }

  .developer-current-scene-text {
    margin-bottom: 0;
  }

  .developer-timer {
    margin: 0;
    color: #ffd65a;
    font-weight: 900;
    letter-spacing: 0.08em;
    text-align: center;
  }

  .developer-minigame-results {
    padding: 0.8rem;
    background: #150d25;
    border: 1px solid #8158c7;

    display: grid;
    gap: 0.6rem;

    strong {
      color: #e4c9ff;
      text-transform: uppercase;
    }

    span {
      color: #a99ab9;
      font-size: 0.7rem;
      line-height: 1.5;
    }
  }

  .developer-speaker-portrait,
  .developer-scene-image {
    display: block;
    max-width: 100%;
    margin: 0.8rem auto;
    border: 1px solid var(--developer-accent);
    object-fit: contain;
  }

  .developer-speaker-portrait {
    width: min(11rem, 45%);
    max-height: 13rem;
    margin-left: 0;
    background: #02060d;
  }

  .developer-scene-image {
    width: 100%;
    max-height: 24rem;
    background: #02060d;
  }

  .scene-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;

    small {
      padding: 0.25rem 0.4rem;
      background: #0a2a3f;
      border: 1px solid #245b7a;
    }

    .shared-badge {
      color: #ffe08a;
      background: #31270e;
      border-color: #7b6422;
    }

    .companion-badge {
      color: #ffb8ec;
      background: #35132e;
      border-color: #8c3c78;
    }
  }

  .developer-scan-line {
    position: absolute;
    z-index: 2;
    inset: 0 auto 0 -12%;
    width: 10%;
    pointer-events: none;
    background: linear-gradient(90deg, transparent, var(--developer-effect-color), transparent);
    filter: blur(2px);
    opacity: 0.75;
    animation: developer-terminal-scan var(--developer-effect-duration) linear var(--developer-scan-iterations);
  }

  .developer-node-controls {
    padding-top: 0.85rem;
    border-top: 1px solid #234764;

    display: grid;
    gap: 0.65rem;

    > p {
      margin: 0;
      color: #51c8ff;
      font-size: 0.68rem;
      font-weight: 900;
      letter-spacing: 0.1em;
      text-transform: uppercase;
    }

    button {
      width: 100%;
      min-height: 44px;
      border-color: var(--developer-accent);
      text-align: left;
    }

    input,
    textarea {
      background: #030b13;
      border: 1px solid #28678f;
      color: #eefaff;
      padding: 0.65rem;
      width: 100%;
    }
  }

  .developer-inspection-grid {
    min-width: 0;
    grid-template-columns: minmax(0, 1.7fr) minmax(17rem, 0.7fr);
  }

  .state-inspector,
  .event-log {
    background: #090f1d;
    border: 1px solid #3a4160;
    padding: 1rem;
  }

  .state-columns article,
  .shared-state,
  .state-editor {
    background: #050a13;
    border: 1px solid #26344b;
    padding: 0.75rem;
  }

  details {
    margin-top: 0.55rem;
  }

  summary {
    color: #a99bff;
    cursor: pointer;
  }

  pre {
    color: #86dcff;
    font-size: 0.72rem;
    max-height: 14rem;
    overflow: auto;
    white-space: pre-wrap;
  }

  .shared-state,
  .state-editor {
    margin-top: 1rem;
  }

  .state-editor {
    display: grid;
    gap: 0.7rem;
    grid-template-columns: repeat(2, minmax(0, 1fr));

    h3 {
      grid-column: 1 / -1;
      margin: 0;
    }

    label {
      display: grid;
      gap: 0.35rem;
    }

    input,
    select {
      background: #080f1d;
      border: 1px solid #3d4e68;
      color: #edf6ff;
      padding: 0.6rem;
    }
  }

  .event-log > div {
    display: grid;
    gap: 0.55rem;
    max-height: 42rem;
    overflow-y: auto;
  }

  .event-log article {
    border-left: 3px solid #725eff;
    padding: 0.6rem 0.7rem;

    p {
      margin: 0.25rem 0;
    }

    time,
    small {
      color: #8193aa;
      font-size: 0.68rem;
    }
  }

  .developer-modal-backdrop {
    align-items: center;
    background: #02040bd9;
    display: flex;
    inset: 0;
    justify-content: center;
    padding: 1rem;
    position: fixed;
    z-index: 140;
  }

  .jump-modal {
    background: #080f1d;
    border: 1px solid #8b70ff;
    box-shadow: 0 0 3rem #3d24a966;
    color: #edf2ff;
    display: grid;
    gap: 1rem;
    max-height: min(90vh, 60rem);
    max-width: 62rem;
    overflow-y: auto;
    padding: 1rem;
    width: 100%;

    h2,
    p {
      margin: 0;
    }

    label {
      display: grid;
      gap: 0.4rem;
    }

    select {
      background: #050a13;
      border: 1px solid #455577;
      color: #eff6ff;
      padding: 0.7rem;
    }
  }

  .jump-blockers {
    background: #3c1721;
    border: 1px solid #ff6878;
    padding: 0.8rem;
  }

  .jump-requirements {
    display: grid;
    gap: 0.55rem;

    article {
      align-items: center;
      border: 1px solid #314059;
      display: grid;
      gap: 0.7rem;
      grid-template-columns: 6rem 1fr auto;
      padding: 0.65rem;

      &.missing {
        border-color: #d99b3d;
      }

      span,
      strong {
        color: #c0adff;
        font-size: 0.7rem;
        text-transform: uppercase;
      }
    }
  }

  .perform-jump,
  .preview-jump {
    background: #765cff;
    border-color: #b6a8ff;
    font-weight: 800;
  }

  .apply-requirements {
    align-items: start;
    display: flex !important;
    gap: 0.55rem;
  }

  @keyframes developer-terminal-shake {
    0%,
    100% {
      transform: translate3d(0, 0, 0);
    }

    25% {
      transform: translate3d(-5px, 2px, 0);
    }

    50% {
      transform: translate3d(5px, -2px, 0);
    }

    75% {
      transform: translate3d(-3px, -1px, 0);
    }
  }

  @keyframes developer-terminal-blink {
    0%,
    100% {
      opacity: 1;
    }

    50% {
      opacity: 0.18;
    }
  }

  @keyframes developer-terminal-spin {
    from {
      transform: rotate(0);
    }

    to {
      transform: rotate(1turn);
    }
  }

  @keyframes developer-terminal-glow {
    from {
      box-shadow:
        0 0 1rem color-mix(in srgb, var(--developer-effect-color) 35%, transparent),
        inset 0 0 1rem color-mix(in srgb, var(--developer-effect-color) 20%, transparent);
    }

    to {
      box-shadow:
        0 0 3rem color-mix(in srgb, var(--developer-effect-color) 75%, transparent),
        inset 0 0 2.5rem color-mix(in srgb, var(--developer-effect-color) 45%, transparent);
    }
  }

  @keyframes developer-terminal-scan {
    from {
      transform: translateX(0);
    }

    to {
      transform: translateX(1120%);
    }
  }

  @media (max-width: 900px) {
    .developer-terminals,
    .developer-inspection-grid,
    .state-columns,
    .jump-targets,
    .state-editor {
      grid-template-columns: 1fr;
    }

    .developer-toolbar {
      align-items: stretch;
      display: grid;
    }

    .developer-actions {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (max-width: 560px) {
    .developer-actions {
      grid-template-columns: 1fr;
    }

    .developer-terminal > header,
    .state-inspector > header,
    .event-log > header,
    .jump-modal > header {
      align-items: start;
      display: grid;
    }

    .developer-terminal > header code {
      max-width: 100%;
      text-align: left;
    }

    .developer-terminal-options {
      grid-template-columns: 1fr;

      .demo-mode-toggle {
        grid-column: auto;
      }
    }
  }
</style>
