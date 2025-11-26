import { useEffect, useState } from "react";
import { Play, Pause, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface TimerConfig {
  duration: number;
  mode: "countdown" | "countup";
  fontSize: number;
  fontColor: string;
}

interface TimerWidgetProps {
  config: TimerConfig;
  showControls?: boolean;
}

export default function TimerWidget({ config, showControls = false }: TimerWidgetProps) {
  const [time, setTime] = useState(config.mode === "countdown" ? config.duration : 0);
  const [isRunning, setIsRunning] = useState(false);

  useEffect(() => {
    if (config.mode === "countdown") {
      setTime(config.duration);
    } else {
      setTime(0);
    }
  }, [config.duration, config.mode]);

  useEffect(() => {
    let interval: NodeJS.Timeout;

    if (isRunning) {
      interval = setInterval(() => {
        setTime((prevTime) => {
          if (config.mode === "countdown") {
            if (prevTime <= 0) {
              setIsRunning(false);
              return 0;
            }
            return prevTime - 1;
          } else {
            return prevTime + 1;
          }
        });
      }, 1000);
    }

    return () => clearInterval(interval);
  }, [isRunning, config.mode]);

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

  const handleReset = () => {
    setIsRunning(false);
    setTime(config.mode === "countdown" ? config.duration : 0);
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
            onClick={() => setIsRunning(!isRunning)}
          >
            {isRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </Button>
          <Button variant="outline" size="icon" onClick={handleReset}>
            <RotateCcw className="h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
}