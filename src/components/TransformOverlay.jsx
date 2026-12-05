import React, { useState, useEffect, useRef, useCallback } from 'react';
import { computeSnapAlignment } from '../utils/transformUtils';

const HANDLES = [
  { id: 'nw', cursor: 'nwse-resize', position: 'top-0 left-0 -translate-x-1/2 -translate-y-1/2' },
  { id: 'n',  cursor: 'ns-resize',   position: 'top-0 left-1/2 -translate-x-1/2 -translate-y-1/2' },
  { id: 'ne', cursor: 'nesw-resize', position: 'top-0 right-0 translate-x-1/2 -translate-y-1/2' },
  { id: 'e',  cursor: 'ew-resize',   position: 'top-1/2 right-0 translate-x-1/2 -translate-y-1/2' },
  { id: 'se', cursor: 'nwse-resize', position: 'bottom-0 right-0 translate-x-1/2 translate-y-1/2' },
  { id: 's',  cursor: 'ns-resize',   position: 'bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2' },
  { id: 'sw', cursor: 'nesw-resize', position: 'bottom-0 left-0 -translate-x-1/2 translate-y-1/2' },
  { id: 'w',  cursor: 'ew-resize',   position: 'top-1/2 left-0 -translate-x-1/2 -translate-y-1/2' }
];

export default function TransformOverlay({
  box,
  setBox,
  offscreenCanvas,
  onCommit,
  onCancel,
  zoom,
  hidePreviewCanvas = false,
  snapEnabled = true,
  guides = [],
  targetBoundsList = [],
  canvasWidth = 800,
  canvasHeight = 500,
  onSmartGuidesChange
}) {
  const [dragState, setDragState] = useState(null);
  const [lockRatio, setLockRatio] = useState(false);
  const contentCanvasRef = useRef(null);

  // Render content onto the local transform preview canvas (only when not composited by CanvasViewport)
  useEffect(() => {
    if (!hidePreviewCanvas && contentCanvasRef.current && offscreenCanvas) {
      const canvas = contentCanvasRef.current;
      canvas.width = offscreenCanvas.width;
      canvas.height = offscreenCanvas.height;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(offscreenCanvas, 0, 0);
    }
  }, [offscreenCanvas, hidePreviewCanvas]);

  // Pointer Down on Move or Handle
  const handlePointerDown = (e, type) => {
    e.stopPropagation();
    e.preventDefault();

    setDragState({
      type, // 'move' | handle id
      startX: e.clientX,
      startY: e.clientY,
      origBox: { ...box },
      aspectRatio: box.width / Math.max(1, box.height)
    });

    if (e.currentTarget.setPointerCapture) {
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  // Pointer Move
  const handlePointerMove = useCallback((e) => {
    if (!dragState) return;

    const scaleFactor = zoom / 100;
    const dx = (e.clientX - dragState.startX) / scaleFactor;
    const dy = (e.clientY - dragState.startY) / scaleFactor;
    const orig = dragState.origBox;

    let newX = orig.x;
    let newY = orig.y;
    let newW = orig.width;
    let newH = orig.height;

    const isProportional = e.shiftKey || lockRatio;
    const aspectRatio = dragState.aspectRatio || orig.width / Math.max(1, orig.height);

    const applyProportional = (type, widthVal, heightVal, preferHeight = false) => {
      let w = widthVal;
      let h = heightVal;
      let x = orig.x;
      let y = orig.y;

      if (type === 'se') {
        if (preferHeight) w = Math.max(10, Math.round(h * aspectRatio));
        else h = Math.max(10, Math.round(w / aspectRatio));
      } else if (type === 'sw') {
        if (preferHeight) w = Math.max(10, Math.round(h * aspectRatio));
        else h = Math.max(10, Math.round(w / aspectRatio));
        x = orig.x + (orig.width - w);
      } else if (type === 'nw') {
        if (preferHeight) w = Math.max(10, Math.round(h * aspectRatio));
        else h = Math.max(10, Math.round(w / aspectRatio));
        x = orig.x + (orig.width - w);
        y = orig.y + (orig.height - h);
      } else if (type === 'ne') {
        if (preferHeight) w = Math.max(10, Math.round(h * aspectRatio));
        else h = Math.max(10, Math.round(w / aspectRatio));
        y = orig.y + (orig.height - h);
      } else if (type === 'n') {
        w = Math.max(10, Math.round(h * aspectRatio));
        x = orig.x + (orig.width - w) / 2;
        y = orig.y + (orig.height - h);
      } else if (type === 's') {
        w = Math.max(10, Math.round(h * aspectRatio));
        x = orig.x + (orig.width - w) / 2;
      } else if (type === 'w') {
        h = Math.max(10, Math.round(w / aspectRatio));
        x = orig.x + (orig.width - w);
        y = orig.y + (orig.height - h) / 2;
      } else if (type === 'e') {
        h = Math.max(10, Math.round(w / aspectRatio));
        y = orig.y + (orig.height - h) / 2;
      }

      return { x, y, width: w, height: h };
    };

    if (dragState.type === 'move') {
      newX = Math.round(orig.x + dx);
      newY = Math.round(orig.y + dy);
    } else {
      switch (dragState.type) {
        case 'se':
          newW = Math.max(10, orig.width + dx);
          newH = Math.max(10, orig.height + dy);
          break;
        case 's':
          newH = Math.max(10, orig.height + dy);
          break;
        case 'sw':
          newW = Math.max(10, orig.width - dx);
          newX = orig.x + (orig.width - newW);
          newH = Math.max(10, orig.height + dy);
          break;
        case 'w':
          newW = Math.max(10, orig.width - dx);
          newX = orig.x + (orig.width - newW);
          break;
        case 'nw':
          newW = Math.max(10, orig.width - dx);
          newH = Math.max(10, orig.height - dy);
          newX = orig.x + (orig.width - newW);
          newY = orig.y + (orig.height - newH);
          break;
        case 'n':
          newH = Math.max(10, orig.height - dy);
          newY = orig.y + (orig.height - newH);
          break;
        case 'ne':
          newW = Math.max(10, orig.width + dx);
          newH = Math.max(10, orig.height - dy);
          newY = orig.y + (orig.height - newH);
          break;
        case 'e':
          newW = Math.max(10, orig.width + dx);
          break;
        default:
          break;
      }

      if (isProportional) {
        const preferH = dragState.type === 'n' || dragState.type === 's';
        const constrained = applyProportional(dragState.type, newW, newH, preferH);
        newX = constrained.x;
        newY = constrained.y;
        newW = constrained.width;
        newH = constrained.height;
      }
    }

    const bypassSnap = e.ctrlKey || e.metaKey || e.altKey;
    if (snapEnabled && !bypassSnap) {
      const threshold = 6 / Math.max(0.1, scaleFactor);
      const snap = computeSnapAlignment(
        { x: newX, y: newY, width: newW, height: newH },
        targetBoundsList,
        guides,
        canvasWidth,
        canvasHeight,
        threshold,
        dragState.type
      );

      let guidesToShow = snap.activeSmartGuides;

      if (dragState.type === 'move') {
        newX = snap.snappedX;
        newY = snap.snappedY;
      } else {
        if (snap.dx !== 0) {
          if (dragState.type.includes('e')) {
            newW = Math.max(10, newW + snap.dx);
          } else if (dragState.type.includes('w')) {
            const rightEdge = newX + newW;
            newX += snap.dx;
            newW = Math.max(10, rightEdge - newX);
          }
        }
        if (snap.dy !== 0) {
          if (dragState.type.includes('s')) {
            newH = Math.max(10, newH + snap.dy);
          } else if (dragState.type.includes('n')) {
            const bottomEdge = newY + newH;
            newY += snap.dy;
            newH = Math.max(10, bottomEdge - newY);
          }
        }
        if (isProportional && (snap.dx !== 0 || snap.dy !== 0)) {
          const preferH =
            snap.dx === 0 ||
            dragState.type === 'n' ||
            dragState.type === 's' ||
            (snap.dy !== 0 && Math.abs(snap.dy) < Math.abs(snap.dx));
          const constrained = applyProportional(dragState.type, newW, newH, preferH);
          newX = constrained.x;
          newY = constrained.y;
          newW = constrained.width;
          newH = constrained.height;
          guidesToShow = guidesToShow.filter((g) =>
            preferH ? g.orientation === 'horizontal' : g.orientation === 'vertical'
          );
        }
      }

      onSmartGuidesChange?.(guidesToShow);
    } else {
      onSmartGuidesChange?.([]);
    }

    setBox({
      x: Math.round(newX),
      y: Math.round(newY),
      width: Math.round(newW),
      height: Math.round(newH)
    });
  }, [
    dragState,
    zoom,
    lockRatio,
    setBox,
    snapEnabled,
    targetBoundsList,
    guides,
    canvasWidth,
    canvasHeight,
    onSmartGuidesChange
  ]);

  const handlePointerUp = () => {
    setDragState(null);
    onSmartGuidesChange?.([]);
  };

  // Keyboard shortcut listeners (Enter to commit, Esc to cancel)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        onSmartGuidesChange?.([]);
        onCommit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onSmartGuidesChange?.([]);
        onCancel();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onCommit, onCancel, onSmartGuidesChange]);

  if (!box) return null;

  return (
    <div
      className={`absolute inset-0 z-40 select-none ${dragState ? 'pointer-events-auto' : 'pointer-events-none'}`}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      {/* Interactive Transform Bounding Box */}
      <div
        style={{
          left: `${box.x}px`,
          top: `${box.y}px`,
          width: `${box.width}px`,
          height: `${box.height}px`
        }}
        className="absolute border border-[#1473e6] shadow-xl pointer-events-auto cursor-move"
        onPointerDown={(e) => handlePointerDown(e, 'move')}
      >
        {/* Live Scaled Content Canvas (optional fallback) */}
        {!hidePreviewCanvas && (
          <canvas
            ref={contentCanvasRef}
            className="w-full h-full block cursor-move pointer-events-none"
            style={{ imageRendering: 'auto' }}
          />
        )}

        {/* 8 Resize Handles */}
        {HANDLES.map((h) => (
          <div
            key={h.id}
            onPointerDown={(e) => handlePointerDown(e, h.id)}
            style={{ cursor: h.cursor }}
            className={`absolute w-2.5 h-2.5 bg-white border border-[#1473e6] rounded-[1px] shadow-sm transition-transform hover:scale-125 z-50 ${h.position}`}
          />
        ))}

        {/* Floating Action Bar */}
        <div
          className="absolute -bottom-9 left-1/2 -translate-x-1/2 flex items-center gap-2 bg-[#202020]/95 backdrop-blur border border-[#383838] rounded-[2px] px-2.5 py-0.5 text-[11px] text-zinc-200 shadow-2xl whitespace-nowrap z-50 font-sans pointer-events-auto cursor-default"
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <span className="font-mono text-[10px] text-zinc-400">
            {box.width} × {box.height} px
          </span>

          <label
            htmlFor="transform-lock-ratio"
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            className="flex items-center gap-1 cursor-pointer text-[10px] text-zinc-300 select-none"
          >
            <input
              id="transform-lock-ratio"
              type="checkbox"
              checked={lockRatio}
              onChange={(e) => setLockRatio(e.target.checked)}
              className="rounded-[1px] accent-[#1473e6] w-3 h-3 cursor-pointer"
            />
            <span>Lock Ratio</span>
          </label>

          <div className="w-[1px] h-3 bg-[#3a3a3a]" />

          <button
            onClick={onCommit}
            className="px-2 py-0.5 rounded-[1px] bg-[#1473e6] hover:bg-[#0d66d0] text-white font-medium text-[10px] flex items-center gap-1 shadow-sm transition"
            title="Commit Transformation (Enter)"
          >
            ✔ Apply
          </button>

          <button
            onClick={onCancel}
            className="px-1.5 py-0.5 rounded-[1px] text-zinc-300 hover:text-white hover:bg-[#383838] border border-[#3a3a3a] text-[10px] transition"
            title="Cancel (Esc)"
          >
            ✖ Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
