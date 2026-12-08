"use client";

import {
  useEffect,
  useRef,
  useState,
  useImperativeHandle,
  forwardRef,
  useCallback,
} from "react";
import { Play, Pause } from "lucide-react";

interface SynchronizedVideoPlayerProps {
  video1Src: string;
  video2Src: string;
  participant1Label: string;
  participant2Label: string;
  onFirstPlay?: () => void;
}

export interface SynchronizedVideoPlayerRef {
  stop: () => void;
}

type VideoStatus = "loading" | "ready" | "error";

function VideoStatusOverlay({ status }: { status: VideoStatus }) {
  if (status === "ready") return null;

  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center text-white">
      {status === "error" ? (
        <p role="alert" className="px-4 text-center text-sm">
          Video could not load. Reload the page to try again.
        </p>
      ) : (
        <div className="flex flex-col items-center gap-2">
          <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-white" />
          <p className="text-sm">Loading video...</p>
        </div>
      )}
    </div>
  );
}

export const SynchronizedVideoPlayer = forwardRef<
  SynchronizedVideoPlayerRef,
  SynchronizedVideoPlayerProps
>(
  (
    { video1Src, video2Src, participant1Label, participant2Label, onFirstPlay },
    ref,
  ) => {
    const video1Ref = useRef<HTMLVideoElement>(null);
    const video2Ref = useRef<HTMLVideoElement>(null);
    const [isPlaying, setIsPlaying] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [video1Status, setVideo1Status] = useState<VideoStatus>("loading");
    const [video2Status, setVideo2Status] = useState<VideoStatus>("loading");
    const hasVideoError = video1Status === "error" || video2Status === "error";
    const hasPlayedRef = useRef(false);

    const stop = useCallback(() => {
      video1Ref.current?.pause();
      video2Ref.current?.pause();
      setIsPlaying(false);
    }, []);

    useImperativeHandle(ref, () => ({ stop }), [stop]);

    useEffect(() => {
      const video1 = video1Ref.current;
      const video2 = video2Ref.current;

      if (!video1 || !video2) return;

      // Set volume to maximum by default
      video1.volume = 1.0;
      video2.volume = 1.0;

      const handleTimeUpdate = () => {
        setCurrentTime(video1.currentTime);
      };

      const handleLoadedMetadata = () => {
        const durations = [video1.duration, video2.duration].filter(
          Number.isFinite,
        );
        setDuration(Math.max(0, ...durations));
      };

      const handleVideo1LoadedMetadata = () => {
        setVideo1Status("ready");
        handleLoadedMetadata();
      };

      const handleVideo2LoadedMetadata = () => {
        setVideo2Status("ready");
        handleLoadedMetadata();
      };

      video1.addEventListener("timeupdate", handleTimeUpdate);
      video1.addEventListener("loadedmetadata", handleVideo1LoadedMetadata);
      video2.addEventListener("loadedmetadata", handleVideo2LoadedMetadata);

      // Media requests can finish before the player hydrates.
      if (video1.error) setVideo1Status("error");
      else if (video1.readyState >= video1.HAVE_METADATA)
        handleVideo1LoadedMetadata();
      if (video2.error) setVideo2Status("error");
      else if (video2.readyState >= video2.HAVE_METADATA)
        handleVideo2LoadedMetadata();

      return () => {
        video1.removeEventListener("timeupdate", handleTimeUpdate);
        video1.removeEventListener(
          "loadedmetadata",
          handleVideo1LoadedMetadata,
        );
        video2.removeEventListener(
          "loadedmetadata",
          handleVideo2LoadedMetadata,
        );
      };
    }, []);

    const togglePlayPause = useCallback(() => {
      const video1 = video1Ref.current;
      const video2 = video2Ref.current;

      if (!video1 || !video2 || hasVideoError) return;

      if (isPlaying) {
        stop();
        return;
      }

      // Sync videos before playing.
      video2.currentTime = video1.currentTime;
      setIsPlaying(true);
      Promise.all([video1.play(), video2.play()]).then(
        () => {
          if (!hasPlayedRef.current) {
            hasPlayedRef.current = true;
            onFirstPlay?.();
          }
        },
        (error) => {
          // Pausing a pending play request aborts its promise.
          if (error.name !== "AbortError") stop();
        },
      );
    }, [hasVideoError, isPlaying, onFirstPlay, stop]);

    // Spacebar to toggle play/pause
    useEffect(() => {
      const handleKeyDown = (e: KeyboardEvent) => {
        // Don't trigger if user is typing in an input or textarea
        const target = e.target as HTMLElement;
        if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") {
          return;
        }

        if (e.code === "Space") {
          e.preventDefault();
          togglePlayPause();
        }
      };

      window.addEventListener("keydown", handleKeyDown);
      return () => window.removeEventListener("keydown", handleKeyDown);
    }, [togglePlayPause]);

    const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
      const time = parseFloat(e.target.value);
      const video1 = video1Ref.current;
      const video2 = video2Ref.current;

      if (video1 && video2) {
        video1.currentTime = time;
        video2.currentTime = time;
        setCurrentTime(time);
      }
    };

    const formatTime = (seconds: number) => {
      const mins = Math.floor(seconds / 60);
      const secs = Math.floor(seconds % 60);
      return `${mins}:${secs.toString().padStart(2, "0")}`;
    };

    return (
      <div className="space-y-4">
        <div className="grid md:grid-cols-2 gap-4">
          {/* Video 1 */}
          <div className="flex flex-col gap-1">
            <div className="relative bg-black rounded-lg overflow-hidden max-h-[68vh]">
              <VideoStatusOverlay status={video1Status} />
              <video
                ref={video1Ref}
                src={video1Src}
                className="w-full h-full max-h-[68vh] object-contain"
                preload="metadata"
                playsInline
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onLoadStart={() => setVideo1Status("loading")}
                onError={() => {
                  setVideo1Status("error");
                  stop();
                }}
              />
            </div>
            <span className="text-xs font-mono text-muted-foreground tracking-wide">
              {participant1Label}
            </span>
          </div>

          {/* Video 2 */}
          <div className="flex flex-col gap-1">
            <div className="relative bg-black rounded-lg overflow-hidden max-h-[68vh]">
              <VideoStatusOverlay status={video2Status} />
              <video
                ref={video2Ref}
                src={video2Src}
                className="w-full h-full max-h-[68vh] object-contain"
                preload="metadata"
                playsInline
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onLoadStart={() => setVideo2Status("loading")}
                onError={() => {
                  setVideo2Status("error");
                  stop();
                }}
              />
            </div>
            <span className="text-xs font-mono text-muted-foreground tracking-wide">
              {participant2Label}
            </span>
          </div>
        </div>

        {/* Synchronized Controls */}
        <div className="p-4 border rounded-lg bg-card space-y-3">
          <div className="flex items-center gap-4">
            <button
              onClick={togglePlayPause}
              disabled={hasVideoError}
              className="p-2 rounded-lg bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50"
              aria-label={isPlaying ? "Pause" : "Play"}
            >
              {isPlaying ? <Pause size={20} /> : <Play size={20} />}
            </button>

            <div className="flex-1 flex items-center gap-3">
              <span className="text-sm font-mono">
                {formatTime(currentTime)}
              </span>
              <input
                type="range"
                aria-label="Seek video"
                min="0"
                max={duration || 0}
                step="0.1"
                value={currentTime}
                onChange={handleSeek}
                disabled={hasVideoError}
                className="flex-1"
              />
              <span className="text-sm font-mono">{formatTime(duration)}</span>
            </div>
          </div>
        </div>
      </div>
    );
  },
);

SynchronizedVideoPlayer.displayName = "SynchronizedVideoPlayer";
