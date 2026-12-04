/**
 * Calendar reminders, made in the browser as an .ics file (RFC 5545) that any calendar app opens:
 * Apple Calendar, Google Calendar, Outlook. Nothing is sent anywhere or stored by Bearer: no email
 * address, no account, no server. The trade-off is honest: the reminder is a fixed date, so a
 * switch's owner downloads a fresh one after each check-in.
 */

export interface Reminder {
  /** Stable per vault and purpose, so importing again updates the event rather than adding one. */
  uid: string;
  title: string;
  description: string;
  url: string;
  start: Date;
  /** Minutes the event lasts. */
  minutes?: number;
  /** Alerts this many minutes before the start, each. */
  alarms?: number[];
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** Text values escape backslashes, semicolons, commas and newlines (RFC 5545 3.3.11). */
const text = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Lines longer than 75 octets are folded: CRLF, then a space (RFC 5545 3.1). */
function fold(line: string) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let curBytes = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (curBytes + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
      curBytes = 0;
    }
    cur += ch;
    curBytes += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

/** One event, with its alarms, as a whole calendar file. */
export function reminderIcs(r: Reminder, now = new Date()): string {
  const end = new Date(r.start.getTime() + (r.minutes ?? 30) * 60_000);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Bearer//Vault reminders//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${r.uid}@bearer`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(r.start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${text(r.title)}`,
    `DESCRIPTION:${text(`${r.description}\n\n${r.url}`)}`,
    `URL:${r.url}`,
    ...(r.alarms ?? [24 * 60, 60]).flatMap((m) => ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${text(r.title)}`, `TRIGGER:-PT${Math.max(0, Math.round(m))}M`, "END:VALARM"]),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

/** Hands the file to the browser to save or open; nothing leaves the device. */
export function downloadReminder(r: Reminder, filename: string) {
  const url = URL.createObjectURL(new Blob([reminderIcs(r)], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
