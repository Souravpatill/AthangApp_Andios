import { addDaysIST, parseDateUTC } from "@athang/shared";
import { ChevronLeft, ChevronRight, X } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";

interface WebSafeDatePickerModalProps {
  visible: boolean;
  title: string;
  selectedDate: string | null;
  minDate: string;
  onSelect: (date: string) => void;
  onClose: () => void;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const WEEKDAY_HEADERS = ["S", "M", "T", "W", "T", "F", "S"];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function getYearMonth(dateStr: string): { year: number; month: number } {
  const [y, m] = dateStr.split("-").map(Number);
  return { year: y, month: m - 1 };
}

export function WebSafeDatePickerModal({
  visible,
  title,
  selectedDate,
  minDate,
  onSelect,
  onClose,
}: WebSafeDatePickerModalProps) {
  const initialRef = selectedDate && selectedDate >= minDate ? selectedDate : minDate;
  const initialYM = getYearMonth(initialRef);

  const [viewYear, setViewYear] = useState(initialYM.year);
  const [viewMonth, setViewMonth] = useState(initialYM.month);

  useEffect(() => {
    if (!visible) return;
    const refDate = selectedDate && selectedDate >= minDate ? selectedDate : minDate;
    const ym = getYearMonth(refDate);
    setViewYear(ym.year);
    setViewMonth(ym.month);
  }, [visible, selectedDate, minDate]);

  const calendarCells = useMemo(() => {
    const firstDayUtc = new Date(Date.UTC(viewYear, viewMonth, 1));
    const startWeekday = firstDayUtc.getUTCDay();
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();

    const cells: Array<{ date: string | null; day: number | null }> = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push({ date: null, day: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${viewYear}-${pad2(viewMonth + 1)}-${pad2(d)}`;
      cells.push({ date: dateStr, day: d });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ date: null, day: null });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const minYM = getYearMonth(minDate);
  const canGoPrev =
    viewYear > minYM.year || (viewYear === minYM.year && viewMonth > minYM.month);

  const maxDate = addDaysIST(minDate, 180);
  const maxYM = getYearMonth(maxDate);
  const canGoNext =
    viewYear < maxYM.year || (viewYear === maxYM.year && viewMonth < maxYM.month);

  function goPrevMonth() {
    if (!canGoPrev) return;
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function goNextMonth() {
    if (!canGoNext) return;
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable
        onPress={onClose}
        className="flex-1 bg-black/40 justify-center items-center px-5"
      >
        <Pressable
          onPress={(e) => e.stopPropagation()}
          className="w-full max-w-sm bg-card border border-border rounded-xl p-5"
        >
          <View className="flex-row items-center justify-between mb-4">
            <Text className="font-serif text-lg text-foreground">{title}</Text>
            <Pressable
              onPress={onClose}
              className="w-[44px] h-[44px] items-center justify-center rounded-full"
              accessibilityLabel="Close date picker"
            >
              <X size={20} color="#64748B" strokeWidth={1.75} />
            </Pressable>
          </View>

          <View className="flex-row items-center justify-between mb-3">
            <Pressable
              onPress={goPrevMonth}
              disabled={!canGoPrev}
              className={`w-[44px] h-[44px] items-center justify-center rounded-md border border-border ${
                canGoPrev ? "bg-background" : "bg-muted opacity-40"
              }`}
              accessibilityLabel="Previous month"
            >
              <ChevronLeft size={18} color="#1B4332" strokeWidth={1.75} />
            </Pressable>

            <Text className="font-sans-semibold text-sm text-foreground">
              {MONTH_NAMES[viewMonth]} {viewYear}
            </Text>

            <Pressable
              onPress={goNextMonth}
              disabled={!canGoNext}
              className={`w-[44px] h-[44px] items-center justify-center rounded-md border border-border ${
                canGoNext ? "bg-background" : "bg-muted opacity-40"
              }`}
              accessibilityLabel="Next month"
            >
              <ChevronRight size={18} color="#1B4332" strokeWidth={1.75} />
            </Pressable>
          </View>

          <View className="flex-row mb-1">
            {WEEKDAY_HEADERS.map((label, idx) => (
              <View key={idx} className="flex-1 items-center py-1.5">
                <Text className="font-sans-medium text-xs text-muted-foreground">
                  {label}
                </Text>
              </View>
            ))}
          </View>

          <View className="flex-row flex-wrap">
            {calendarCells.map((cell, idx) => {
              if (!cell.date || cell.day === null) {
                return <View key={`empty-${idx}`} className="w-[14.28%] h-[44px]" />;
              }

              const isDisabled =
                parseDateUTC(cell.date) < parseDateUTC(minDate);
              const isSelected = cell.date === selectedDate;

              return (
                <Pressable
                  key={cell.date}
                  disabled={isDisabled}
                  onPress={() => {
                    onSelect(cell.date!);
                    onClose();
                  }}
                  className="w-[14.28%] h-[44px] items-center justify-center"
                >
                  <View
                    className={`w-9 h-9 rounded-full items-center justify-center ${
                      isSelected
                        ? "bg-primary"
                        : isDisabled
                          ? "opacity-30"
                          : "bg-transparent"
                    }`}
                  >
                    <Text
                      className={`font-sans-medium text-sm ${
                        isSelected
                          ? "text-primary-foreground"
                          : "text-foreground"
                      }`}
                    >
                      {cell.day}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
