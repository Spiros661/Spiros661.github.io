/** A live hh:mm:ss clock in a given IANA time zone (e.g. Australia/Adelaide). Stops once `timeEl` leaves the page. */
export function startClock(timeEl: HTMLTimeElement, tzEl: HTMLElement | null, timeZone: string) {
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const zone = new Intl.DateTimeFormat('en-AU', { timeZone, timeZoneName: 'short' });
  const tick = () => {
    if (!timeEl.isConnected) return;
    const now = new Date();
    timeEl.textContent = time.format(now);
    timeEl.dateTime = now.toISOString();
    if (tzEl) tzEl.textContent = zone.formatToParts(now).find((p) => p.type === 'timeZoneName')?.value ?? '';
    // Re-align to the next whole second.
    setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
  };
  tick();
}
