import { useEffect, useState } from "react";
import { Play, Pause, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface TimerConfig {
  duration: number;
  mode: "countdown" | "countup";
  countdown_type?: "duration" | "datetime";
  target_datetime?: string;
  fontSize: number;
  fontColor: string;
  start_timestamp?: string | null;
  is_running?: boolean;
  current_time?: number;
  completion_behavior?: "keep" | "hide" | "message";
  completion_message?: string;
  completion_blink?: boolean;
  completion_color?: string;
}

interface TimerWidgetProps {
  config: TimerConfig;
  showControls?: boolean;
  onUpdateState?: (updates: { start_timestamp?: string | null; is_running?: boolean; current_time?: number }) => void;
}

export default function TimerWidget({ config, showControls = false, onUpdateState }: TimerWidgetProps) {
  const [time, setTime] = useState(0);
  const [isComplete, setIsComplete] = useState(false);

  const isDatetimeMode = config.mode === "countdown" && config.countdown_type === "datetime" && config.target_datetime;

  // Cap current time if duration changes and current time is above it (only for duration mode)
  useEffect(() => {
    if (isDatetimeMode) return;
    if (config.current_time !== undefined && config.current_time > config.duration) {
      if (onUpdateState) {
        onUpdateState({ current_time: config.duration });
      }
    }
  }, [config.duration, config.current_time, onUpdateState, isDatetimeMode]);

  // Calculate current time based on state
  useEffect(() => {
    const calculateTime = () => {
      // Datetime countdown mode — always auto-runs based on wall clock
      if (isDatetimeMode) {
        const targetMs = new Date(config.target_datetime!).getTime();
        const remaining = Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
        setTime(remaining);
        setIsComplete(remaining <= 0);
        return;
      }

      if (config.is_running && config.start_timestamp) {
        const startTime = new Date(config.start_timestamp).getTime();
        const now = Date.now();
        const elapsed = Math.floor((now - startTime) / 1000);
        
        if (config.mode === "countdown") {
          const remaining = Math.max(0, (config.current_time || config.duration) - elapsed);
          setTime(remaining);
          if (remaining <= 0) {
            setIsComplete(true);
            if (onUpdateState) {
              onUpdateState({ is_running: false, current_time: 0 });
            }
          } else {
            setIsComplete(false);
          }
        } else {
          // Count up mode - stop at duration
          const newTime = (config.current_time || 0) + elapsed;
          if (newTime >= config.duration) {
            setTime(config.duration);
            setIsComplete(true);
            if (onUpdateState) {
              onUpdateState({ is_running: false, current_time: config.duration });
            }
          } else {
            setTime(newTime);
            setIsComplete(false);
          }
        }
      } else {
        const currentTime = config.current_time ?? (config.mode === "countdown" ? config.duration : 0);
        setTime(currentTime);
        
        // Check if we're at completion state
        if (config.mode === "countdown") {
          setIsComplete(currentTime === 0);
        } else {
          setIsComplete(currentTime >= config.duration);
        }
      }
    };

    calculateTime();
    
    let interval: ReturnType<typeof setInterval>.Timeout;
    if (config.is_running || isDatetimeMode) {
      interval = setInterval(calculateTime, isDatetimeMode ? 1000 : 100);
    }

    return () => clearInterval(interval);
  }, [config.is_running, config.start_timestamp, config.current_time, config.duration, config.mode, onUpdateState, isDatetimeMode, config.target_datetime]);

  const formatTime = (seconds: number) => {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;

    if (hours >= 24) {
      const days = Math.floor(hours / 24);
      const remainingHours = hours % 24;
      return `${days}d ${remainingHours.toString().padStart(2, "0")}:${minutes
        .toString()
        .padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
    }
    if (hours > 0) {
      return `${hours.toString().padStart(2, "0")}:${minutes
        .toString()
        .padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
    }
    return `${minutes.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  const handlePlayPause = () => {
    if (!onUpdateState) return;

    if (config.is_running) {
      // Pausing
      onUpdateState({
        is_running: false,
        start_timestamp: null,
        current_time: time,
      });
    } else {
      // Starting
      onUpdateState({
        is_running: true,
        start_timestamp: new Date().toISOString(),
        current_time: time,
      });
    }
  };

  const handleReset = () => {
    if (!onUpdateState) return;
    
    onUpdateState({
      is_running: false,
      start_timestamp: null,
      current_time: config.mode === "countdown" ? config.duration : 0,
    });
  };

  // Determine what to show based on completion state
  const shouldHide = isComplete && config.completion_behavior === "hide";
  const showMessage = isComplete && config.completion_behavior === "message";
  const shouldBlink = isComplete && config.completion_blink && (config.completion_behavior === "keep" || config.completion_behavior === "message");
  const completionColor = isComplete && config.completion_color ? config.completion_color : config.fontColor;

  if (shouldHide) {
    return null;
  }

  return (
    <div className="flex flex-col items-center gap-4">
      <div
        style={{
          fontSize: `${config.fontSize}px`,
          color: completionColor,
          fontWeight: "bold",
          fontFamily: "monospace",
        }}
        className={shouldBlink ? "animate-pulse" : ""}
      >
        {showMessage ? (config.completion_message || "Time's up!") : formatTime(time)}
      </div>
      {showControls && !isDatetimeMode && (
        <div className="flex gap-2">
          <Button
            variant="secondary"
            size="icon"
            onClick={handlePlayPause}
          >
            {config.is_running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </Button>
          <Button variant="outline" size="icon" onClick={handleReset}>
            <RotateCcw className="h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
}