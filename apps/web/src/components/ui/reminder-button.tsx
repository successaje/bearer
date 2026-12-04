"use client";

import { CalendarPlus } from "lucide-react";
import { downloadReminder, type Reminder } from "@/lib/calendar";
import { Button } from "./button";

/** Saves a calendar reminder made in the browser (lib/calendar.ts): no email, no server, nothing stored. */
export function ReminderButton({ reminder, filename, label }: { reminder: Reminder; filename: string; label: string }) {
  return (
    <Button variant="ghost" onClick={() => downloadReminder(reminder, filename)} title="Saves a calendar file; nothing is sent anywhere">
      <CalendarPlus className="size-4" />
      {label}
    </Button>
  );
}
