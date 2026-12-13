/** The packed postal-code table (about 5 kB compressed), cached by the browser. */
export async function fetchPlzBytes(): Promise<Uint8Array> {
  const response = await fetch("/plz.bin");
  if (!response.ok) {
    throw new Error(`plz.bin: ${response.status}`);
  }
  return new Uint8Array(await response.arrayBuffer());
}
