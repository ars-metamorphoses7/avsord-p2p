import { useCallback, useEffect, useRef, useState } from 'react';
import { PixelIcon } from './Win98Icons.jsx';
import { useEscapeKey } from '../hooks/useEscapeKey.js';
import { coverFrameStyle, DEFAULT_COVER_FRAME, MAX_COVER_ZOOM, MIN_COVER_ZOOM, normalizeCoverFrame, panCoverFrame } from '../media/profileImages.js';

const ZOOM_STEP = 1.15;
const POSITIONS = [
  { x: 0, y: 0, label: 'Canto superior esquerdo', icon: '↖' },
  { x: 50, y: 0, label: 'Topo', icon: '↑' },
  { x: 100, y: 0, label: 'Canto superior direito', icon: '↗' },
  { x: 0, y: 50, label: 'Esquerda', icon: '←' },
  { x: 50, y: 50, label: 'Centro', icon: '•' },
  { x: 100, y: 50, label: 'Direita', icon: '→' },
  { x: 0, y: 100, label: 'Canto inferior esquerdo', icon: '↙' },
  { x: 50, y: 100, label: 'Base', icon: '↓' },
  { x: 100, y: 100, label: 'Canto inferior direito', icon: '↘' },
];
const ARROW_NUDGE = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

// Lets the user drag and zoom the cover to choose the visible part. The same
// focal point + zoom is applied to the 3:1 profile banner and the call tiles.
export function CoverFrameEditor({ cover, frame: initialFrame, onCancel, onSave }) {
  const [frame, setFrame] = useState(() => normalizeCoverFrame(initialFrame));
  const [natural, setNatural] = useState({ width: 0, height: 0 });
  const boxRef = useRef(null);
  const dragRef = useRef(null);

  useEscapeKey(true, onCancel);

  const measure = () => {
    const box = boxRef.current?.getBoundingClientRect();
    return { boxWidth: box?.width || 0, boxHeight: box?.height || 0, imageWidth: natural.width, imageHeight: natural.height };
  };

  const startDrag = (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = { x: event.clientX, y: event.clientY };
  };

  const moveDrag = (event) => {
    const start = dragRef.current;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    dragRef.current = { x: event.clientX, y: event.clientY };
    const metrics = measure();
    setFrame((current) => panCoverFrame(current, dx, dy, metrics));
  };

  const endDrag = () => { dragRef.current = null; };

  const changeZoom = useCallback((zoom) => setFrame((current) => normalizeCoverFrame({ ...current, zoom })), []);
  const stepZoom = useCallback((factor) => setFrame((current) => normalizeCoverFrame({ ...current, zoom: current.zoom * factor })), []);
  const moveTo = useCallback((x, y) => setFrame((current) => normalizeCoverFrame({ ...current, x, y })), []);

  // Arrows nudge the framing like a drag (Shift for bigger steps); +/- zoom.
  const handleFrameKey = (event) => {
    const nudge = ARROW_NUDGE[event.key];
    if (nudge) {
      event.preventDefault();
      const step = event.shiftKey ? 10 : 2;
      // Moving the focal point the opposite way matches "dragging the image".
      setFrame((current) => normalizeCoverFrame({ ...current, x: current.x - nudge[0] * step, y: current.y - nudge[1] * step }));
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      stepZoom(ZOOM_STEP);
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      stepZoom(1 / ZOOM_STEP);
    }
  };

  // React wheel listeners are passive; a native one can stop the page scroll.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return undefined;
    const wheelZoom = (event) => {
      event.preventDefault();
      setFrame((current) => normalizeCoverFrame({ ...current, zoom: current.zoom * (event.deltaY < 0 ? 1.08 : 1 / 1.08) }));
    };
    box.addEventListener('wheel', wheelZoom, { passive: false });
    return () => box.removeEventListener('wheel', wheelZoom);
  }, []);

  const imageStyle = coverFrameStyle(frame);

  return (
    <div className="cover-editor-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
      <section className="cover-editor-dialog" role="dialog" aria-modal="true" aria-labelledby="cover-editor-title" onMouseDown={(event) => event.stopPropagation()}>
        <div className="profile-settings-titlebar">
          <div className="profile-settings-titlebar-label"><PixelIcon name="camera" size={16} /><strong id="cover-editor-title">Ajustar capa</strong></div>
          <button type="button" className="win98-close-control" aria-label="Fechar ajuste da capa" onClick={onCancel}>×</button>
        </div>
        <div className="cover-editor-body">
          <small className="cover-editor-hint">Arraste a imagem (ou use as setas do teclado) para enquadrar. Use o zoom ou a roda do mouse para aproximar.</small>
          <div
            ref={boxRef}
            className="cover-editor-frame"
            tabIndex={0}
            aria-label="Área de enquadramento da capa"
            onKeyDown={handleFrameKey}
            onPointerDown={startDrag}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            <img
              src={cover}
              alt=""
              draggable={false}
              style={imageStyle}
              onLoad={(event) => setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
            />
          </div>
          <div className="cover-editor-controls">
            <fieldset className="cover-editor-positions">
              <legend>Posição</legend>
              <div className="cover-editor-position-grid">
                {POSITIONS.map((position) => (
                  <button
                    type="button"
                    key={position.label}
                    className={frame.x === position.x && frame.y === position.y ? 'is-selected' : ''}
                    aria-label={position.label}
                    aria-pressed={frame.x === position.x && frame.y === position.y}
                    title={position.label}
                    onClick={() => moveTo(position.x, position.y)}
                  >{position.icon}</button>
                ))}
              </div>
            </fieldset>
            <div className="cover-editor-sliders">
              <div className="cover-editor-zoom">
                <span>Zoom</span>
                <button type="button" aria-label="Diminuir zoom" title="Diminuir zoom" disabled={frame.zoom <= MIN_COVER_ZOOM} onClick={() => stepZoom(1 / ZOOM_STEP)}>−</button>
                <input
                  type="range"
                  min={MIN_COVER_ZOOM}
                  max={MAX_COVER_ZOOM}
                  step="0.01"
                  value={frame.zoom}
                  aria-label="Zoom da capa"
                  onChange={(event) => changeZoom(Number(event.target.value))}
                />
                <button type="button" aria-label="Aumentar zoom" title="Aumentar zoom" disabled={frame.zoom >= MAX_COVER_ZOOM} onClick={() => stepZoom(ZOOM_STEP)}>+</button>
                <output>{Math.round(frame.zoom * 100)}%</output>
              </div>
              <div className="cover-editor-readout">Foco: {Math.round(frame.x)}% horizontal · {Math.round(frame.y)}% vertical</div>
              <div className="cover-editor-quick">
                <button type="button" className="dialog-secondary" onClick={() => moveTo(50, 50)}>Centralizar</button>
                <button type="button" className="dialog-secondary" onClick={() => changeZoom(1)}>Preencher</button>
                <button type="button" className="dialog-secondary" onClick={() => setFrame({ ...DEFAULT_COVER_FRAME })}>Restaurar</button>
              </div>
            </div>
          </div>
          <div className="cover-editor-previews">
            <span>Na chamada:</span>
            <div className="cover-editor-preview cover-editor-preview-wide"><img src={cover} alt="" draggable={false} style={imageStyle} /></div>
            <div className="cover-editor-preview cover-editor-preview-tall"><img src={cover} alt="" draggable={false} style={imageStyle} /></div>
          </div>
        </div>
        <div className="profile-settings-actions">
          <button type="button" className="dialog-primary" onClick={() => onSave(frame)}><PixelIcon name="check" size={14} /> Salvar</button>
          <button type="button" className="dialog-secondary" onClick={onCancel}>Cancelar</button>
        </div>
      </section>
    </div>
  );
}
