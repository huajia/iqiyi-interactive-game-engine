const iconStart = '<svg xmlns="http://www.w3.org/2000/svg" data-pause-icon width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">';
const pause = '<rect data-pause-bar x="5.75" y="4" width="4.25" height="16" rx="1.4"/><rect data-pause-bar x="14" y="4" width="4.25" height="16" rx="1.4"/>';
const resume = '<path d="M8 5.55a1.1 1.1 0 0 1 1.69-.93l9.2 6.45a1.14 1.14 0 0 1 0 1.86l-9.2 6.45A1.1 1.1 0 0 1 8 18.45Z"/>';

export function pauseIcon({ paused = false } = {}) {
  return iconStart + (paused ? resume : pause) + '</svg>';
}
