import { useCallback, useEffect, useRef, useState } from 'react';
import { PixelIcon } from './Win98Icons.jsx';
import { coverFrameStyle } from '../media/profileImages.js';
import { startVideoFrameCollector } from '../media/videoFrameCollector.js';

const MIN_STREAM_ZOOM = 1;
const MAX_STREAM_ZOOM = 4;
const STREAM_ZOOM_STEP = 0.25;

function telemetryStore() {
  if (!new URLSearchParams(window.location.search).has('streamTelemetry')) return null;
  globalThis.__jumpStreamTelemetry ||= { version: 1, capture: null, events: [], render: {} };
  return globalThis.__jumpStreamTelemetry;
}

export function MediaElement({ stream, muted = false, volume = 1, sinkId = '', className = '', showVideo, diagnosticsSession = null }) {
  const mediaRef = useRef(null);
  const hasVideo = showVideo ?? Boolean(stream?.getVideoTracks?.().length);

  useEffect(() => {
    if (!mediaRef.current || !stream) return undefined;
    const media = mediaRef.current;
    media.srcObject = stream;
    const play = () => media.play?.().catch(() => {});
    media.addEventListener('loadedmetadata', play);
    play();
    return () => {
      media.removeEventListener('loadedmetadata', play);
      media.srcObject = null;
    };
  }, [stream, hasVideo]);

  useEffect(() => {
    const media = mediaRef.current;
    if (!media) return;
    media.muted = Boolean(muted);
    media.volume = muted ? 0 : Math.max(0, Math.min(1, Number(volume) || 0));
  }, [stream, hasVideo, muted, volume]);

  useEffect(() => {
    const media = mediaRef.current;
    if (media && typeof media.setSinkId === 'function') media.setSinkId(sinkId || '').catch(() => {});
  }, [stream, hasVideo, sinkId]);

  useEffect(() => {
    const media = mediaRef.current;
    if (!media || !stream) return undefined;
    const store = hasVideo ? telemetryStore() : null;
    const stopVideoFrameCollector = hasVideo ? startVideoFrameCollector({
      media,
      streamId: stream.id || 'unknown-video-stream',
      store,
      diagnosticsSession,
    }) : undefined;
    return () => {
      stopVideoFrameCollector?.();
    };
  }, [stream, hasVideo, diagnosticsSession]);

  if (!stream) return null;
  const props = {
    ref: mediaRef,
    className: `${className} ${hasVideo ? 'media-visible' : 'media-audio-only'}`,
    autoPlay: true,
    playsInline: true,
    muted,
  };
  return hasVideo ? <video {...props} /> : <audio {...props} />;
}

export function CallStreamCard({
  avatar,
  cover = '',
  coverFrame,
  diagnosticsSession,
  hasVideo,
  isDeafened,
  isFocused,
  isSelf,
  isSharing,
  isSharingAudio,
  isSpeaking,
  isWatching,
  label,
  microphoneStream,
  onContextMenu,
  onDoubleClick,
  onWatchingChange,
  screenAudioStream,
  sinkId,
  stateLabel,
  streamVolume = 1,
  videoStream,
  voiceVolume = 1,
}) {
  const showPausedShare = !isSelf && isSharing && !isWatching;
  // Default local preview off so the streamer does not spend GPU compositing
  // their own 1080p60 feed on top of a game (one click enables it anytime).
  const [localPreviewEnabled, setLocalPreviewEnabled] = useState(false);
  const showPausedPreview = isSelf && isSharing && !localPreviewEnabled;
  const showsLiveVideo = Boolean(hasVideo && !showPausedShare && !showPausedPreview);
  const [streamZoom, setStreamZoom] = useState({ scale: MIN_STREAM_ZOOM, originX: 50, originY: 50 });
  const viewportRef = useRef(null);
  const hudTimerRef = useRef(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hudVisible, setHudVisible] = useState(true);

  useEffect(() => {
    const syncFullscreen = () => {
      const active = document.fullscreenElement === viewportRef.current;
      setIsFullscreen(active);
      if (active) setHudVisible(true);
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

  useEffect(() => {
    if (isFullscreen && !showsLiveVideo) {
      document.exitFullscreen?.().catch(() => {});
    }
  }, [isFullscreen, showsLiveVideo]);

  useEffect(() => {
    if (!isFullscreen) {
      if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
      setHudVisible(true);
      return undefined;
    }
    hudTimerRef.current = setTimeout(() => setHudVisible(false), 2200);
    return () => {
      if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
    };
  }, [isFullscreen]);

  const revealFullscreenHud = useCallback(() => {
    if (!isFullscreen) return;
    setHudVisible(true);
    if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
    hudTimerRef.current = setTimeout(() => setHudVisible(false), 2200);
  }, [isFullscreen]);

  const toggleBorderlessFullscreen = useCallback((event) => {
    event?.stopPropagation?.();
    const target = viewportRef.current;
    if (!target) return;
    if (document.fullscreenElement === target) {
      document.exitFullscreen?.().catch(() => {});
      return;
    }
    target.requestFullscreen?.().catch(() => {});
  }, []);

  useEffect(() => {
    if ((!isFocused && !isFullscreen) || !isSharing || !showsLiveVideo) {
      setStreamZoom({ scale: MIN_STREAM_ZOOM, originX: 50, originY: 50 });
    }
  }, [isFocused, isFullscreen, isSharing, showsLiveVideo]);

  const changeStreamZoom = useCallback((event) => {
    if ((!isFocused && !isFullscreen) || !isSharing || !showsLiveVideo || !event.deltaY) return;
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    const originX = bounds.width > 0 ? Math.max(0, Math.min(100, ((event.clientX - bounds.left) / bounds.width) * 100)) : 50;
    const originY = bounds.height > 0 ? Math.max(0, Math.min(100, ((event.clientY - bounds.top) / bounds.height) * 100)) : 50;
    const direction = event.deltaY < 0 ? 1 : -1;
    setStreamZoom((current) => {
      const scale = Math.max(MIN_STREAM_ZOOM, Math.min(MAX_STREAM_ZOOM, Number((current.scale + direction * STREAM_ZOOM_STEP).toFixed(2))));
      return scale === MIN_STREAM_ZOOM
        ? { scale, originX: 50, originY: 50 }
        : { scale, originX, originY };
    });
  }, [isFocused, isFullscreen, isSharing, showsLiveVideo]);

  const handleViewportDoubleClick = useCallback((event) => {
    if (isFullscreen) {
      event.stopPropagation();
      document.exitFullscreen?.().catch(() => {});
      return;
    }
    onDoubleClick?.(event);
  }, [isFullscreen, onDoubleClick]);

  return (
    <article
      className={`call-stream-card ${isSelf ? 'is-self' : ''} ${isFocused ? 'is-focused' : ''} ${showPausedShare ? 'is-paused' : ''} ${showsLiveVideo ? 'has-video' : 'is-audio-only'} ${cover && !showsLiveVideo ? 'has-cover' : ''}`}
      onContextMenu={onContextMenu}
    >
      <div
        ref={viewportRef}
        className={`call-stream-viewport ${hasVideo && isSpeaking ? 'is-speaking' : ''} ${isFullscreen ? 'is-borderless-fullscreen' : ''} ${isFullscreen && !hudVisible ? 'is-hud-idle' : ''}`}
        onDoubleClick={handleViewportDoubleClick}
        onWheel={changeStreamZoom}
        onMouseMove={revealFullscreenHud}
        title={isFullscreen
          ? 'use a roda do mouse para aplicar zoom · Esc ou clique duas vezes para sair da tela cheia'
          : isFocused && isSharing
            ? 'use a roda do mouse para aplicar zoom · clique duas vezes para restaurar'
            : 'clique duas vezes para maximizar/restaurar'}
      >
        {cover && !showsLiveVideo && <img className="call-stream-cover" src={cover} alt="" aria-hidden="true" draggable={false} style={coverFrameStyle(coverFrame)} />}
        {showsLiveVideo ? (
          <div
            className="call-stream-media-frame"
            style={{
              '--stream-zoom': streamZoom.scale,
              '--stream-origin-x': `${streamZoom.originX}%`,
              '--stream-origin-y': `${streamZoom.originY}%`,
            }}
          >
            <MediaElement stream={videoStream} muted sinkId={sinkId} className="call-stream-media" showVideo diagnosticsSession={diagnosticsSession} />
          </div>
        ) : showPausedPreview ? (
          <div className="call-stream-paused">
            {avatar}
            <strong>Sua tela continua sendo transmitida</strong>
            <button type="button" onClick={event => { event.stopPropagation(); setLocalPreviewEnabled(true); }}><PixelIcon name="play" size={14} /> mostrar prévia</button>
          </div>
        ) : showPausedShare ? (
          <div className="call-stream-paused">
            {avatar}
            <strong>transmissão pausada</strong>
            <button type="button" onClick={(event) => { event.stopPropagation(); onWatchingChange?.(true); }}><PixelIcon name="play" size={14} /> assistir transmissão</button>
          </div>
        ) : (
          <div className="call-stream-audio-stage">
            {avatar}
            <strong className="call-stream-audio-name">{label}</strong>
            <small className="call-stream-audio-state">{stateLabel}</small>
          </div>
        )}

        {(showsLiveVideo || (!isSelf && isSharing && isWatching) || (isSelf && isSharing && localPreviewEnabled)) && (
          <div className={`call-stream-overlay-actions ${isFullscreen ? 'is-fullscreen-hud' : ''}`}>
            {showsLiveVideo && (
              <button
                type="button"
                className="call-stream-fullscreen-toggle"
                onClick={toggleBorderlessFullscreen}
                onDoubleClick={(event) => event.stopPropagation()}
                title={isFullscreen ? 'Sair da tela cheia sem bordas (Esc)' : 'Tela cheia sem bordas'}
              >
                <PixelIcon name={isFullscreen ? 'fullscreen-exit' : 'fullscreen'} size={14} />
                <span>{isFullscreen ? 'sair da tela cheia' : 'tela cheia'}</span>
              </button>
            )}
            {!isSelf && isSharing && isWatching && (
              <button
                type="button"
                className="call-stream-watch-toggle"
                onClick={(event) => { event.stopPropagation(); onWatchingChange?.(false); }}
                onDoubleClick={(event) => event.stopPropagation()}
                title="Parar de receber vídeo e áudio desta transmissão"
              >
                <PixelIcon name="eye-off" size={14} /> parar de assistir
              </button>
            )}
            {isSelf && isSharing && localPreviewEnabled && (
              <button
                type="button"
                className="call-stream-watch-toggle"
                onClick={event => {
                  event.stopPropagation(); setLocalPreviewEnabled(false);
                }}
                onDoubleClick={(event) => event.stopPropagation()}
                title="Ocultar a prévia neste computador para reduzir trabalho de reprodução. A transmissão continua."
              >
                <PixelIcon name="eye-off" size={14} /> ocultar prévia
              </button>
            )}
          </div>
        )}

        {!isSelf && microphoneStream && (
          <MediaElement stream={microphoneStream} muted={isDeafened} volume={voiceVolume} sinkId={sinkId} className="call-stream-audio" showVideo={false} />
        )}
        {!isSelf && screenAudioStream && isSharingAudio && isWatching && (
          <MediaElement stream={screenAudioStream} muted={isDeafened} volume={streamVolume} sinkId={sinkId} className="call-stream-audio call-stream-share-audio" showVideo={false} />
        )}
        {(isFocused || isFullscreen) && isSharing && showsLiveVideo && (
          <div className={`call-stream-zoom-indicator ${isFullscreen ? 'is-fullscreen-hud' : ''}`} aria-live="polite">
            <span>zoom {Math.round(streamZoom.scale * 100)}%</span>
            {streamZoom.scale > MIN_STREAM_ZOOM && (
              <button
                type="button"
                className="call-stream-zoom-reset"
                onClick={(event) => { event.stopPropagation(); setStreamZoom({ scale: MIN_STREAM_ZOOM, originX: 50, originY: 50 }); }}
                onDoubleClick={(event) => event.stopPropagation()}
                title="Restaurar zoom para 100%"
              >
                100%
              </button>
            )}
          </div>
        )}
        {isFullscreen && (
          <div className="call-stream-fullscreen-caption is-fullscreen-hud">
            <strong>{label}</strong>
            <small>{stateLabel} · Esc para sair</small>
          </div>
        )}
      </div>
      <div className="call-stream-caption"><strong>{label}</strong><small>{stateLabel}</small></div>
    </article>
  );
}
