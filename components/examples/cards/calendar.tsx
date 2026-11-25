"use client";

import { addDays } from "date-fns";
import { zhCN } from "react-day-picker/locale";

import { Calendar } from "@/components/ui/calendar";
import { Card, CardContent } from "@/components/ui/card";

const start = new Date(2025, 5, 5);

export function CardsCalendar() {
  return (
    <Card className="hidden p-0 @2xl:flex">
      <CardContent className="p-0">
        <Calendar
          locale={zhCN}
          numberOfMonths={1}
          mode="range"
          defaultMonth={start}
          selected={{
            from: start,
            to: addDays(start, 8),
          }}
        />
      </CardContent>
    </Card>
  );
}
