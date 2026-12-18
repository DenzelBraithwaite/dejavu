<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import { fade } from 'svelte/transition';
  import {
    richTypewriter,
    typewriterProfiles,
    type TypewriterSegment
  } from '../actions/typewriter';
  import {
    applySceneAudio,
    pauseStoryAudio,
    retryBlockedAudioPlayback,
    resumeStoryAudio,
    stopMusic,
    stopSounds,
    storyAudioBlocked,
    unlockAudioPlayback
  } from '../audio/audioManager';
  import { socket } from '../socket';
  import {
    campaignState,
    type CampaignPlayer,
    type VoteResolution
  } from '../stores/campaign';
  import { editorHandoff, libraryState } from '../stores/library';
  import type { StoryNode, StorySummary } from '../stores/library';
  import location from '../stores/location';
  import { sessionState, type PlayerId } from '../stores/session';
  import { storyPreferences } from '../stores/storyPreferences';
  import { storyMinigameView } from '../stores/minigameSessions';
  import { interpolateSceneText } from '../story/sceneTypes.js';
  import { createRichTextSegments, richTextSegmentStyle } from '../story/richText';
  import DeveloperPlaytest from './DeveloperPlaytest.svelte';
  import DiceTerminal from './DiceTerminal.svelte';

  let terminalScreenElement: HTMLElement;
  let inputValue = '';
  let errorMessage = '';
  let typingComplete = false;
  let submittedSceneId = '';
  let now = Date.now();
  let serverClockOffsetMs = 0;
  let clock: number;
  let textValues: Record<string, string | number> = {};
  let lastScrollKey = '';
  let lastAudioSceneKey = '';
  let lastAudioCampaignId = '';
  let diceTerminalOpen = false;
  let scenePresentation: Pick<StoryNode, 'background' | 'backgroundTheme'> = {};
  let sceneAudioCues: StoryNode[] = [];
  let shakeEffect: StoryNode | undefined;
  let blinkEffect: StoryNode | undefined;
  let mirrorEffect: StoryNode | undefined;
  let spinEffect: StoryNode | undefined;
  let glowEffect: StoryNode | undefined;
  let scanEffect: StoryNode | undefined;
  let terminalColorEffect: StoryNode | undefined;
  let terminalAnimations = '';
  let outerGlowAnimation = '';
  let innerGlowActive = false;
  let terminalAccent = '';
  let sceneSpeaker = '';
  let sceneTextSegments: TypewriterSegment[] = [];
  let scenePortrait = '';
  let scenePortraitAlt = '';
  let scenePortraitPosition = { x: 50, y: 50 };
  let hoveredButtonId = '';
  let storyAudioVisible = false;
  let lastStoryAudioVisible = false;
  let lastStoryEnded = false;
  let lastDiceSceneKey = '';
  let lastTimedImageSceneKey = '';
  let lastClearTerminalSceneKey = '';
  let diceRollerId: 'p1' | 'p2' | null = null;
  let diceSpectator = false;
  let dicePlayer: CampaignPlayer | null = null;
  let voteResolution: VoteResolution | null = null;
  let voteResolutionIsFinal = false;
  let voteHighlightedChoiceId = '';
  let voteResolutionChoiceLabel = '';
  let cartridgeSelectionInFlight = false;
  let partnerConnectionId: PlayerId = 'p2';
  let multiplayerAudioReady = false;
  let developerModeOpen = false;
  let developerStoryId: string | null = null;
  let developerStoryMode: 'singleplayer' | 'multiplayer' | null = null;
  let openDeveloperStoryId: string | null = null;
  let openDeveloperStoryMode: 'singleplayer' | 'multiplayer' | null = null;
  let localStoryId: string | null = null;
  let localStoryMode: 'singleplayer' | 'multiplayer' | null = null;
  let selectedDeveloperStory: StorySummary | undefined;
  let resetConfirmationOpen = false;
  let pendingConfirmationButton: HTMLButtonElement | null = null;

  $: connectionPlayerId = $sessionState.playerId;
  $: playerId = $libraryState.activeStoryMode === 'multiplayer'
    ? (Object.entries($libraryState.seatClaims).find(
        ([, ownerId]) => ownerId === connectionPlayerId
      )?.[0] as 'p1' | 'p2' | undefined) ?? connectionPlayerId
    : connectionPlayerId;
  $: sceneId = playerId && $campaignState
    ? $campaignState.currentScene[playerId]
    : '';
  $: diceSceneKey = `${$campaignState?.campaignId ?? ''}:${sceneId}`;
  $: scene = sceneId
    ? $campaignState?.story?.nodes.find((candidate) => candidate.id === sceneId)
    : undefined;
  $: editableNodeId = scene?.id
    ?? (playerId ? $campaignState?.lastScene?.[playerId] : '')
    ?? '';
  $: sceneCharacter = scene?.characterId
    ? $campaignState?.characters.find(
        (character) => character.id === scene?.characterId
      )
    : undefined;
  $: sceneSpeaker = sceneCharacter?.name ?? scene?.speaker ?? '';
  $: scenePortrait = sceneCharacter?.images?.[scene?.expression ?? 'normal']
    ?? scene?.portrait
    ?? '';
  $: scenePortraitAlt = sceneCharacter
    ? `${sceneCharacter.name}, ${scene?.expression ?? 'normal'} expression`
    : scene?.portraitAlt ?? '';
  $: scenePortraitPosition = sceneCharacter?.imagePositions?.[scene?.expression ?? 'normal']
    ?? scene?.portraitPosition
    ?? { x: 50, y: 50 };
  $: companionNodes = sceneId && playerId
    ? $campaignState?.story?.nodes.filter((candidate) => (
        candidate.attachedTo === sceneId
        && (
          candidate.audience === 'both'
          || candidate.audience === playerId
          || ($campaignState?.sessionMode === 'singleplayer'
            && candidate.audience === 'p1')
        )
      )) ?? []
    : [];
  // Presentation companions remain client-only because they never alter story state.
  $: shakeEffect = companionNodes.find(
    (candidate) => candidate.type === 'screen-effect'
      && candidate.screenEffect === 'shake'
  );
  $: blinkEffect = companionNodes.find(
    (candidate) => candidate.type === 'screen-effect'
      && candidate.screenEffect === 'blink'
  );
  $: mirrorEffect = companionNodes.find(
    (candidate) => candidate.type === 'screen-effect'
      && candidate.screenEffect === 'mirror'
  );
  $: spinEffect = companionNodes.find(
    (candidate) => candidate.type === 'screen-effect'
      && candidate.screenEffect === 'spin'
  );
  $: glowEffect = companionNodes.find(
    (candidate) => candidate.type === 'screen-effect'
      && candidate.screenEffect === 'glow'
  );
  $: scanEffect = companionNodes.find(
    (candidate) => candidate.type === 'screen-effect'
      && candidate.screenEffect === 'scan'
  );
  $: terminalColorEffect = companionNodes.find(
    (candidate) => candidate.type === 'screen-effect'
      && candidate.screenEffect === 'color'
  );
  $: screenShakeActive = Boolean(shakeEffect);
  $: terminalBlinkActive = Boolean(blinkEffect);
  $: innerGlowActive = Boolean(
    glowEffect && ['inner', 'both'].includes(glowEffect.glowTarget ?? 'inner')
  );
  $: terminalAnimations = createTerminalAnimations(
    shakeEffect,
    blinkEffect,
    spinEffect,
    innerGlowActive ? glowEffect : undefined
  );
  $: outerGlowAnimation = glowEffect
    && ['outer', 'both'].includes(glowEffect.glowTarget ?? 'inner')
    ? `terminal-outer-glow ${effectDuration(glowEffect, 1.4)}s ease-in-out ${effectIterations(glowEffect)} alternate`
    : '';
  $: terminalTheme = scenePresentation.backgroundTheme ?? 'blue';
  $: terminalAccent = terminalColorEffect?.effectColor ?? '';
  $: {
    scenePresentation = {
      background: scene?.background,
      backgroundTheme: scene?.backgroundTheme
    };

    for (const companion of companionNodes) {
      if (companion.background !== undefined) {
        scenePresentation.background = companion.background;
      }

      if (companion.backgroundTheme !== undefined) {
        scenePresentation.backgroundTheme = companion.backgroundTheme;
      }
    }
  }
  $: sceneAudioCues = [scene, ...companionNodes]
    .filter((candidate): candidate is StoryNode => Boolean(candidate));

  $: player = playerId && $campaignState
    ? $campaignState.players[playerId]
    : null;
  $: diceRollerId = scene?.type === 'dice-check'
    && scene.spectatorRoll
    && $campaignState?.sessionMode === 'multiplayer'
    && ['p1', 'p2'].includes(scene.audience ?? '')
    ? scene.audience as 'p1' | 'p2'
    : playerId ?? null;
  $: diceSpectator = Boolean(
    scene?.type === 'dice-check'
      && scene.spectatorRoll
      && $campaignState?.sessionMode === 'multiplayer'
      && playerId
      && diceRollerId
      && playerId !== diceRollerId
  );
  $: dicePlayer = diceRollerId && $campaignState
    ? $campaignState.players[diceRollerId]
    : null;
  $: terminalEntries = playerId && $campaignState
    ? $campaignState.terminalOutput[playerId]
    : [];
  $: pendingDice = diceRollerId && $campaignState
    ? $campaignState.pendingDice[diceRollerId]
    : undefined;
  $: storyEnded = Boolean(
    playerId && $campaignState?.endedPlayers?.includes(playerId)
  );
  $: if (storyEnded !== lastStoryEnded) {
    lastStoryEnded = storyEnded;

    if (storyEnded) {
      stopMusic();
      stopSounds();
    }
  }
  $: {
    textValues = {};

    if ($campaignState) {
      textValues = {
        PLAYER_1: $campaignState.players.p1.name,
        PLAYER_2: $campaignState.players.p2.name,
        PLAYER_NAME: player?.name ?? '',
        ...Object.fromEntries(
          Object.entries($campaignState.inputs?.[playerId ?? 'p1'] ?? {})
            .flatMap(([key, value]) => [
              [key, value],
              [`INPUT_${key}`, value]
            ])
        )
      };
    }
  }
  $: sceneTextSegments = formattedTextSegments(
    scene?.text ?? scene?.prompt ?? '',
    scene?.text ? scene.textFormats : scene?.promptFormats
  );
  $: conversation = scene?.type === 'conversation' && $campaignState
    ? $campaignState.conversations[scene.id]
    : null;
  $: vote = scene?.type === 'vote' && $campaignState
    ? $campaignState.votes[scene.id]
    : null;
  $: voteResolution = scene?.type === 'vote' && $campaignState
    ? $campaignState.voteResolutions?.[scene.id] ?? null
    : null;
  $: voteResolutionIsFinal = Boolean(
    voteResolution
      && (!voteResolution.disagreed
        || now - serverClockOffsetMs >= voteResolution.revealAt)
  );
  $: voteHighlightedChoiceId = voteResolution
    ? voteResolutionIsFinal
      ? voteResolution.selectedChoiceId
      : voteAnimationChoiceId(scene, voteResolution, now - serverClockOffsetMs)
    : '';
  $: voteResolutionChoiceLabel = scene?.choices?.find(
    (choice) => choice.id === voteResolution?.selectedChoiceId
  )?.label ?? '';
  $: remainingMs = playerId && $campaignState?.deadlines[playerId]
    ? Math.max(
      0,
      $campaignState.deadlines[playerId] - (now - serverClockOffsetMs)
    )
    : 0;
  $: remainingSeconds = Math.ceil(remainingMs / 1000);
  $: {
    const timedImageSceneKey = scene?.type === 'image' && scene.timed
      ? `${$campaignState?.campaignId ?? ''}:${scene.id}`
      : '';

    if (timedImageSceneKey && timedImageSceneKey !== lastTimedImageSceneKey) {
      lastTimedImageSceneKey = timedImageSceneKey;
      sendAction({
        type: 'start-timer',
        sceneId: scene?.id ?? ''
      });
    } else if (!timedImageSceneKey) {
      lastTimedImageSceneKey = '';
    }
  }
  $: serverClockOffsetMs = $campaignState?.serverTime
    ? Date.now() - $campaignState.serverTime
    : 0;
  $: localStoryId = connectionPlayerId
    ? $libraryState.selections[connectionPlayerId]
    : null;
  $: localStoryMode = connectionPlayerId
    ? $libraryState.selectionModes[connectionPlayerId]
    : null;
  $: selectedDeveloperStory = localStoryId
    ? $libraryState.stories.find((storySummary) => storySummary.id === localStoryId)
    : undefined;
  $: developerStoryId = selectedDeveloperStory
    && localStoryMode
    && selectedDeveloperStory.playModes[localStoryMode]
    ? selectedDeveloperStory.id
    : null;
  $: developerStoryMode = developerStoryId ? localStoryMode : null;
  $: if (developerModeOpen
    && (
      developerStoryId !== openDeveloperStoryId
      || developerStoryMode !== openDeveloperStoryMode
    )) {
    closeDeveloperModeAfterCartridgeChange();
  }
  $: partnerStoryId = connectionPlayerId
    ? $libraryState.selections[connectionPlayerId === 'p1' ? 'p2' : 'p1']
    : null;
  $: partnerConnectionId = connectionPlayerId === 'p1' ? 'p2' : 'p1';
  $: partnerSelectionMode = $libraryState.selectionModes[partnerConnectionId];
  $: partnerOffersMultiplayerCartridge = !localStoryId
    && Boolean(partnerStoryId)
    && partnerSelectionMode === 'multiplayer';
  $: localStoryTitle = getStoryTitle(localStoryId);
  $: partnerStoryTitle = getStoryTitle(partnerStoryId);
  $: soloSpectator = $libraryState.activeStoryMode === 'singleplayer'
    && Boolean(connectionPlayerId)
    && Boolean($libraryState.activeSoloPlayerId)
    && $libraryState.activeSoloPlayerId !== connectionPlayerId;
  $: scrollKey = `${sceneId}:${terminalEntries.length}:${conversation?.messages.length ?? 0}`;
  $: audioCampaignId = $campaignState?.campaignId ?? '';
  $: multiplayerAudioReady = $campaignState?.sessionMode !== 'multiplayer'
    || Boolean(
      $sessionState.bothPlayersConnected
      && $libraryState.seatClaims.p1
      && $libraryState.seatClaims.p2
      && $libraryState.activeStoryId === $campaignState?.story?.id
    );
  $: storyAudioVisible = (
    ['terminal', 'settings'].includes($location)
    || $storyMinigameView
  ) && multiplayerAudioReady;

  $: if (storyAudioVisible !== lastStoryAudioVisible) {
    lastStoryAudioVisible = storyAudioVisible;

    if (storyAudioVisible) {
      resumeStoryAudio();
    } else {
      pauseStoryAudio();
    }
  }

  $: if (terminalScreenElement && scrollKey !== lastScrollKey) {
    lastScrollKey = scrollKey;
    void scrollTerminalToBottom();
  }

  $: if (audioCampaignId && audioCampaignId !== lastAudioCampaignId) {
    lastAudioCampaignId = audioCampaignId;
    stopMusic();
    stopSounds();
  }

  $: audioSceneKey = scene
    ? `${audioCampaignId}:${sceneId}:${sceneAudioCues.map(audioCueSignature).join('|')}`
    : '';

  $: if ($location === 'terminal'
    && multiplayerAudioReady
    && scene
    && audioSceneKey !== lastAudioSceneKey) {
    lastAudioSceneKey = audioSceneKey;
    applySceneAudio(sceneAudioCues);
  }

  $: if (sceneId && diceSceneKey !== lastDiceSceneKey) {
    clearPendingConfirmation();
    lastDiceSceneKey = diceSceneKey;
    typingComplete = false;
    inputValue = '';
    errorMessage = '';
    diceTerminalOpen = Boolean(
      scene?.type === 'dice-check'
        && scene.spectatorRoll
        && $campaignState?.sessionMode === 'multiplayer'
    );
  }

  $: if (!$storyPreferences.confirmDialogueMode && pendingConfirmationButton) {
    clearPendingConfirmation();
  }

  $: if (scene?.type === 'clear-terminal'
    && diceSceneKey !== lastClearTerminalSceneKey) {
    lastClearTerminalSceneKey = diceSceneKey;
    sendAction({
      type: 'continue-clear-terminal',
      sceneId: scene.id
    });
  }

  $: if (pendingDice) {
    diceTerminalOpen = true;
  }

  $: if (
    scene?.type === 'checkpoint'
    && scene.id !== submittedSceneId
  ) {
    submittedSceneId = scene.id;
    sendAction({
      type: 'arrive-checkpoint',
      sceneId: scene.id
    });
  }

  onMount(() => {
    clock = window.setInterval(() => {
      now = Date.now();
    }, 100);
  });

  onDestroy(() => {
    window.clearInterval(clock);
  });

  function sendAction(action: Record<string, unknown>): void {
    errorMessage = '';
    unlockAudioPlayback();

    socket.emit('campaign:action', action, (result: {
      ok: boolean;
      error?: string;
    }) => {
      if (!result.ok) {
        errorMessage = result.error ?? 'The action could not be completed.';
      }
    });
  }

  function audioCueSignature(cue: StoryNode): string {
    return [
      cue.id,
      cue.type,
      cue.music ?? '',
      cue.sound ?? '',
      cue.audioId ?? '',
      cue.audioLayer ?? '',
      cue.audioVolume ?? '',
      cue.audioLoop ?? '',
      cue.audioBoomerang ?? '',
      cue.fadeInSeconds ?? '',
      cue.fadeOutSeconds ?? '',
      cue.audioRangeMode ?? '',
      cue.audioStartSeconds ?? '',
      cue.audioStopSeconds ?? '',
      cue.stopMusic ?? '',
      (cue.stopMusicIds ?? []).join(','),
      (cue.stopMusicLayers ?? []).join(','),
      cue.stopSounds ?? ''
    ].join(':');
  }

  function formattedTextSegments(
    text: string,
    formats: StoryNode['textFormats'] = []
  ): TypewriterSegment[] {
    return createRichTextSegments(text, formats ?? []).map((segment) => ({
      ...segment,
      text: interpolateSceneText(segment.text, textValues)
    }));
  }

  function buttonHoverStyle(node: StoryNode): string {
    if (!node.hoverEffectsEnabled) {
      return '';
    }

    return [
      `--button-hover-background: ${node.hoverBackgroundColor ?? '#02fbfb'}`,
      `--button-hover-color: ${node.hoverTextColor ?? '#07111d'}`
    ].join('; ');
  }

  function showButtonHoverText(event: MouseEvent | FocusEvent): void {
    hoveredButtonId = (event.currentTarget as HTMLButtonElement).dataset.hoverId ?? '';
  }

  function hideButtonHoverText(): void {
    hoveredButtonId = '';
  }

  function buttonLabel(normalText: string, hoverId: string, hoverText = ''): string {
    if (!scene?.hoverEffectsEnabled || hoveredButtonId !== hoverId || !hoverText.trim()) {
      return normalText;
    }

    return hoverText.trim();
  }

  function createTerminalAnimations(
    activeShake: StoryNode | undefined,
    activeBlink: StoryNode | undefined,
    activeSpin: StoryNode | undefined,
    activeGlow: StoryNode | undefined
  ): string {
    const animations: string[] = [];

    if (activeShake) {
      animations.push(
        `terminal-shake ${effectDuration(activeShake, 0.6)}s cubic-bezier(0.36, 0.07, 0.19, 0.97) ${effectIterations(activeShake)} both`
      );
    }

    if (activeBlink) {
      animations.push(
        `terminal-blink ${effectDuration(activeBlink, 0.75)}s steps(2, end) ${effectIterations(activeBlink)} both`
      );
    }

    if (activeSpin) {
      animations.push(
        `terminal-spin ${effectDuration(activeSpin, 1.5)}s linear ${effectIterations(activeSpin)} both`
      );
    }

    if (activeGlow) {
      animations.push(
        `terminal-glow ${effectDuration(activeGlow, 1.4)}s ease-in-out ${effectIterations(activeGlow)} alternate`
      );
    }

    return animations.join(', ');
  }

  function effectDuration(effect: Partial<StoryNode>, fallback: number): number {
    const minimumDuration = effect.effectLoop ? 0.25 : 0.1;
    const configuredDuration = Number(effect.effectDurationSeconds ?? fallback);

    if (!Number.isFinite(configuredDuration)) {
      return fallback;
    }

    return Math.min(60, Math.max(minimumDuration, configuredDuration));
  }

  function effectIterations(effect: Partial<StoryNode>): string {
    const configuredIterations = Math.trunc(Number(effect.effectIterations ?? 1));

    return effect.effectLoop
      ? 'infinite'
      : String(Math.min(50, Math.max(1, configuredIterations || 1)));
  }

  function advance(): void {
    if (!scene) {
      return;
    }

    sendAction({
      type: 'advance',
      sceneId: scene.id
    });
  }

  function choose(choiceId: string): void {
    if (!scene) {
      return;
    }

    sendAction({
      type: scene.type === 'vote' ? 'vote' : 'choose',
      sceneId: scene.id,
      choiceId
    });
  }

  function choiceIsAvailable(choice: NonNullable<StoryNode['choices']>[number]): boolean {
    if (choice.disabled || !choice.condition || !player || !$campaignState) {
      return !choice.disabled && !choice.condition;
    }

    const condition = choice.condition;

    switch (condition.type) {
      case 'has-item':
        return player.inventory.includes(condition.key);
      case 'flag-equals':
        return $campaignState.flags[condition.key] === condition.value;
      case 'stat-at-least':
        return Number(player.stats[condition.key] ?? 0) >= Number(condition.value ?? 0);
      case 'relationship-at-least':
        return Number(player.relationships?.[condition.key] ?? 0) >= Number(condition.value ?? 0);
      case 'relationship-at-most':
        return Number(player.relationships?.[condition.key] ?? 0) <= Number(condition.value ?? 0);
      case 'decision-made':
        return $campaignState.decisions.some(
          (decision) => decision.playerId === playerId
            && `${decision.sceneId}:${decision.choiceId}` === condition.key
        );
      default:
        return false;
    }
  }

  function submitInput(): void {
    if (!scene) {
      return;
    }

    sendAction({
      type: 'submit-input',
      sceneId: scene.id,
      value: inputValue
    });
  }

  function sendMessage(): void {
    if (!scene) {
      return;
    }

    sendAction({
      type: 'send-message',
      sceneId: scene.id,
      value: inputValue
    });
    inputValue = '';
  }

  function rollDice(): void {
    if (!scene) {
      return;
    }

    sendAction({
      type: 'roll-dice',
      sceneId: scene.id
    });
  }

  function openDiceTerminal(): void {
    diceTerminalOpen = true;
  }

  function closeDiceTerminal(): void {
    if (!scene) {
      return;
    }

    sendAction({
      type: 'close-dice',
      sceneId: scene.id
    });
  }

  function completeTyping(): void {
    typingComplete = true;

    if ((scene?.type === 'timed-choice' || scene?.timed) && !remainingMs) {
      sendAction({
        type: 'start-timer',
        sceneId: scene.id
      });
    }
  }

  function voteAnimationChoiceId(
    voteScene: StoryNode | undefined,
    resolution: VoteResolution,
    synchronizedNow: number
  ): string {
    const choices = voteScene?.choices?.filter((choice) => !choice.disabled) ?? [];

    if (choices.length === 0) {
      return resolution.selectedChoiceId;
    }

    const elapsedMs = Math.max(0, synchronizedNow - resolution.startedAt);
    const choiceIndex = Math.floor(elapsedMs / 180) % choices.length;
    return choices[choiceIndex].id;
  }

  function launchMinigame(): void {
    if (!scene) {
      return;
    }

    sendAction({
      type: 'launch-minigame',
      sceneId: scene.id
    });
  }

  function resetStory(): void {
    errorMessage = '';
    unlockAudioPlayback();
    resumeStoryAudio();
    stopMusic();
    stopSounds();
    primeInitialSceneAudio();

    socket.emit('campaign:reset', (result: { ok: boolean; error?: string }) => {
      if (!result.ok) {
        errorMessage = result.error ?? 'The cartridge could not be reset.';
      }
    });
  }

  function requestStoryReset(): void {
    if ($campaignState?.sessionMode === 'multiplayer') {
      resetConfirmationOpen = true;
      return;
    }

    resetStory();
  }

  function confirmStoryReset(): void {
    resetConfirmationOpen = false;
    resetStory();
  }

  function handleDialogueConfirmation(event: MouseEvent): void {
    if (!$storyPreferences.confirmDialogueMode) {
      return;
    }

    const target = event.target as HTMLElement;
    const button = target.closest('button');

    if (!button || button.disabled) {
      return;
    }

    if (pendingConfirmationButton === button) {
      clearPendingConfirmation();
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    clearPendingConfirmation();
    pendingConfirmationButton = button;
    pendingConfirmationButton.classList.add('confirmation-pending');
  }

  function confirmStoryActions(node: HTMLElement): { destroy: () => void } {
    const handleClick = (event: MouseEvent): void => {
      handleDialogueConfirmation(event);
    };

    node.addEventListener('click', handleClick, true);

    return {
      destroy(): void {
        node.removeEventListener('click', handleClick, true);
      }
    };
  }

  function clearPendingConfirmation(): void {
    pendingConfirmationButton?.classList.remove('confirmation-pending');
    pendingConfirmationButton = null;
  }

  function primeInitialSceneAudio(): void {
    const story = $campaignState?.story;

    if (!story || !playerId) {
      return;
    }

    const initialSceneId = $campaignState?.sessionMode === 'singleplayer'
      ? story.singleplayerInitialSceneId
      : story.initialSceneIds[playerId];
    const initialScene = story.nodes.find((candidate) => candidate.id === initialSceneId);

    if (!initialScene) {
      return;
    }

    const initialAudioCues = [
      initialScene,
      ...story.nodes.filter((candidate) => candidate.attachedTo === initialScene.id)
    ];

    // The reset button is a genuine user gesture. Starting the known opening
    // cue here keeps Brave from classifying it as delayed autoplay.
    applySceneAudio(initialAudioCues);
  }

  function enableStoryAudio(): void {
    retryBlockedAudioPlayback();
  }

  function storySeatClaimedByOther(seat: PlayerId): boolean {
    const ownerId = $libraryState.seatClaims[seat];

    return Boolean(ownerId && ownerId !== connectionPlayerId);
  }

  function loadPartnerCartridge(seat: PlayerId): void {
    if (!partnerStoryId || cartridgeSelectionInFlight) {
      return;
    }

    errorMessage = '';
    cartridgeSelectionInFlight = true;
    unlockAudioPlayback();

    socket.emit('library:select-story', {
      storyId: partnerStoryId,
      mode: 'multiplayer',
      seat
    }, (result: { ok: boolean; error?: string }) => {
      cartridgeSelectionInFlight = false;

      if (!result.ok) {
        errorMessage = result.error ?? 'The partner cartridge could not be inserted.';
      }
    });
  }

  function handleInputKeydown(event: KeyboardEvent, submit: () => void): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      submit();
    }
  }

  async function scrollTerminalToBottom(): Promise<void> {
    await tick();

    if (!terminalScreenElement) {
      return;
    }

    terminalScreenElement.scrollTo({
      top: terminalScreenElement.scrollHeight,
      behavior: 'smooth'
    });
  }

  function getStoryTitle(storyId: string | null): string {
    if (!storyId) {
      return 'NONE';
    }

    return $libraryState.stories.find((story) => story.id === storyId)?.title
      ?? storyId;
  }

  function editCurrentNode(): void {
    if (!$libraryState.activeStoryId || !editableNodeId) {
      return;
    }

    editorHandoff.set({
      storyId: $libraryState.activeStoryId,
      nodeId: editableNodeId,
      map: $libraryState.activeStoryMode ?? 'multiplayer'
    });
    location.set('editor');
  }

  function openLogs(): void {
    location.set('journal');
  }

  function openDeveloperMode(): void {
    if (!developerStoryId || !developerStoryMode) {
      return;
    }

    pauseStoryAudio();
    openDeveloperStoryId = developerStoryId;
    openDeveloperStoryMode = developerStoryMode;
    developerModeOpen = true;
  }

  function closeDeveloperMode(): void {
    developerModeOpen = false;
    openDeveloperStoryId = null;
    openDeveloperStoryMode = null;
    resumeStoryAudio();
  }

  function closeDeveloperModeAfterCartridgeChange(): void {
    socket.emit('campaign:dev-stop');
    closeDeveloperMode();
  }
</script>

<div
  class="terminal-stage"
  class:hide={$location !== 'terminal'}
  class:developer-mode-active={developerModeOpen}
  transition:fade={{ duration: 300 }}
>
{#if developerModeOpen && openDeveloperStoryId && openDeveloperStoryMode}
  <DeveloperPlaytest
    storyId={openDeveloperStoryId}
    mode={openDeveloperStoryMode}
    on:close={closeDeveloperMode}
  />
{:else}
<section
  class="terminal terminal-theme-{terminalTheme}"
  class:terminal--outer-glow={Boolean(outerGlowAnimation)}
  style:--terminal-accent={terminalAccent || undefined}
  style:--outer-glow-color={glowEffect?.effectColor ?? '#39ff88'}
  style:animation={outerGlowAnimation || undefined}
  aria-label="Story terminal"
>
  <header class="terminal-header">
    <span>DEJAVU://CAMPAIGN</span>
    <div>
      <span>{playerId?.toUpperCase() ?? 'CONNECTING'}</span>
      <button type="button" disabled={!$libraryState.activeStoryId} on:click={openLogs}>LOGS</button>
      <button
        type="button"
        disabled={!developerStoryId || !developerStoryMode}
        on:click={openDeveloperMode}
      >DEV MODE</button>
      <button type="button" disabled={!$libraryState.activeStoryId || !editableNodeId} on:click={editCurrentNode}>EDIT NODE</button>
      <button type="button" disabled={!$libraryState.activeStoryId} on:click={requestStoryReset}>RESET STORY</button>
    </div>
  </header>

  <div
    class="terminal-screen"
    class:has-scene-background={Boolean(scenePresentation.background)}
    class:terminal-screen--shake={screenShakeActive}
    class:terminal-screen--blink={terminalBlinkActive}
    class:terminal-screen--mirror={Boolean(mirrorEffect)}
    class:terminal-screen--spin={Boolean(spinEffect)}
    class:terminal-screen--glow={innerGlowActive}
    class:terminal-screen--scan={Boolean(scanEffect)}
    data-scan-direction={scanEffect?.scanDirection ?? 'left-to-right'}
    style:animation={terminalAnimations || undefined}
    style:scale={mirrorEffect
      ? mirrorEffect.mirrorAxis === 'vertical'
        ? '1 -1'
        : mirrorEffect.mirrorAxis === 'both'
          ? '-1 -1'
          : '-1 1'
      : undefined}
    style:--spin-turn={spinEffect?.spinDirection === 'counterclockwise' ? '-1turn' : '1turn'}
    style:--glow-color={glowEffect?.effectColor ?? '#39ff88'}
    style:--scan-color={scanEffect?.effectColor ?? '#39ff88'}
    style:--scan-duration={`${effectDuration(scanEffect ?? {}, 1.5)}s`}
    style:--scan-iterations={scanEffect ? effectIterations(scanEffect) : '1'}
    style:background-image={scenePresentation.background
      ? `linear-gradient(#070b16dd, #070b16ee), url(${scenePresentation.background})`
      : undefined}
    bind:this={terminalScreenElement}
  >
    {#if $storyAudioBlocked}
      <div class="audio-unlock-notice" role="status">
        <div>
          <strong>Story audio is paused by the browser</strong>
          <span>Brave requires one direct confirmation before this cartridge can play sound.</span>
        </div>
        <button type="button" on:click={enableStoryAudio}>ENABLE AUDIO</button>
      </div>
    {/if}

    {#if !$libraryState.activeStoryId}
      <div class="cartridge-status" role="status">
        <p class="scene-id">STORY CARTRIDGE REQUIRED</p>
        <h1>Cartridge is offline</h1>

        {#if partnerOffersMultiplayerCartridge}
          <p>
            Your partner inserted <strong>{partnerStoryTitle}</strong>. Choose an
            available role to insert the same multiplayer cartridge.
          </p>
          <div class="cartridge-role-options">
            <button
              type="button"
              disabled={cartridgeSelectionInFlight || storySeatClaimedByOther('p1')}
              on:click={() => loadPartnerCartridge('p1')}
            >
              {storySeatClaimedByOther('p1') ? 'Player 1 · claimed' : 'Insert as Player 1'}
            </button>
            <button
              type="button"
              disabled={cartridgeSelectionInFlight || storySeatClaimedByOther('p2')}
              on:click={() => loadPartnerCartridge('p2')}
            >
              {storySeatClaimedByOther('p2') ? 'Player 2 · claimed' : 'Insert as Player 2'}
            </button>
          </div>
        {:else if !localStoryId}
          <p>Open Library and select a story cartridge to stage it.</p>
        {:else if !partnerStoryId}
          <p>
            You selected <strong>{localStoryTitle}</strong>. Waiting for the
            other player to select a story.
          </p>
        {:else}
          <p>The inserted cartridges do not match.</p>
          <dl>
            <div>
              <dt>YOUR CARTRIDGE</dt>
              <dd>{localStoryTitle}</dd>
            </div>
            <div>
              <dt>PARTNER CARTRIDGE</dt>
              <dd>{partnerStoryTitle}</dd>
            </div>
          </dl>
        {/if}

        {#if errorMessage}
          <p class="error-message" role="alert">{errorMessage}</p>
        {/if}

        <button type="button" on:click={() => location.set('library')}>
          Open Library
        </button>
      </div>
    {:else if soloSpectator}
      <div class="cartridge-status" role="status">
        <p class="scene-id">SOLO SESSION ACTIVE</p>
        <h1>Your partner is playing this cartridge solo</h1>
        <p>Select a solo cartridge from Library to take control, or choose the same multiplayer cartridge together.</p>
        <button type="button" on:click={() => location.set('library')}>Open Library</button>
      </div>
    {:else if storyEnded}
      <div class="cartridge-status" role="status">
        <p class="scene-id">END OF PATH</p>
        <h1>This story branch has ended</h1>
        <p>The cartridge had no next connection, so the terminal closed this path cleanly.</p>
      </div>
    {:else if !$campaignState || !scene}
      <p class="system-message">Synchronizing campaign state...</p>
    {:else}
      <div class="terminal-history" aria-label="Previous terminal output">
        {#each terminalEntries as entry}
          {#if entry.kind === 'image' && entry.src}
            <article class="terminal-history-entry terminal-history-entry--image">
              <figure
                class="scene-image-wrapper terminal-image-entry"
                style:border-color={entry.imageBorderColor ?? '#1472bf'}
              >
                <img
                  class="scene-image"
                  src={entry.src}
                  alt={entry.logText ?? entry.alt ?? ''}
                  style:object-position={`${entry.imagePositionX ?? 50}% ${entry.imagePositionY ?? 50}%`}
                >
              </figure>
              <div class:terminal-image-caption--portrait={Boolean(entry.portrait)}>
                {#if entry.portrait}
                  <img
                    class="history-portrait"
                    src={entry.portrait}
                    alt={entry.portraitAlt ?? ''}
                    style:object-position={`${entry.portraitPosition?.x ?? 50}% ${entry.portraitPosition?.y ?? 50}%`}
                  >
                {/if}
                <div>
                {#if entry.text}
                  {#if entry.speaker}
                    <p class="history-speaker">{interpolateSceneText(entry.speaker, textValues)}</p>
                  {/if}
                  <p class="history-text">
                    {#each formattedTextSegments(entry.text, entry.textFormats) as segment}
                      <span style={richTextSegmentStyle(segment)}>{segment.text}</span>
                    {/each}
                  </p>
                {/if}
                <p class="history-scene-id terminal-image-scene-id">{entry.sceneId}</p>
                </div>
              </div>
            </article>
          {:else}
            <article class="terminal-history-entry" class:terminal-history-entry--portrait={Boolean(entry.portrait)}>
              {#if entry.portrait}
                <img
                  class="history-portrait"
                  src={entry.portrait}
                  alt={entry.portraitAlt ?? ''}
                  style:object-position={`${entry.portraitPosition?.x ?? 50}% ${entry.portraitPosition?.y ?? 50}%`}
                >
              {/if}
              <div>
                <p class="history-scene-id">{entry.sceneId}</p>
                <p class="history-speaker">{interpolateSceneText(entry.speaker, textValues)}</p>
                <p class="history-text">
                  {#each formattedTextSegments(entry.text, entry.textFormats) as segment}
                    <span style={richTextSegmentStyle(segment)}>{segment.text}</span>
                  {/each}
                </p>
              </div>
            </article>
          {/if}
        {/each}
      </div>

      {#if scene.type !== 'image'}
        <p class="scene-id">{scene.id}</p>

        <div class="scene-copy" class:scene-copy--portrait={Boolean(scenePortrait)}>
          {#if scenePortrait}
            <figure class="dialogue-portrait">
              <img
                src={scenePortrait}
                alt={scenePortraitAlt}
                style:object-position={`${scenePortraitPosition.x}% ${scenePortraitPosition.y}%`}
              >
            </figure>
          {/if}

          <div class="scene-copy__text">
            {#if sceneSpeaker}
              <p class="speaker">{interpolateSceneText(sceneSpeaker, textValues)}</p>
            {/if}

            <p
              class="scene-text"
              class:scene-text-complete={typingComplete}
              use:richTypewriter={{
                segments: sceneTextSegments,
                timing: sceneSpeaker
                  ? typewriterProfiles.dialogue
                  : typewriterProfiles.narration,
                onUpdate: scrollTerminalToBottom,
                onComplete: completeTyping
              }}
              aria-live="polite"
            ></p>
          </div>
        </div>
      {/if}

      {#if scene.type === 'conversation' && conversation}
        <div class="conversation-status" aria-live="polite">
          <p>
            <strong>{$campaignState.players[conversation.activePlayer].name}</strong>
            has the floor
          </p>
        </div>

        <div class="conversation-log" aria-label="Current conversation">
          {#each conversation.messages as message}
            <article
              class="conversation-message"
              class:conversation-message--portrait={Boolean(message.portrait)}
            >
              {#if message.portrait}
                <img
                  class="history-portrait"
                  src={message.portrait}
                  alt={message.portraitAlt ?? ''}
                  style:object-position={`${message.portraitPosition?.x ?? 50}% ${message.portraitPosition?.y ?? 50}%`}
                >
              {/if}
              <p>
                <strong>{message.playerName}:</strong>
                {message.text}
              </p>
            </article>
          {/each}
        </div>
      {/if}

      {#if errorMessage}
        <p class="error-message" role="alert">{errorMessage}</p>
      {/if}
    {/if}
  </div>

  {#if $campaignState && scene}
    <div class="terminal-controls" use:confirmStoryActions>
      {#if ['dialogue', 'image', 'effect', 'ambience'].includes(scene.type)}
        {#if !scene.timed}
          <button
            class:hover-effects={scene.hoverEffectsEnabled}
            type="button"
            data-hover-id="primary"
            style={buttonHoverStyle(scene)}
            on:mouseenter={showButtonHoverText}
            on:mouseleave={hideButtonHoverText}
            on:focus={showButtonHoverText}
            on:blur={hideButtonHoverText}
            on:click={advance}
          >
            {buttonLabel(scene.continueLabel?.trim() || 'Continue', 'primary', scene.hoverText)}
          </button>
        {:else if remainingMs && scene.showCountdown !== false}
          <p class="timer" aria-live="polite">
            CONTINUING IN {remainingSeconds}s
          </p>
        {/if}
      {:else if scene.type === 'choice' || scene.type === 'timed-choice'}
        {#if (scene.type === 'timed-choice' || scene.timed)
          && scene.showCountdown !== false
          && typingComplete
          && remainingMs}
          <p class="timer" aria-live="polite">
            AUTO-SELECT IN {remainingSeconds}s
          </p>
        {/if}

        {#each scene.choices ?? [] as choice}
          <button
            class:hover-effects={scene.hoverEffectsEnabled}
            type="button"
            data-hover-id={choice.id}
            style={buttonHoverStyle(scene)}
            disabled={!choiceIsAvailable(choice)}
            on:mouseenter={showButtonHoverText}
            on:mouseleave={hideButtonHoverText}
            on:focus={showButtonHoverText}
            on:blur={hideButtonHoverText}
            on:click={() => choose(choice.id)}
          >
            {buttonLabel(choice.label, choice.id, choice.hoverText)}
          </button>
        {/each}
      {:else if scene.type === 'input'}
        <label class="input-label" for="scene-input">Terminal input</label>
        <div class="input-row">
          <input
            id="scene-input"
            bind:value={inputValue}
            placeholder={scene.placeholder ?? ''}
            maxlength={scene.maxLength ?? 200}
            on:keydown={(event) => handleInputKeydown(event, submitInput)}
          >
          <button
            class:hover-effects={scene.hoverEffectsEnabled}
            type="button"
            data-hover-id="primary"
            style={buttonHoverStyle(scene)}
            disabled={!inputValue.trim()}
            on:mouseenter={showButtonHoverText}
            on:mouseleave={hideButtonHoverText}
            on:focus={showButtonHoverText}
            on:blur={hideButtonHoverText}
            on:click={submitInput}
          >
            {buttonLabel('Submit', 'primary', scene.hoverText)}
          </button>
        </div>
      {:else if scene.type === 'checkpoint'}
        <button type="button" disabled>
          Waiting for partner
        </button>
      {:else if scene.type === 'conversation'}
        {#if conversation?.activePlayer === playerId}
          <label class="input-label" for="conversation-input">Say something</label>
          <div class="input-row">
            <input
              id="conversation-input"
              bind:value={inputValue}
              maxlength="300"
              on:keydown={(event) => handleInputKeydown(event, sendMessage)}
            >
            <button
              class:hover-effects={scene.hoverEffectsEnabled}
              type="button"
              data-hover-id="primary"
              style={buttonHoverStyle(scene)}
              disabled={!inputValue.trim()}
              on:mouseenter={showButtonHoverText}
              on:mouseleave={hideButtonHoverText}
              on:focus={showButtonHoverText}
              on:blur={hideButtonHoverText}
              on:click={sendMessage}
            >
              {buttonLabel('Send', 'primary', scene.hoverText)}
            </button>
          </div>
        {:else}
          <button type="button" disabled>
            Waiting for the other player to speak
          </button>
        {/if}
      {:else if scene.type === 'dice-check'}
        <div class="dice-summary">
          <span>D{scene.die}</span>
          <span>{scene.stat?.toUpperCase()}</span>
          <span>TARGET {scene.threshold}</span>
        </div>
        <button
          class:hover-effects={scene.hoverEffectsEnabled}
          type="button"
          data-hover-id="primary"
          style={buttonHoverStyle(scene)}
          on:mouseenter={showButtonHoverText}
          on:mouseleave={hideButtonHoverText}
          on:focus={showButtonHoverText}
          on:blur={hideButtonHoverText}
          on:click={openDiceTerminal}
        >
          {buttonLabel(`Prepare D${scene.die} roll`, 'primary', scene.hoverText)}
        </button>
      {:else if scene.type === 'vote'}
        {#if voteResolution}
          <p class="vote-resolution-status" aria-live="assertive">
            {voteResolutionIsFinal
              ? `SELECTED: ${voteResolutionChoiceLabel}`
              : 'VOTES DISAGREE — RANDOMIZING…'}
          </p>
          {#each scene.choices ?? [] as choice}
            <button
              class="vote-resolution-button"
              class:vote-resolution-highlight={choice.id === voteHighlightedChoiceId}
              class:vote-resolution-final={voteResolutionIsFinal
                && choice.id === voteResolution.selectedChoiceId}
              type="button"
              disabled
            >
              {choice.label}
            </button>
          {/each}
        {:else if playerId && vote?.[playerId]}
          <button type="button" disabled>
            Vote submitted — waiting for partner
          </button>
        {:else}
          {#each scene.choices ?? [] as choice}
            <button
              class:hover-effects={scene.hoverEffectsEnabled}
              type="button"
              data-hover-id={choice.id}
              style={buttonHoverStyle(scene)}
              disabled={!choiceIsAvailable(choice)}
              on:mouseenter={showButtonHoverText}
              on:mouseleave={hideButtonHoverText}
              on:focus={showButtonHoverText}
              on:blur={hideButtonHoverText}
              on:click={() => choose(choice.id)}
            >
              {buttonLabel(`Vote: ${choice.label}`, choice.id, choice.hoverText)}
            </button>
          {/each}
        {/if}
      {:else if scene.type === 'minigame'}
        {#if playerId && $campaignState.minigames[scene.id]?.readyPlayers.includes(playerId)}
          <button type="button" disabled>
            Waiting for partner to launch {scene.minigameId}
          </button>
        {:else}
          <button
            class:hover-effects={scene.hoverEffectsEnabled}
            type="button"
            data-hover-id="primary"
            style={buttonHoverStyle(scene)}
            on:mouseenter={showButtonHoverText}
            on:mouseleave={hideButtonHoverText}
            on:focus={showButtonHoverText}
            on:blur={hideButtonHoverText}
            on:click={launchMinigame}
          >
            {buttonLabel(`Launch ${scene.minigameId}`, 'primary', scene.hoverText)}
          </button>
        {/if}
      {:else if scene.type === 'ending'}
        <p class="system-message">END OF AVAILABLE STORY DATA</p>
      {/if}

    </div>
  {/if}

  {#if diceTerminalOpen && scene?.type === 'dice-check' && dicePlayer}
    <div use:confirmStoryActions>
      <DiceTerminal
        die={scene.die ?? 20}
        stat={scene.stat ?? 'unknown'}
        base={Number(dicePlayer.stats[scene.stat ?? ''] ?? 0)}
        luck={Number(dicePlayer.stats.luck ?? 0)}
        threshold={scene.threshold ?? 0}
        result={pendingDice}
        spectator={diceSpectator}
        rollerName={dicePlayer.name}
        on:roll={rollDice}
        on:close={closeDiceTerminal}
      />
    </div>
  {/if}

  {#if resetConfirmationOpen}
    <div
      class="reset-confirmation-backdrop"
      role="presentation"
      on:click|self={() => resetConfirmationOpen = false}
    >
      <section
        class="reset-confirmation"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="reset-confirmation-title"
      >
        <p>MULTIPLAYER RESET</p>
        <h2 id="reset-confirmation-title">Reset this cartridge for both players?</h2>
        <span>
          Both players will return to their opening nodes. Unsaved session
          progress, inputs, decisions, items, and relationship changes will be lost.
        </span>
        <div>
          <button type="button" on:click={() => resetConfirmationOpen = false}>Cancel</button>
          <button class="reset-confirmation-action" type="button" on:click={confirmStoryReset}>
            Reset both players
          </button>
        </div>
      </section>
    </div>
  {/if}
</section>
{/if}
</div>

<style lang="scss">
  .terminal-stage {
    width: 100%;
    height: 100%;
    max-width: 1200px;
    padding: clamp(14px, 3vw, 48px);
    padding-bottom: clamp(22px, 4vw, 64px);
    box-sizing: border-box;

    display: flex;
    justify-content: center;
    align-items: center;
  }

  .terminal-stage.developer-mode-active {
    display: block;
    max-width: 1600px;
    padding: clamp(10px, 2vw, 28px);
    overflow-x: hidden;
    overflow-y: auto;
  }

  .terminal {
    --terminal-accent: #19488e;

    position: relative;
    width: 100%;
    height: 100%;
    max-width: 1100px;
    padding: 0;
    overflow: hidden;
    background: #070b16;
    border: 1px solid var(--terminal-accent);
    border-radius: 8px;
    box-shadow:
      0 0 35px color-mix(in srgb, var(--terminal-accent) 30%, transparent),
      inset 0 0 60px #000000;

    display: grid;
    grid-template-rows: auto 1fr auto;
  }

  .terminal-theme-red {
    --terminal-accent: #ef5b67;
  }

  .terminal-theme-purple {
    --terminal-accent: #b77aff;
  }

  .terminal-theme-green {
    --terminal-accent: #55f09a;
  }

  .terminal-theme-amber {
    --terminal-accent: #f0b94f;
  }

  .terminal-theme-pink {
    --terminal-accent: #ff75c8;
  }

  .terminal-theme-cyan {
    --terminal-accent: #02fbfb;
  }

  .terminal-theme-white {
    --terminal-accent: #e8edf6;
  }

  .terminal-header {
    min-height: 38px;
    padding: 8px 14px;
    color: var(--terminal-accent);
    background: #111a2c;
    border-bottom: 1px solid var(--terminal-accent);
    font-family: "Orbitron", "Space Mono", sans-serif;
    font-size: 0.75rem;
    letter-spacing: 2px;

    display: flex;
    justify-content: space-between;
    align-items: center;

    div {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    button {
      min-height: 28px;
      padding: 4px 9px;
      color: #f8e69a;
      background: #28220b;
      border: 1px solid #ad781c;
      font: inherit;
      font-size: 0.62rem;
      cursor: pointer;

      &:disabled {
        opacity: 0.35;
        cursor: not-allowed;
      }
    }
  }

  .terminal-screen {
    position: relative;
    min-height: 0;
    padding: clamp(20px, 4vw, 52px);
    overflow-y: auto;

    &.has-scene-background {
      background-position: center;
      background-size: cover;
    }

    &.terminal-screen--scan::after {
      content: '';
      position: absolute;
      z-index: 8;
      top: 0;
      left: 0;
      width: 4px;
      height: 100%;
      background: var(--scan-color);
      box-shadow: 0 0 18px 5px var(--scan-color);
      opacity: 0.72;
      pointer-events: none;
      animation: terminal-scan-horizontal var(--scan-duration) linear var(--scan-iterations) both;
    }

    &.terminal-screen--scan[data-scan-direction='right-to-left']::after {
      animation-direction: reverse;
    }

    &.terminal-screen--scan[data-scan-direction='top-to-bottom']::after,
    &.terminal-screen--scan[data-scan-direction='bottom-to-top']::after {
      width: 100%;
      height: 4px;
      animation-name: terminal-scan-vertical;
    }

    &.terminal-screen--scan[data-scan-direction='bottom-to-top']::after {
      animation-direction: reverse;
    }
  }

  .audio-unlock-notice {
    position: sticky;
    z-index: 12;
    top: 0;
    width: min(680px, 100%);
    margin: 0 auto 20px;
    padding: 12px 14px;
    color: #fff1bd;
    background: #2b2309f2;
    border: 1px solid #e7bd3d;
    box-shadow: 0 8px 24px #00000080;

    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 14px;

    > div {
      display: grid;
      gap: 4px;
    }

    strong {
      font-family: "Orbitron", "Space Mono", sans-serif;
      font-size: 0.72rem;
      letter-spacing: 0.5px;
    }

    span {
      color: #ddcf9c;
      font-size: 0.68rem;
      line-height: 1.45;
    }

    button {
      min-height: 38px;
      padding: 8px 12px;
      color: #1d1705;
      background: #f1c84d;
      border: 1px solid #fff1a8;
      font-weight: 900;
      cursor: pointer;
    }
  }

  .scene-id {
    margin-bottom: 28px;
    color: #64748b;
    font-size: 0.75rem;
    letter-spacing: 1px;
    text-transform: uppercase;
  }

  .terminal-history-entry {
    max-width: 78ch;
    margin-bottom: 32px;
    padding-bottom: 24px;
    border-bottom: 1px dashed #1e293b;
  }

  .terminal-history-entry--portrait {
    display: grid;
    grid-template-columns: 56px minmax(0, 1fr);
    gap: 13px;
    align-items: start;
  }

  .terminal-history-entry--image {
    width: min(100%, 560px);

    .scene-image-wrapper {
      margin-bottom: 18px;
    }
  }

  .terminal-image-caption--portrait {
    display: grid;
    grid-template-columns: 56px minmax(0, 1fr);
    gap: 13px;
    align-items: start;
  }

  .terminal-image-scene-id {
    margin-top: 12px;
    margin-bottom: 0;
  }

  .history-portrait {
    width: 56px;
    height: 68px;
    object-fit: cover;
    background: #07111d;
    border: 1px solid #1472bf;
    border-radius: 3px 10px;
    opacity: 0.72;
  }

  .history-scene-id {
    margin-bottom: 8px;
    color: #475569;
    font-size: 0.68rem;
    letter-spacing: 1px;
    text-transform: uppercase;
  }

  .history-speaker {
    margin-bottom: 8px;
    color: var(--terminal-accent);
    font-family: "Orbitron", "Space Mono", sans-serif;
    font-size: 0.8rem;
    font-weight: 700;
  }

  .history-text {
    color: #aeb9c9;
    line-height: 1.65;
    white-space: pre-wrap;
  }

  .speaker {
    margin-bottom: 12px;
    color: var(--terminal-accent);
    font-family: "Orbitron", "Space Mono", sans-serif;
    font-size: 1rem;
    font-weight: 700;
    letter-spacing: 1px;
  }

  .scene-copy {
    max-width: 78ch;
  }

  .scene-copy--portrait {
    max-width: 92ch;

    display: grid;
    grid-template-columns: 96px minmax(0, 1fr);
    gap: 18px;
    align-items: start;
  }

  .scene-copy__text {
    min-width: 0;
  }

  .dialogue-portrait {
    width: 96px;
    height: 112px;
    margin: 0;
    overflow: hidden;
    background: #07111d;
    border: 1px solid var(--terminal-accent);
    border-radius: 4px 16px;
    box-shadow: 0 0 18px #02fbfb2e;

    img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
      opacity: 0.88;
    }
  }

  .scene-text {
    max-width: 78ch;
    min-height: 4rem;
    color: #e8edf6;
    font-size: clamp(1rem, 2vw, 1.28rem);
    line-height: 1.75;
    white-space: pre-wrap;

    &::after {
      content: '▋';
      color: var(--terminal-accent);
      animation: blink 800ms steps(1) infinite;
    }
  }

  @media (max-width: 560px) {
    .audio-unlock-notice {
      grid-template-columns: 1fr;

      button {
        width: 100%;
      }
    }

    .scene-copy--portrait {
      grid-template-columns: 70px minmax(0, 1fr);
      gap: 12px;
    }

    .dialogue-portrait {
      width: 70px;
      height: 84px;
    }
  }

  .scene-text-complete::after {
    display: none;
  }

  .scene-image-wrapper {
    aspect-ratio: 16 / 9;
    max-width: 560px;
    margin-bottom: 28px;
    overflow: hidden;
    border: 1px solid #4a98d9;
    border-radius: 6px;
    box-shadow: 0 0 24px #4a98d944;
  }

  .scene-image {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    opacity: 0.82;
  }

  .conversation-log {
    max-width: 78ch;
    margin-top: 28px;
    padding-top: 18px;
    border-top: 1px dashed #334155;

    p {
      margin: 0;
      line-height: 1.5;
    }

    strong {
      color: #ff75fd;
    }
  }

  .conversation-message {
    margin-bottom: 14px;
  }

  .conversation-message--portrait {
    display: grid;
    grid-template-columns: 56px minmax(0, 1fr);
    gap: 13px;
    align-items: start;
  }

  .conversation-status {
    max-width: 78ch;
    margin-top: 24px;
    padding: 10px 12px;
    color: #94a3b8;
    background: #0c1322;
    border-left: 3px solid #ff75fd;
    font-size: 0.76rem;

    display: flex;
    justify-content: space-between;
    gap: 16px;

    strong {
      color: #ff75fd;
    }
  }

  .error-message {
    margin-top: 18px;
    color: #fb716d;
  }

  .terminal-controls {
    padding: 16px;
    background: #0c1322;
    border-top: 1px solid #2c3b54;

    display: grid;
    gap: 10px;

    button,
    input {
      min-height: 48px;
      padding: 10px 16px;
      color: #e8edf6;
      background: #101a2d;
      border: 1px solid #4a98d9;
      border-radius: 4px;
      font: inherit;
    }

    button {
      cursor: pointer;
      font-weight: 700;
      transition:
        color 160ms ease,
        background-color 160ms ease,
        box-shadow 160ms ease;

      &:hover:not(:disabled),
      &:focus-visible {
        color: #07111d;
        background: var(--terminal-accent);
        box-shadow: 0 0 18px #02fbfb55;
        outline: 2px solid #ffffff;
        outline-offset: 2px;
      }

      &.hover-effects:hover:not(:disabled),
      &.hover-effects:focus-visible {
        color: var(--button-hover-color, #07111d);
        background: var(--button-hover-background, var(--terminal-accent));
      }

      &:disabled {
        cursor: not-allowed;
        opacity: 0.48;
      }
    }

    input:focus-visible {
      border-color: var(--terminal-accent);
      outline: 2px solid var(--terminal-accent);
      outline-offset: 2px;
    }

  }

  :global(.confirmation-pending)::before {
    content: "Confirm | ";
    color: #ffe27a;
    font-weight: 900;
  }

  :global(.confirmation-pending) {
    border-color: #ffe27a !important;
    box-shadow: 0 0 14px #ffe27a44 !important;
  }

  .reset-confirmation-backdrop {
    position: fixed;
    z-index: 170;
    inset: 0;
    padding: 20px;
    background: #02050bd9;

    display: grid;
    place-items: center;
  }

  .reset-confirmation {
    width: min(520px, 100%);
    padding: 24px;
    color: #e8edf6;
    background: #0a111d;
    border: 1px solid #ef5b67;
    box-shadow: 0 0 34px #ef5b6744;

    display: grid;
    gap: 14px;

    p,
    h2,
    span {
      margin: 0;
    }

    p {
      color: #ef8b94;
      font-size: 0.68rem;
      font-weight: 800;
      letter-spacing: 0.12em;
    }

    span {
      color: #aebdcd;
      line-height: 1.55;
    }

    > div {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }

    button {
      min-height: 44px;
      color: #e8edf6;
      background: #111c2b;
      border: 1px solid #52657a;
      font: inherit;
    }

    .reset-confirmation-action {
      color: #fff3f4;
      background: #45151c;
      border-color: #ef5b67;
    }
  }

  .input-label {
    color: #94a3b8;
    font-size: 0.75rem;
    letter-spacing: 1px;
    text-transform: uppercase;
  }

  .input-row {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 10px;
  }

  .timer {
    color: #f2d40e;
    font-family: "Orbitron", "Space Mono", sans-serif;
    font-size: 0.8rem;
    text-align: center;
  }

  .vote-resolution-status {
    margin: 0;
    padding: 10px 12px;
    color: #f2d40e;
    background: #2a2208;
    border: 1px solid #8f7c16;
    font-family: "Orbitron", "Space Mono", sans-serif;
    font-size: 0.76rem;
    letter-spacing: 1px;
    text-align: center;
  }

  .terminal-controls .vote-resolution-button:disabled {
    opacity: 0.38;
    transition:
      color 100ms ease,
      background-color 100ms ease,
      border-color 100ms ease,
      box-shadow 100ms ease,
      transform 100ms ease;
  }

  .terminal-controls .vote-resolution-highlight:disabled {
    color: #151005;
    background: #f2d40e;
    border-color: #fff4a3;
    box-shadow: 0 0 22px #f2d40e99;
    opacity: 1;
    transform: scale(1.015);
  }

  .terminal-controls .vote-resolution-final:disabled {
    animation: vote-result-pulse 480ms ease-in-out infinite alternate;
  }

  @keyframes vote-result-pulse {
    from {
      box-shadow: 0 0 14px #f2d40e77;
    }

    to {
      box-shadow: 0 0 30px #f2d40ecc;
    }
  }

  .dice-summary {
    padding: 10px;
    color: #d6a741;
    border: 1px dashed #d6a741;

    display: flex;
    justify-content: space-around;
    gap: 14px;
  }

  .system-message {
    color: #94a3b8;
    letter-spacing: 1px;
    text-align: center;
  }

  .cartridge-status {
    max-width: 680px;
    margin: 80px auto;
    padding: 28px;
    background: #0c1322;
    border: 1px solid #4a98d9;
    box-shadow: 0 0 28px #4a98d924;

    h1 {
      margin: 10px 0 16px;
      font-family: "Orbitron", "Space Mono", sans-serif;
    }

    p {
      color: #aeb9c9;
      line-height: 1.6;
    }

    strong,
    dd {
      color: #02fbfb;
    }

    dl {
      margin-top: 22px;

      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }

    dl div {
      padding: 14px;
      background: #070b16;
      border: 1px solid #2c3b54;
    }

    dt {
      margin-bottom: 8px;
      color: #8893a2;
      font-size: 0.7rem;
    }

    button {
      width: 100%;
      min-height: 46px;
      margin-top: 24px;
      color: #07111d;
      background: #02fbfb;
      border: 1px solid #02fbfb;
      border-radius: 4px;
      font: inherit;
      font-weight: 800;
      cursor: pointer;

      &:disabled {
        cursor: not-allowed;
        opacity: 0.45;
      }
    }

    .cartridge-role-options {
      margin-top: 24px;

      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;

      button {
        margin-top: 0;
      }
    }
  }

  @keyframes blink {
    50% {
      opacity: 0;
    }
  }

  @keyframes -global-terminal-shake {
    0%,
    100% {
      translate: 0 0;
    }

    15%,
    45%,
    75% {
      translate: -8px 2px;
    }

    30%,
    60%,
    90% {
      translate: 8px -2px;
    }
  }

  @keyframes -global-terminal-blink {
    0%,
    100% {
      filter: brightness(1);
      opacity: 1;
    }

    25%,
    65% {
      filter: brightness(2.1);
      opacity: 0.2;
    }

    45%,
    85% {
      filter: brightness(0.5);
      opacity: 0.72;
    }
  }

  @keyframes -global-terminal-spin {
    to {
      rotate: var(--spin-turn);
    }
  }

  @keyframes -global-terminal-glow {
    from {
      box-shadow: 0 0 0 transparent;
    }

    to {
      box-shadow: 0 0 48px 16px var(--glow-color);
    }
  }

  @keyframes -global-terminal-outer-glow {
    from {
      filter: drop-shadow(0 0 0 transparent);
    }

    to {
      filter: drop-shadow(0 0 34px var(--outer-glow-color));
    }
  }

  @keyframes terminal-scan-horizontal {
    from {
      left: 0;
    }

    to {
      left: calc(100% - 4px);
    }
  }

  @keyframes terminal-scan-vertical {
    from {
      top: 0;
    }

    to {
      top: calc(100% - 4px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .scene-text::after,
    .terminal-screen--shake,
    .terminal-screen--blink,
    .terminal-screen--spin,
    .terminal-screen--glow,
    .terminal--outer-glow,
    .terminal-screen--scan {
      animation: none !important;
    }

    .terminal-screen--scan::after {
      animation: none;
      display: none;
    }
  }
</style>
