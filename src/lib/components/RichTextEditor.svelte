<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import type { RichTextFormat } from '../stores/library';
  import {
    createRichTextSegments,
    richTextSegmentStyle,
    type RichTextSegment
  } from '../story/richText';

  export let id = '';
  export let value = '';
  export let formats: RichTextFormat[] = [];
  export let rows = 5;
  export let maxlength: number | undefined = undefined;
  export let placeholder = '';

  let textareaElement: HTMLTextAreaElement;
  let selectionStart = 0;
  let selectionEnd = 0;
  let textColor = '#f472b6';
  let highlightColor = '#6d28d9';
  let selectionBold = false;
  let selectionItalic = false;
  let hasSelectedText = false;
  let baseHeight = 110;
  let formattedSegments: RichTextSegment[] = [];
  let formatFeedback = '';
  let formatFeedbackTimer: ReturnType<typeof setTimeout> | undefined;

  $: baseHeight = Math.max(82, (rows * 24) + 24);
  $: if (!Array.isArray(formats)) {
    formats = [];
  }
  $: hasSelectedText = selectionEnd > selectionStart;
  $: formattedSegments = createRichTextSegments(value, formats);
  $: selectionBold = selectionHasProperty(
    'bold',
    selectionStart,
    selectionEnd,
    formats
  );
  $: selectionItalic = selectionHasProperty(
    'italic',
    selectionStart,
    selectionEnd,
    formats
  );

  onDestroy(() => {
    if (formatFeedbackTimer) {
      clearTimeout(formatFeedbackTimer);
    }
  });

  function rememberSelection(): void {
    selectionStart = textareaElement.selectionStart ?? 0;
    selectionEnd = textareaElement.selectionEnd ?? selectionStart;
  }

  function handleInput(event: Event): void {
    const input = event.currentTarget as HTMLTextAreaElement;
    const previousValue = value;
    const nextValue = input.value;

    formats = adjustFormatsForTextChange(previousValue, nextValue, formats);
    value = nextValue;
    rememberSelection();
  }

  function applyTextColor(): void {
    applyFormat({ color: textColor });
    showFormatFeedback(`Applied text color ${textColor}.`);
  }

  function applyHighlightColor(): void {
    applyFormat({ backgroundColor: highlightColor });
    showFormatFeedback(`Applied highlight ${highlightColor}.`);
  }

  function setBold(enabled: boolean): void {
    if (enabled) {
      applyFormat({ bold: true });
      showFormatFeedback('Applied bold text.');
    } else {
      clearFormatProperty('bold');
      showFormatFeedback('Returned text to normal weight.');
    }
  }

  function setItalic(enabled: boolean): void {
    if (enabled) {
      applyFormat({ italic: true });
      showFormatFeedback('Applied italic text.');
    } else {
      clearFormatProperty('italic');
      showFormatFeedback('Returned text to normal style.');
    }
  }

  function clearTextColor(): void {
    clearFormatProperty('color');
    showFormatFeedback('Restored the default text color.');
  }

  function clearHighlightColor(): void {
    clearFormatProperty('backgroundColor');
    showFormatFeedback('Removed the highlight.');
  }

  function clearAllFormatting(): void {
    if (!hasSelection()) {
      return;
    }

    formats = formats.flatMap((format) => preserveOutsideSelection(format));
    showFormatFeedback('Cleared all formatting from the selection.');
    void restoreSelection();
  }

  function showFormatFeedback(message: string): void {
    if (formatFeedbackTimer) {
      clearTimeout(formatFeedbackTimer);
    }

    formatFeedback = message;
    formatFeedbackTimer = setTimeout(() => {
      formatFeedback = '';
    }, 2600);
  }

  function applyFormat(changes: Partial<RichTextFormat>): void {
    if (!hasSelection()) {
      return;
    }

    formats = [
      ...formats,
      {
        id: createFormatId(),
        start: selectionStart,
        end: selectionEnd,
        ...changes
      }
    ];
    void restoreSelection();
  }

  function clearFormatProperty(
    property: 'bold' | 'italic' | 'color' | 'backgroundColor'
  ): void {
    if (!hasSelection()) {
      return;
    }

    formats = formats.flatMap((format) => removePropertyInsideSelection(format, property));
    void restoreSelection();
  }

  function removePropertyInsideSelection(
    format: RichTextFormat,
    property: 'bold' | 'italic' | 'color' | 'backgroundColor'
  ): RichTextFormat[] {
    if (format[property] === undefined
      || format.end <= selectionStart
      || format.start >= selectionEnd) {
      return [format];
    }

    const pieces: RichTextFormat[] = [];
    const overlapStart = Math.max(format.start, selectionStart);
    const overlapEnd = Math.min(format.end, selectionEnd);

    if (format.start < overlapStart) {
      pieces.push({
        ...format,
        id: createFormatId(),
        end: overlapStart
      });
    }

    const middle = {
      ...format,
      id: createFormatId(),
      start: overlapStart,
      end: overlapEnd
    };

    delete middle[property];

    if (hasPresentation(middle)) {
      pieces.push(middle);
    }

    if (format.end > overlapEnd) {
      pieces.push({
        ...format,
        id: createFormatId(),
        start: overlapEnd
      });
    }

    return pieces;
  }

  function preserveOutsideSelection(format: RichTextFormat): RichTextFormat[] {
    if (format.end <= selectionStart || format.start >= selectionEnd) {
      return [format];
    }

    const pieces: RichTextFormat[] = [];

    if (format.start < selectionStart) {
      pieces.push({
        ...format,
        id: createFormatId(),
        end: selectionStart
      });
    }

    if (format.end > selectionEnd) {
      pieces.push({
        ...format,
        id: createFormatId(),
        start: selectionEnd
      });
    }

    return pieces;
  }

  function selectionHasProperty(
    property: 'bold' | 'italic',
    start: number,
    end: number,
    currentFormats: RichTextFormat[]
  ): boolean {
    if (end <= start) {
      return false;
    }

    return currentFormats.some((format) => (
      format.start <= start
      && format.end >= end
      && format[property] === true
    ));
  }

  function hasSelection(): boolean {
    return selectionEnd > selectionStart;
  }

  function hasPresentation(format: RichTextFormat): boolean {
    return Boolean(
      format.bold
      || format.italic
      || format.color
      || format.backgroundColor
    );
  }

  async function restoreSelection(): Promise<void> {
    await tick();
    textareaElement.focus();
    textareaElement.setSelectionRange(selectionStart, selectionEnd);
  }

  function createFormatId(): string {
    return `format-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function adjustFormatsForTextChange(
    previousValue: string,
    nextValue: string,
    currentFormats: RichTextFormat[]
  ): RichTextFormat[] {
    let prefixLength = 0;
    let suffixLength = 0;

    while (prefixLength < previousValue.length
      && prefixLength < nextValue.length
      && previousValue[prefixLength] === nextValue[prefixLength]) {
      prefixLength += 1;
    }

    while (suffixLength < previousValue.length - prefixLength
      && suffixLength < nextValue.length - prefixLength
      && previousValue[previousValue.length - suffixLength - 1]
        === nextValue[nextValue.length - suffixLength - 1]) {
      suffixLength += 1;
    }

    const previousChangeEnd = previousValue.length - suffixLength;
    const insertedLength = nextValue.length - prefixLength - suffixLength;
    const lengthChange = nextValue.length - previousValue.length;

    return currentFormats
      .map((format) => ({
        ...format,
        start: mapEditedPosition(
          format.start,
          prefixLength,
          previousChangeEnd,
          insertedLength,
          lengthChange,
          'start'
        ),
        end: mapEditedPosition(
          format.end,
          prefixLength,
          previousChangeEnd,
          insertedLength,
          lengthChange,
          'end'
        )
      }))
      .filter((format) => format.end > format.start);
  }

  function mapEditedPosition(
    position: number,
    changeStart: number,
    previousChangeEnd: number,
    insertedLength: number,
    lengthChange: number,
    edge: 'start' | 'end'
  ): number {
    if (position <= changeStart) {
      return position;
    }

    if (position >= previousChangeEnd) {
      return position + lengthChange;
    }

    return edge === 'start'
      ? changeStart
      : changeStart + insertedLength;
  }
</script>

<div class="rich-text-editor">
  <label class="message-label" for={id}>Terminal message</label>
  <textarea
    {id}
    {rows}
    {maxlength}
    {placeholder}
    bind:this={textareaElement}
    value={value}
    style:min-height={`${baseHeight}px`}
    on:input={handleInput}
    on:select={rememberSelection}
    on:keyup={rememberSelection}
    on:mouseup={rememberSelection}
  ></textarea>

  <section class="formatted-preview" aria-label="Formatted terminal message preview">
    <span class="formatted-preview-label">Live formatted preview</span>
    <div class="formatted-preview-message">
      {#if formattedSegments.length > 0}
        {#each formattedSegments as segment}
          <span style={richTextSegmentStyle(segment)}>{segment.text}</span>
        {/each}
      {:else}
        <span class="formatted-preview-placeholder">
          Your styled terminal message will appear here.
        </span>
      {/if}
    </div>
  </section>

  <div
    class:visible={Boolean(formatFeedback)}
    class="format-feedback"
    role="status"
    aria-live="polite"
  >
    {formatFeedback}
  </div>

  <div class="formatting-heading">
    <strong>Format selected text</strong>
    <span class:selection-ready={hasSelectedText}>
      {hasSelectedText
        ? `${selectionEnd - selectionStart} characters selected — choose a format below.`
        : 'Highlight words in the message above to unlock these controls.'}
    </span>
  </div>

  <div class="formatting-toolbar" aria-label="Selected text formatting controls">
    <fieldset>
      <legend>Weight</legend>
      <div>
        <button
          class:active={!selectionBold}
          type="button"
          disabled={!hasSelectedText}
          on:click={() => setBold(false)}
        >Normal</button>
        <button
          class:active={selectionBold}
          type="button"
          disabled={!hasSelectedText}
          on:click={() => setBold(true)}
        ><strong>Bold</strong></button>
      </div>
    </fieldset>

    <fieldset>
      <legend>Style</legend>
      <div>
        <button
          class:active={!selectionItalic}
          type="button"
          disabled={!hasSelectedText}
          on:click={() => setItalic(false)}
        >Normal</button>
        <button
          class:active={selectionItalic}
          type="button"
          disabled={!hasSelectedText}
          on:click={() => setItalic(true)}
        ><em>Italic</em></button>
      </div>
    </fieldset>

    <fieldset class="color-format-control">
      <legend>Text color</legend>
      <input type="color" bind:value={textColor} aria-label="Selected text color">
      <button type="button" disabled={!hasSelectedText} on:click={applyTextColor}>Apply color</button>
      <button type="button" disabled={!hasSelectedText} on:click={clearTextColor}>Default</button>
    </fieldset>

    <fieldset class="color-format-control">
      <legend>Highlight</legend>
      <input type="color" bind:value={highlightColor} aria-label="Selected text highlight color">
      <button type="button" disabled={!hasSelectedText} on:click={applyHighlightColor}>Apply highlight</button>
      <button type="button" disabled={!hasSelectedText} on:click={clearHighlightColor}>Remove</button>
    </fieldset>
  </div>

  <p class="formatting-help">
    Color, highlight, weight, and italic formatting only affect the selected
    characters. Formats can overlap and are shown when the story runs.
  </p>

  <button
    class="clear-formatting-button"
    type="button"
    disabled={!hasSelectedText}
    on:click={clearAllFormatting}
  >Clear formatting from selection</button>
</div>

<style lang="scss">
  .rich-text-editor {
    width: 100%;
    padding: 14px;
    background: #08121f;
    border: 1px solid #294668;

    display: grid;
    gap: 12px;
  }

  .formatting-toolbar {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .formatted-preview {
    min-width: 0;
    padding: 12px;
    background:
      linear-gradient(90deg, rgb(34 211 238 / 8%), transparent 42%),
      #050b14;
    border: 1px solid #315b78;

    display: grid;
    gap: 8px;
  }

  .formatted-preview-label {
    color: #67e8f9;
    font-size: 0.62rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .formatted-preview-message {
    min-height: 44px;
    padding: 10px;
    color: #e8edf6;
    background: #08121f;
    border-left: 3px solid #22d3ee;
    font-size: 0.83rem;
    line-height: 1.55;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  .formatted-preview-placeholder {
    color: #6f8298;
    font-style: italic;
  }

  .format-feedback {
    min-height: 0;
    padding: 0 10px;
    color: transparent;
    background: transparent;
    border: 1px solid transparent;
    font-size: 0.69rem;
    font-weight: 700;
    line-height: 0;
    opacity: 0;
    transform: translateY(-4px);
    transition:
      opacity 140ms ease,
      transform 140ms ease,
      padding 140ms ease,
      line-height 140ms ease;

    &.visible {
      padding: 8px 10px;
      color: #a7f3d0;
      background: rgb(16 185 129 / 10%);
      border-color: #238c68;
      line-height: 1.35;
      opacity: 1;
      transform: translateY(0);
    }
  }

  .message-label,
  .formatting-heading strong {
    color: #7dd3fc;
    font-size: 0.68rem;
    font-weight: 800;
    letter-spacing: 0.07em;
    text-transform: uppercase;
  }

  .formatting-heading {
    padding-top: 12px;
    border-top: 1px solid #294668;

    display: grid;
    gap: 5px;

    span {
      color: #d9a95a;
      font-size: 0.7rem;
      line-height: 1.45;

      &.selection-ready {
        color: #55f09a;
      }
    }
  }

  fieldset {
    min-width: 0;
    margin: 0;
    padding: 10px;
    border: 1px solid #334e6c;

    display: grid;
    gap: 8px;

    > div {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px;
    }
  }

  legend {
    padding: 0 5px;
    color: #7dd3fc;
    font-size: 0.62rem;
    font-weight: 800;
    letter-spacing: 0.7px;
    text-transform: uppercase;
  }

  button,
  input,
  textarea {
    min-height: 38px;
    padding: 8px 10px;
    color: #e8edf6;
    background: #0b1727;
    border: 1px solid #3b5878;
    border-radius: 4px;
    font: inherit;
  }

  button {
    cursor: pointer;

    &.active {
      color: #16091f;
      background: #d8b4fe;
      border-color: #f0dcff;
    }

    &:disabled {
      cursor: not-allowed;
      opacity: 0.38;
    }
  }

  .color-format-control {
    grid-template-columns: 52px minmax(0, 1fr);

    input {
      grid-row: 1 / 3;
      width: 52px;
      height: 100%;
      padding: 4px;
      cursor: pointer;
    }
  }

  .formatting-help {
    margin: 0;
    color: #8fa4ba;
    font-size: 0.66rem;
    line-height: 1.5;
  }

  textarea {
    width: 100%;
    box-sizing: border-box;
    resize: vertical;
    max-height: min(70vh, 720px);
    line-height: 1.55;
  }

  .clear-formatting-button {
    width: 100%;
    color: #b9c9da;
    background: #101b2a;
  }

  @media (max-width: 560px) {
    .formatting-toolbar {
      grid-template-columns: 1fr;
    }
  }
</style>
