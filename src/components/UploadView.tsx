import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Film,
  Hash,
  Music2,
  Pause,
  Play,
  Square,
  Trash2,
  Upload,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Creator } from '../types';
import { captureVideoThumbnail, formatDuration, parseHashtags } from '../lib/format';

export interface PublishVideoPayload {
  blob: Blob;
  previewUrl: string;
  posterUrl?: string;
  durationSec: number;
  caption: string;
  hashtags: string[];
  soundName: string;
}

interface UploadViewProps {
  currentUser: Creator;
  onPublish: (payload: PublishVideoPayload) => Promise<void>;
  onCancel: () => void;
}

const SUGGESTED_TAGS = ['nightvibes', 'cinematic', 'bts', 'streetstyle', 'music', 'travel'];

export function UploadView({ currentUser, onPublish, onCancel }: UploadViewProps) {
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const liveCameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordIntervalRef = useRef<number | null>(null);

  const [selectedBlob, setSelectedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileMeta, setFileMeta] = useState<{ name: string; sizeMb: string } | null>(null);
  const [previewPlaying, setPreviewPlaying] = useState(true);
  const [previewMuted, setPreviewMuted] = useState(true);

  const [caption, setCaption] = useState('');
  const [hashtagsRaw, setHashtagsRaw] = useState('');
  const [soundName, setSoundName] = useState(`Original Sound — @${currentUser.handle}`);
  const [isPublishing, setIsPublishing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Live in-browser camera recording state
  const [isCameraModalOpen, setIsCameraModalOpen] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  const stopLiveCamera = () => {
    if (recordIntervalRef.current) {
      window.clearInterval(recordIntervalRef.current);
      recordIntervalRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    setIsRecording(false);
    setRecordSeconds(0);
    setIsCameraModalOpen(false);
  };

  useEffect(() => {
    return () => {
      stopLiveCamera();
    };
  }, []);

  const attachBlob = (blob: Blob, label: string) => {
    setErrorMsg(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    const url = URL.createObjectURL(blob);
    setSelectedBlob(blob);
    setPreviewUrl(url);
    setPreviewPlaying(true);
    setFileMeta({
      name: label,
      sizeMb: `${(blob.size / (1024 * 1024)).toFixed(1)} MB`,
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      setErrorMsg('Please select a valid video file (MP4, MOV, or WebM).');
      return;
    }
    attachBlob(file, file.name);
    e.target.value = '';
  };

  const handleOpenLiveRecorder = async () => {
    setErrorMsg(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      // Fall back to native mobile capture input
      cameraInputRef.current?.click();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 1280 } },
        audio: true,
      });
      mediaStreamRef.current = stream;
      setIsCameraModalOpen(true);
      window.setTimeout(() => {
        if (liveCameraVideoRef.current) {
          liveCameraVideoRef.current.srcObject = stream;
          liveCameraVideoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      // Permission denied or camera unavailable -> trigger native file capture input
      cameraInputRef.current?.click();
    }
  };

  const startRecording = () => {
    const stream = mediaStreamRef.current;
    if (!stream || typeof MediaRecorder === 'undefined') {
      setErrorMsg('Direct camera recording is not supported in this browser. Select a file instead.');
      stopLiveCamera();
      return;
    }

    recordedChunksRef.current = [];
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : MediaRecorder.isTypeSupported('video/webm')
        ? 'video/webm'
        : '';

    const recorder = mimeType
      ? new MediaRecorder(stream, { mimeType })
      : new MediaRecorder(stream);

    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) {
        recordedChunksRef.current.push(ev.data);
      }
    };

    recorder.onstop = () => {
      const chunks = recordedChunksRef.current;
      if (chunks.length > 0) {
        const recordedBlob = new Blob(chunks, { type: recorder.mimeType || 'video/webm' });
        attachBlob(recordedBlob, `Camera Recording ${new Date().toLocaleTimeString()}`);
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }
      setIsRecording(false);
      setIsCameraModalOpen(false);
    };

    mediaRecorderRef.current = recorder;
    recorder.start(200);
    setIsRecording(true);
    setRecordSeconds(0);

    recordIntervalRef.current = window.setInterval(() => {
      setRecordSeconds((prev) => {
        if (prev >= 59) {
          recorder.stop();
          if (recordIntervalRef.current) window.clearInterval(recordIntervalRef.current);
          return 60;
        }
        return prev + 1;
      });
    }, 1000);
  };

  const stopRecording = () => {
    if (recordIntervalRef.current) {
      window.clearInterval(recordIntervalRef.current);
      recordIntervalRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const clearSelection = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedBlob(null);
    setPreviewUrl(null);
    setFileMeta(null);
  };

  const toggleSuggestedTag = (tag: string) => {
    const currentTags = parseHashtags(hashtagsRaw);
    if (currentTags.includes(tag)) {
      const remaining = currentTags.filter((t) => t !== tag);
      setHashtagsRaw(remaining.map((t) => `#${t}`).join(' '));
    } else {
      setHashtagsRaw([...currentTags, tag].map((t) => `#${t}`).join(' '));
    }
  };

  const togglePreviewPlay = () => {
    const el = previewVideoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
      setPreviewPlaying(true);
    } else {
      el.pause();
      setPreviewPlaying(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBlob || !previewUrl) {
      setErrorMsg('Select or record a video before publishing.');
      return;
    }

    setIsPublishing(true);
    setErrorMsg(null);
    try {
      const { posterUrl, durationSec } = await captureVideoThumbnail(previewUrl);
      const parsedTags = parseHashtags(hashtagsRaw);

      await onPublish({
        blob: selectedBlob,
        previewUrl,
        posterUrl,
        durationSec,
        caption: caption.trim() || 'New video',
        hashtags: parsedTags,
        soundName: soundName.trim() || `Original Sound — @${currentUser.handle}`,
      });
    } catch {
      setErrorMsg('Could not publish this video. Please try another clip.');
      setIsPublishing(false);
    }
  };

  const activeTags = parseHashtags(hashtagsRaw);

  return (
    <div className="h-full w-full overflow-y-auto bg-[#18191a] pb-8 lg:bg-zinc-950 lg:pb-10">
      {/* Hidden Native Gallery & Device Camera Inputs */}
      <input
        ref={galleryInputRef}
        type="file"
        accept="video/*"
        onChange={handleFileChange}
        className="hidden"
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="video/*"
        capture="environment"
        onChange={handleFileChange}
        className="hidden"
      />

      <div className="mx-auto max-w-5xl px-4 pt-4 sm:px-6 lg:px-8 lg:pt-8">
        {/* Page Header */}
        <header className="mb-5 flex items-center justify-between border-b border-[#3e4042]/80 pb-4 lg:border-zinc-800/80">
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-white sm:text-2xl">
              Create Post
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              Upload a vertical clip from your device or record directly with your camera.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[40px] rounded-xl px-4 py-2 text-sm font-medium text-zinc-400 transition-colors hover:bg-zinc-900 hover:text-white"
          >
            Cancel
          </button>
        </header>

        {/* Main 2-Column Creator Studio Layout */}
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left Column: Video Capture / Live Preview Stage */}
          <div className="lg:col-span-5">
            <div className="relative mx-auto aspect-[9/16] max-h-[540px] w-full max-w-[320px] overflow-hidden rounded-3xl border border-zinc-800 bg-zinc-900/70 lg:max-w-none">
              {previewUrl ? (
                <>
                  <video
                    ref={previewVideoRef}
                    src={previewUrl}
                    autoPlay
                    loop
                    playsInline
                    muted={previewMuted}
                    onClick={togglePreviewPlay}
                    className="h-full w-full cursor-pointer object-cover"
                  />

                  {/* Top Controls over Preview */}
                  <div className="absolute inset-x-3 top-3 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={clearSelection}
                      aria-label="Remove selected video"
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-zinc-200 backdrop-blur-md transition-colors hover:bg-black/80 hover:text-white"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={togglePreviewPlay}
                        aria-label={previewPlaying ? 'Pause preview' : 'Play preview'}
                        className="flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md hover:bg-black/80"
                      >
                        {previewPlaying ? (
                          <Pause className="h-4 w-4" />
                        ) : (
                          <Play className="ml-0.5 h-4 w-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewMuted((m) => !m)}
                        aria-label={previewMuted ? 'Unmute preview' : 'Mute preview'}
                        className="flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md hover:bg-black/80"
                      >
                        {previewMuted ? (
                          <VolumeX className="h-4 w-4" />
                        ) : (
                          <Volume2 className="h-4 w-4 text-[#00f2ea]" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Bottom Scrim Metadata Preview */}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent p-4">
                    <p className="font-display text-xs font-bold text-white">
                      @{currentUser.handle}
                    </p>
                    <p className="mt-1 line-clamp-2 text-xs text-zinc-200">
                      {caption.trim() || 'Your caption preview appears here...'}
                    </p>
                    <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#00f2ea]">
                      <Music2 className="h-3 w-3 shrink-0" />
                      <span className="truncate">{soundName || 'Original Sound'}</span>
                    </div>
                  </div>
                </>
              ) : (
                /* Empty Drop/Pick State */
                <div className="flex h-full flex-col items-center justify-center p-6 text-center">
                  <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-zinc-800/80 text-[#00f2ea]">
                    <Film className="h-8 w-8" />
                  </div>
                  <h2 className="font-display text-base font-bold text-white">
                    Add your vertical clip
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                    MP4, MOV, or WebM · Vertical 9:16 looks best in the full-screen feed.
                  </p>

                  <div className="mt-6 flex w-full flex-col gap-3">
                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 active:scale-[0.98]"
                    >
                      <Upload className="h-4 w-4" />
                      Choose from Gallery
                    </button>

                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-zinc-800 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-700 active:scale-[0.98]"
                    >
                      <Camera className="h-4 w-4 text-[#ff2e63]" />
                      Device Camera Capture
                    </button>

                    <button
                      type="button"
                      onClick={handleOpenLiveRecorder}
                      className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-2 text-xs font-semibold text-zinc-300 transition-colors hover:border-zinc-700 hover:text-white"
                    >
                      <Video className="h-3.5 w-3.5 text-[#00f2ea]" />
                      Record Live in Browser
                    </button>
                  </div>
                </div>
              )}
            </div>

            {fileMeta && (
              <div className="mt-3 flex items-center justify-between px-1 text-xs text-zinc-400">
                <span className="truncate pr-3">{fileMeta.name}</span>
                <span className="shrink-0 tabular-nums">{fileMeta.sizeMb}</span>
              </div>
            )}
          </div>

          {/* Right Column: Caption, Hashtags, Sound Name & Publish */}
          <div className="flex flex-col justify-between gap-6 lg:col-span-7">
            <div className="space-y-6">
              {/* Caption */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label htmlFor="upload-caption" className="text-sm font-semibold text-zinc-100">
                    Caption
                  </label>
                  <span className="text-xs tabular-nums text-zinc-500">
                    {caption.length}/220
                  </span>
                </div>
                <textarea
                  id="upload-caption"
                  rows={4}
                  maxLength={220}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Describe your clip, add context, or shout out a collaborator..."
                  className="w-full resize-none rounded-2xl border border-zinc-800 bg-zinc-900/90 px-4 py-3 text-sm text-white placeholder:text-zinc-500 focus:border-[#00f2ea]/60 focus:outline-none"
                />
              </div>

              {/* Hashtags */}
              <div>
                <label
                  htmlFor="upload-hashtags"
                  className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-zinc-100"
                >
                  <Hash className="h-4 w-4 text-[#00f2ea]" />
                  Hashtags
                </label>
                <input
                  id="upload-hashtags"
                  type="text"
                  value={hashtagsRaw}
                  onChange={(e) => setHashtagsRaw(e.target.value)}
                  placeholder="#cinematic #streetstyle #nightvibes"
                  className="h-12 w-full rounded-xl border border-zinc-800 bg-zinc-900/90 px-4 text-sm text-white placeholder:text-zinc-500 focus:border-[#00f2ea]/60 focus:outline-none"
                />
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  {SUGGESTED_TAGS.map((tag) => {
                    const selected = activeTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleSuggestedTag(tag)}
                        className={`min-h-[34px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                          selected
                            ? 'bg-[#00f2ea]/15 text-[#00f2ea] ring-1 ring-[#00f2ea]/40'
                            : 'bg-zinc-900 text-zinc-400 ring-1 ring-zinc-800 hover:text-zinc-200'
                        }`}
                      >
                        #{tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Sound Name */}
              <div>
                <label
                  htmlFor="upload-sound"
                  className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-zinc-100"
                >
                  <Music2 className="h-4 w-4 text-[#ff2e63]" />
                  Sound Name
                </label>
                <input
                  id="upload-sound"
                  type="text"
                  maxLength={80}
                  value={soundName}
                  onChange={(e) => setSoundName(e.target.value)}
                  placeholder={`Original Sound — @${currentUser.handle}`}
                  className="h-12 w-full rounded-xl border border-zinc-800 bg-zinc-900/90 px-4 text-sm text-white placeholder:text-zinc-500 focus:border-[#ff2e63]/60 focus:outline-none"
                />
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
                >
                  {errorMsg}
                </div>
              )}
            </div>

            {/* Publish Action Footer */}
            <div className="flex flex-col gap-3 border-t border-zinc-800/80 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-zinc-400">
                Publishes immediately to the top of your For You feed and Profile grid.
              </p>
              <button
                type="submit"
                disabled={!selectedBlob || isPublishing}
                className="flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#ff2e63] px-7 py-3 text-sm font-bold text-white shadow-lg shadow-[#ff2e63]/20 transition-all hover:bg-[#ff4274] active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500 disabled:shadow-none"
              >
                {isPublishing ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                    <span>Publishing...</span>
                  </>
                ) : (
                  <>
                    <Check className="h-4 w-4 stroke-[2.5]" />
                    <span>Publish Video</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Live In-Browser Camera Recorder Modal */}
      {isCameraModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 p-4 backdrop-blur-md">
          <div className="relative flex aspect-[9/16] max-h-[88dvh] w-full max-w-sm flex-col overflow-hidden rounded-3xl bg-black ring-1 ring-zinc-800">
            <video
              ref={liveCameraVideoRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full -scale-x-100 object-cover"
            />

            <div className="absolute inset-x-4 top-4 flex items-center justify-between">
              <span className="rounded-lg bg-black/60 px-3 py-1.5 text-xs font-semibold tabular-nums text-white backdrop-blur-md">
                {isRecording ? `REC · ${formatDuration(recordSeconds)}` : 'Camera Ready'}
              </span>
              <button
                type="button"
                onClick={stopLiveCamera}
                className="min-h-[36px] rounded-lg bg-black/60 px-3 py-1.5 text-xs font-semibold text-zinc-200 backdrop-blur-md hover:bg-black/80"
              >
                Close
              </button>
            </div>

            <div className="absolute inset-x-0 bottom-6 flex items-center justify-center">
              {!isRecording ? (
                <button
                  type="button"
                  onClick={startRecording}
                  aria-label="Start recording"
                  className="flex h-18 w-18 items-center justify-center rounded-full border-4 border-white/85 p-1.5 transition-transform active:scale-90"
                >
                  <span className="h-full w-full rounded-full bg-[#ff2e63]" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopRecording}
                  aria-label="Stop recording"
                  className="flex h-18 w-18 items-center justify-center rounded-full border-4 border-[#ff2e63] bg-black/40 text-[#ff2e63] transition-transform active:scale-90"
                >
                  <Square className="h-7 w-7 fill-[#ff2e63]" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
