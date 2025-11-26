import { useEffect, useState } from "react";
import { Play, Pause, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface TimerConfig {
  duration: number;
  mode: "countdown" | "countup";
  fontSize: number;
  fontColor: string;
  start_timestamp?: string | null;
  is_running?: boolean;
  current_time?: number;
}

interface TimerWidgetProps {
  config: TimerConfig;
  showControls?: boolean;
  onUpdateState?: (updates: { start_timestamp?: string | null; is_running?: boolean; current_time?: number }) => void;
}

export default function TimerWidget({ config, showControls = false, onUpdateState }: TimerWidgetProps) {
  const [time, setTime] = useState(0);

  // Calculate current time based on state
  useEffect(() => {
    const calculateTime = () => {
      if (config.is_running && config.start_timestamp) {
        const startTime = new Date(config.start_timestamp).getTime();
        const now = Date.now();
        const elapsed = Math.floor((now - startTime) / 1000);
        
        if (config.mode === "countdown") {
          const remaining = Math.max(0, (config.current_time || config.duration) - elapsed);
          setTime(remaining);
          if (remaining <= 0 && onUpdateState) {
            onUpdateState({ is_running: false, current_time: 0 });
          }
        } else {
          setTime((config.current_time || 0) + elapsed);
        }
      } else {
        setTime(config.current_time ?? (config.mode === "countdown" ? config.duration : 0));
      }
    };

    calculateTime();
    
    let interval: NodeJS.Timeout;
    if (config.is_running) {
      interval = setInterval(calculateTime, 100);
    }

    return () => clearInterval(interval);
  }, [config.is_running, config.start_timestamp, config.current_time, config.duration, config.mode, onUpdateState]);

  const formatTime = (seconds: number) => {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;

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

  return (
    <div className="flex flex-col items-center gap-4">
      <div
        style={{
          fontSize: `${config.fontSize}px`,
          color: config.fontColor,
          fontWeight: "bold",
          fontFamily: "monospace",
        }}
      >
        {formatTime(time)}
      </div>
      {showControls && (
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