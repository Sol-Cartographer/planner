/** Runs a test as if the device were in this time zone, whichever zone it is really in. */
export function onDeviceIn<T>(zone: string, run: () => T): T {
  const real = process.env.TZ;
  process.env.TZ = zone;
  try {
    return run();
  } finally {
    if (real === undefined) delete process.env.TZ;
    else process.env.TZ = real;
  }
}
