interface AndroidBarsBridge {
  setDark(dark: boolean): void;
}

/** Colour the Android status/gesture bar areas dark or light to match the current screen. */
export function setSystemBarsDark(dark: boolean): void {
  (window as unknown as { AndroidBars?: AndroidBarsBridge }).AndroidBars?.setDark(dark);
}
