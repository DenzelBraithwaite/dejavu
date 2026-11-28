import { writable } from 'svelte/store';

export type StoryPreferences = {
  confirmDialogueMode: boolean;
};

const storageKey = 'dejavu-story-preferences';
const defaultPreferences: StoryPreferences = {
  confirmDialogueMode: false
};

export const storyPreferences = writable<StoryPreferences>(loadStoryPreferences());

storyPreferences.subscribe((preferences) => {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    window.localStorage.setItem(storageKey, JSON.stringify(preferences));
  } catch {
    // Preferences remain active for this browser session when storage is unavailable.
  }
});

export function updateStoryPreferences(
  changes: Partial<StoryPreferences>
): void {
  storyPreferences.update((preferences) => ({
    ...preferences,
    ...changes
  }));
}

function loadStoryPreferences(): StoryPreferences {
  if (typeof window === 'undefined') {
    return defaultPreferences;
  }

  try {
    const storedPreferences = JSON.parse(
      window.localStorage.getItem(storageKey) ?? '{}'
    );

    return {
      confirmDialogueMode: Boolean(
        storedPreferences.confirmDialogueMode
          ?? defaultPreferences.confirmDialogueMode
      )
    };
  } catch {
    return defaultPreferences;
  }
}
