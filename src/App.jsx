import React, { useState, useRef, useEffect, useCallback } from 'react';
import Header from './components/Header';
import Toolbar from './components/Toolbar';
import ToolOptionsBar from './components/ToolOptionsBar';
import CanvasViewport from './components/CanvasViewport';
import RightSidebar from './components/RightSidebar';
import ImportImageModal from './components/ImportImageModal';
import ExportModal from './components/ExportModal';
import ColorPickerModal from './components/ColorPickerModal';
import ImageSizeModal from './components/ImageSizeModal';
import CanvasSizeModal from './components/CanvasSizeModal';
import FillModal from './components/FillModal';
import LevelsModal from './components/LevelsModal';
import CurvesModal from './components/CurvesModal';
import HueSaturationModal from './components/HueSaturationModal';
import ColorBalanceModal from './components/ColorBalanceModal';
import SaveForWebModal from './components/SaveForWebModal';
import FeatherModal from './components/FeatherModal';
import { useCanvasHistory } from './hooks/useCanvasHistory';
import { DEFAULT_ADJUSTMENTS, getFilterCSSString } from './utils/filterUtils';
import { convertQuickMaskToSelection, featherSelection } from './utils/selectionUtils';
import {
  createInitialBackgroundLayer,
  createNewLayer,
  createImageLayer,
  createMaskCanvas,
  applyMaskLuminanceToCanvas,
  cloneCanvas,
  extractSelectionPixels,
  clearSelectionPixels,
  resampleCanvas,
  anchorCanvas,
  compositeAllVisibleLayers,
  drawLayerToContext,
  applySelectionPathToContext,
  getCompositeOperation
} from './utils/layerUtils';
import { cropCanvas } from './utils/transformUtils';
import {
  computeHistogram,
  applyLevels,
  applyCurves,
  applyHueSaturation,
  applyColorBalance,
  applyDesaturate,
  applyInvertColors,
  applyAutoTone
} from './utils/tonalAdjustmentUtils';

export default function App() {
  // Canvas Dimensions
  const [canvasWidth, setCanvasWidth] = useState(800);
  const [canvasHeight, setCanvasHeight] = useState(500);

  // Viewport Navigation (Pan & Zoom)
  const [zoom, setZoom] = useState(100);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  // Rulers & Alignment Guides
  const [showRulers, setShowRulers] = useState(true);
  const [showGuides, setShowGuides] = useState(true);
  const [guides, setGuides] = useState([
    { id: 'g_default_1', type: 'horizontal', pos: 250 },
    { id: 'g_default_2', type: 'vertical', pos: 400 }
  ]);

  // Marquee Selection State
  const [marqueeSelection, setMarqueeSelection] = useState(null);

  // Authentic Dual Color Swatches (Photoshop Default: Black & White)
  const [foregroundColor, setForegroundColor] = useState('#000000');
  const [backgroundColor, setBackgroundColor] = useState('#ffffff');
  const [colorPickerTarget, setColorPickerTarget] = useState(null); // 'foreground' | 'background' | null

  // Multi-Layer Architecture State
  const [layers, setLayers] = useState([createInitialBackgroundLayer()]);
  const [activeLayerId, setActiveLayerId] = useState('layer_background');
  const layerCanvasesRef = useRef({});
  const renderCompositeRef = useRef(null);

  // Studio & Tool State
  const [activeTool, setActiveTool] = useState('select');
  const [activeTab, setActiveTab] = useState('layers');
  const [brushSize, setBrushSize] = useState(12);
  const [shapeFillEnabled, setShapeFillEnabled] = useState(false);
  const [shapeFillColor, setShapeFillColor] = useState('#1473e6');

  // Tool Options States
  const [autoSelectLayer, setAutoSelectLayer] = useState(true);
  const [showTransformControls, setShowTransformControls] = useState(true);
  const [brushHardness, setBrushHardness] = useState(100);
  const [brushOpacity, setBrushOpacity] = useState(100);
  const [brushFlow, setBrushFlow] = useState(100);
  const [cloneSampleMode, setCloneSampleMode] = useState('current');
  const [wandTolerance, setWandTolerance] = useState(32);
  const [wandContiguous, setWandContiguous] = useState(true);
  const [fontFamily, setFontFamily] = useState('Arial');
  const [fontSize, setFontSize] = useState(32);
  const [fontStyle, setFontStyle] = useState('Regular');
  const [textAlign, setTextAlign] = useState('left');

  // Phase 6B: Gradient Tool Options
  const [gradientStyle, setGradientStyle] = useState('linear');
  const [gradientBlendMode, setGradientBlendMode] = useState('normal');
  const [gradientOpacity, setGradientOpacity] = useState(100);
  const [gradientReverse, setGradientReverse] = useState(false);

  // Phase 6B: Dodge / Burn / Sponge Options
  const [dodgeBurnRange, setDodgeBurnRange] = useState('midtones');
  const [dodgeBurnExposure, setDodgeBurnExposure] = useState(50);
  const [spongeMode, setSpongeMode] = useState('desaturate');
  const [spongeFlow, setSpongeFlow] = useState(50);

  // Phase 6B: Polygonal Lasso State & Callbacks
  const [polyPointsCount, setPolyPointsCount] = useState(0);
  const closePolygonalLassoRef = useRef(null);
  const cancelPolygonalLassoRef = useRef(null);

  // Filter & Adjustment Pipeline State
  const [adjustments, setAdjustments] = useState(DEFAULT_ADJUSTMENTS);

  // Modals State
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [pendingImageMeta, setPendingImageMeta] = useState(null);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isImageSizeModalOpen, setIsImageSizeModalOpen] = useState(false);
  const [isCanvasSizeModalOpen, setIsCanvasSizeModalOpen] = useState(false);
  const [isFillModalOpen, setIsFillModalOpen] = useState(false);

  // Phase 6B: Tonal Adjustments Modals State & Active Buffer Backup
  const [isLevelsModalOpen, setIsLevelsModalOpen] = useState(false);
  const [levelsHistogram, setLevelsHistogram] = useState(null);
  const [isCurvesModalOpen, setIsCurvesModalOpen] = useState(false);
  const [isHueSatModalOpen, setIsHueSatModalOpen] = useState(false);
  const [isColorBalanceModalOpen, setIsColorBalanceModalOpen] = useState(false);
  const originalLayerBufferRef = useRef(null);

  // Internal Clipboard Engine
  const clipboardRef = useRef(null);

  // Phase 6C: Quick Mask, Selection Cache, View Modes, and Modals
  const [isQuickMaskMode, setIsQuickMaskMode] = useState(false);
  const quickMaskCanvasRef = useRef(null);
  const lastSelectionRef = useRef(null);
  const [isSaveForWebOpen, setIsSaveForWebOpen] = useState(false);
  const [isFeatherModalOpen, setIsFeatherModalOpen] = useState(false);
  const [showPixelGrid, setShowPixelGrid] = useState(false);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [lockGuides, setLockGuides] = useState(false);
  const [screenMode, setScreenMode] = useState('standard'); // 'standard' | 'menu_fullscreen' | 'pure_canvas'

  // Computed live filter CSS string for non-destructive GPU preview
  const filterString = getFilterCSSString(adjustments);

  // Helper to retrieve active layer canvas (routes to maskCanvas when editing a Layer Mask)
  const getActiveCanvas = useCallback(() => {
    const activeLayer = layers.find((l) => l.id === activeLayerId);
    if (activeLayer?.editingMask && activeLayer?.maskCanvas) {
      return activeLayer.maskCanvas;
    }
    return layerCanvasesRef.current[activeLayerId] || null;
  }, [activeLayerId, layers]);

  // Fit Canvas to Screen
  const handleFitToScreen = useCallback(() => {
    const availableW = window.innerWidth - 380;
    const availableH = window.innerHeight - 140;

    const scaleW = availableW / canvasWidth;
    const scaleH = availableH / canvasHeight;
    const fitScale = Math.min(scaleW, scaleH) * 0.9;

    setZoom(Math.max(10, Math.min(250, Math.round(fitScale * 100))));
    setPan({ x: 0, y: 0 });
  }, [canvasWidth, canvasHeight]);

  // History State Engine (Multi-Layer Snapshot Buffers + Visual Action Log)
  const handleRestoreSnapshot = useCallback((snapshot) => {
    setLayers(snapshot.layers);
    setActiveLayerId(snapshot.activeLayerId);
    setCanvasWidth(snapshot.canvasWidth);
    setCanvasHeight(snapshot.canvasHeight);
  }, []);

  const {
    canUndo,
    canRedo,
    pushSnapshot,
    initHistory,
    undo,
    redo,
    jumpToIndex,
    historyList,
    currentIndex
  } = useCanvasHistory({
    layers,
    activeLayerId,
    canvasWidth,
    canvasHeight,
    layerCanvasesRef,
    onRestoreSnapshot: handleRestoreSnapshot,
    onAfterRestore: useCallback(() => {
      renderCompositeRef.current?.();
    }, [])
  });

  // Color Swatch Operations (D = Default, X = Swap)
  const handleSwapColors = useCallback(() => {
    setForegroundColor((fg) => {
      setBackgroundColor(fg);
      return backgroundColor;
    });
  }, [backgroundColor]);

  const handleResetDefaultColors = useCallback(() => {
    setForegroundColor('#000000');
    setBackgroundColor('#ffffff');
  }, []);

  // Marquee Invert
  const handleInvertMarquee = useCallback(() => {
    if (!marqueeSelection) return;
    setMarqueeSelection((prev) => ({
      ...prev,
      inverted: !prev.inverted
    }));
  }, [marqueeSelection]);

  // Execute Canvas Crop across all layers
  const handleCommitCrop = useCallback((cropBox) => {
    if (!cropBox || cropBox.width < 10 || cropBox.height < 10) return;

    const newW = Math.round(cropBox.width);
    const newH = Math.round(cropBox.height);
    const cropX = Math.round(cropBox.x);
    const cropY = Math.round(cropBox.y);

    const croppedBuffers = {};
    const updatedLayers = layers.map((layer) => {
      if (layer.width != null && layer.height != null) {
        return {
          ...layer,
          x: (layer.x ?? 0) - cropX,
          y: (layer.y ?? 0) - cropY
        };
      }
      const srcCanvas = layerCanvasesRef.current[layer.id];
      if (srcCanvas) {
        croppedBuffers[layer.id] = cropCanvas(srcCanvas, cropBox);
      }
      return layer;
    });

    setLayers(updatedLayers);
    setCanvasWidth(newW);
    setCanvasHeight(newH);
    setPan({ x: 0, y: 0 });
    setActiveTool('select');
    setMarqueeSelection(null);

    setTimeout(() => {
      updatedLayers.forEach((layer) => {
        const croppedBuffer = croppedBuffers[layer.id];
        if (croppedBuffer) {
          layerCanvasesRef.current[layer.id] = croppedBuffer;
        }
      });

      renderCompositeRef.current?.();
      pushSnapshot(
        { layers: updatedLayers, canvasWidth: newW, canvasHeight: newH },
        'Crop Canvas',
        'crop'
      );
    }, 40);
  }, [layers, pushSnapshot]);

  // Layer Operations: Add New Layer
  const handleAddLayer = useCallback(() => {
    const newLayer = createNewLayer(`Layer ${layers.length}`);
    const activeIndex = layers.findIndex((l) => l.id === activeLayerId);
    const insertIndex = activeIndex >= 0 ? activeIndex + 1 : layers.length;

    const newLayers = [...layers];
    newLayers.splice(insertIndex, 0, newLayer);

    setLayers(newLayers);
    setActiveLayerId(newLayer.id);

    setTimeout(() => {
      pushSnapshot(
        { layers: newLayers, activeLayerId: newLayer.id },
        'New Layer',
        'layer'
      );
    }, 30);
  }, [layers, activeLayerId, pushSnapshot]);

  // Layer Operations: Delete Active Layer
  const handleDeleteLayer = useCallback(() => {
    if (layers.length <= 1) return;

    const activeIndex = layers.findIndex((l) => l.id === activeLayerId);
    const newLayers = layers.filter((l) => l.id !== activeLayerId);
    const newActiveIndex = Math.max(0, activeIndex - 1);
    const newActiveId = newLayers[newActiveIndex].id;

    delete layerCanvasesRef.current[activeLayerId];

    setLayers(newLayers);
    setActiveLayerId(newActiveId);

    pushSnapshot(
      { layers: newLayers, activeLayerId: newActiveId },
      'Delete Layer',
      'layer'
    );
  }, [layers, activeLayerId, pushSnapshot]);

  // Layer Operations: Duplicate Active Layer
  const handleDuplicateLayer = useCallback(() => {
    const activeLayer = layers.find((l) => l.id === activeLayerId);
    if (!activeLayer) return;

    const sourceCanvas = layerCanvasesRef.current[activeLayerId] || activeLayer.canvas;
    const clonedCanvas = sourceCanvas ? cloneCanvas(sourceCanvas) : null;

    const duplicateLayer = createNewLayer(`${activeLayer.name} Copy`, null, {
      type: activeLayer.type,
      x: activeLayer.x ?? 0,
      y: activeLayer.y ?? 0,
      width: activeLayer.width ?? null,
      height: activeLayer.height ?? null,
      rotation: activeLayer.rotation ?? 0,
      canvas: activeLayer.canvas ? clonedCanvas : null,
      maskCanvas: activeLayer.maskCanvas ? cloneCanvas(activeLayer.maskCanvas) : null,
      maskEnabled: activeLayer.maskEnabled ?? true,
      editingMask: false
    });
    duplicateLayer.textData = activeLayer.textData ? { ...activeLayer.textData } : undefined;
    duplicateLayer.blendMode = activeLayer.blendMode;
    duplicateLayer.opacity = activeLayer.opacity;

    if (clonedCanvas) {
      layerCanvasesRef.current[duplicateLayer.id] = clonedCanvas;
    }

    const activeIndex = layers.findIndex((l) => l.id === activeLayerId);
    const newLayers = [...layers];
    newLayers.splice(activeIndex + 1, 0, duplicateLayer);

    setLayers(newLayers);
    setActiveLayerId(duplicateLayer.id);

    setTimeout(() => {
      renderCompositeRef.current?.();
      pushSnapshot(
        { layers: newLayers, activeLayerId: duplicateLayer.id },
        'Duplicate Layer',
        'layer'
      );
    }, 40);
  }, [layers, activeLayerId, pushSnapshot]);

  // Layer Operations: Layer via Copy (Ctrl+J)
  const handleLayerViaCopy = useCallback(() => {
    const activeLayer = layers.find((l) => l.id === activeLayerId);
    if (!activeLayer) return;

    if (marqueeSelection && marqueeSelection.width > 0 && marqueeSelection.height > 0) {
      const sourceCanvas = layerCanvasesRef.current[activeLayerId];
      if (!sourceCanvas) return;

      const extractedCanvas = extractSelectionPixels(sourceCanvas, marqueeSelection, canvasWidth, canvasHeight);
      const newLayer = createNewLayer(`${activeLayer.name} Copy`);
      newLayer.blendMode = activeLayer.blendMode;
      newLayer.opacity = activeLayer.opacity;

      const activeIndex = layers.findIndex((l) => l.id === activeLayerId);
      const newLayers = [...layers];
      newLayers.splice(activeIndex + 1, 0, newLayer);

      setLayers(newLayers);
      setActiveLayerId(newLayer.id);

      setTimeout(() => {
        layerCanvasesRef.current[newLayer.id] = extractedCanvas;
        pushSnapshot(
          { layers: newLayers, activeLayerId: newLayer.id },
          'Layer via Copy',
          'layer'
        );
      }, 40);
    } else {
      handleDuplicateLayer();
    }
  }, [layers, activeLayerId, marqueeSelection, canvasWidth, canvasHeight, handleDuplicateLayer, pushSnapshot]);

  // Layer Operations: Layer via Cut (Shift+Ctrl+J)
  const handleLayerViaCut = useCallback(() => {
    const activeLayer = layers.find((l) => l.id === activeLayerId);
    if (!activeLayer) return;

    if (marqueeSelection && marqueeSelection.width > 0 && marqueeSelection.height > 0) {
      const sourceCanvas = layerCanvasesRef.current[activeLayerId];
      if (!sourceCanvas) return;

      const extractedCanvas = extractSelectionPixels(sourceCanvas, marqueeSelection, canvasWidth, canvasHeight);
      clearSelectionPixels(sourceCanvas, marqueeSelection, canvasWidth, canvasHeight);

      const newLayer = createNewLayer(`${activeLayer.name} Cut`);
      newLayer.blendMode = activeLayer.blendMode;
      newLayer.opacity = activeLayer.opacity;

      const activeIndex = layers.findIndex((l) => l.id === activeLayerId);
      const newLayers = [...layers];
      newLayers.splice(activeIndex + 1, 0, newLayer);

      setLayers(newLayers);
      setActiveLayerId(newLayer.id);

      setTimeout(() => {
        layerCanvasesRef.current[newLayer.id] = extractedCanvas;
        pushSnapshot(
          { layers: newLayers, activeLayerId: newLayer.id },
          'Layer via Cut',
          'layer'
        );
      }, 40);
    } else {
      handleDuplicateLayer();
    }
  }, [layers, activeLayerId, marqueeSelection, canvasWidth, canvasHeight, handleDuplicateLayer, pushSnapshot]);

  // Layer Arrangement: Bring to Front / Forward / Backward / Back
  const handleArrangeLayer = useCallback((direction) => {
    const currentIndex = layers.findIndex((l) => l.id === activeLayerId);
    if (currentIndex === -1) return;

    const newLayers = [...layers];
    const [layer] = newLayers.splice(currentIndex, 1);

    if (direction === 'front') {
      newLayers.push(layer);
    } else if (direction === 'back') {
      newLayers.splice(1, 0, layer);
    } else if (direction === 'forward') {
      const nextIndex = Math.min(newLayers.length, currentIndex + 1);
      newLayers.splice(nextIndex, 0, layer);
    } else if (direction === 'backward') {
      const prevIndex = Math.max(1, currentIndex - 1);
      newLayers.splice(prevIndex, 0, layer);
    }

    setLayers(newLayers);
    pushSnapshot({ layers: newLayers }, `Arrange Layer: ${direction}`, 'layer');
  }, [layers, activeLayerId, pushSnapshot]);

  // Layer Lock Transparency Toggle
  const handleToggleLockTransparency = useCallback(() => {
    setLayers((prev) =>
      prev.map((l) =>
        l.id === activeLayerId
          ? {
              ...l,
              locks: {
                ...l.locks,
                transparent: !l.locks?.transparent
              }
            }
          : l
      )
    );
  }, [activeLayerId]);

  // Layer Reordering (drag/drop in panel)
  const handleMoveLayerUp = useCallback((index) => {
    if (index >= layers.length - 1) return;
    const newLayers = [...layers];
    const temp = newLayers[index];
    newLayers[index] = newLayers[index + 1];
    newLayers[index + 1] = temp;
    setLayers(newLayers);
    pushSnapshot({ layers: newLayers }, 'Reorder Layer Up', 'layer');
  }, [layers, pushSnapshot]);

  const handleMoveLayerDown = useCallback((index) => {
    if (index <= 1) return;
    const newLayers = [...layers];
    const temp = newLayers[index];
    newLayers[index] = newLayers[index - 1];
    newLayers[index - 1] = temp;
    setLayers(newLayers);
    pushSnapshot({ layers: newLayers }, 'Reorder Layer Down', 'layer');
  }, [layers, pushSnapshot]);

  // Layer Visibility Toggle
  const handleToggleVisibility = useCallback((id) => {
    setLayers((prev) =>
      prev.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l))
    );
  }, []);

  // Layer Opacity Change
  const handleChangeOpacity = useCallback((id, opacity) => {
    setLayers((prev) =>
      prev.map((l) => (l.id === id ? { ...l, opacity } : l))
    );
  }, []);

  // Layer Blend Mode Change
  const handleChangeBlendMode = useCallback((id, blendMode) => {
    setLayers((prev) =>
      prev.map((l) => (l.id === id ? { ...l, blendMode } : l))
    );
  }, []);

  // Layer Name Change
  const handleChangeLayerName = useCallback((id, name) => {
    setLayers((prev) =>
      prev.map((l) => (l.id === id ? { ...l, name } : l))
    );
  }, []);

  // Layer Clipping Mask Toggle (Ctrl + Alt + G)
  const handleToggleClippingMask = useCallback(() => {
    const activeIndex = layers.findIndex((l) => l.id === activeLayerId);
    if (activeIndex <= 0) return;

    setLayers((prev) =>
      prev.map((l, i) =>
        i === activeIndex ? { ...l, isClippingMask: !l.isClippingMask } : l
      )
    );

    const isClippingNow = !layers[activeIndex]?.isClippingMask;
    pushSnapshot(
      {},
      isClippingNow ? 'Create Clipping Mask' : 'Release Clipping Mask',
      'mask'
    );
  }, [layers, activeLayerId, pushSnapshot]);

  // Layer Operations: Merge Down (Ctrl+E)
  const handleMergeDown = useCallback(() => {
    const activeIndex = layers.findIndex((l) => l.id === activeLayerId);
    if (activeIndex <= 0) return;

    const activeLayer = layers[activeIndex];
    const targetLayer = layers[activeIndex - 1];

    const targetCanvas = layerCanvasesRef.current[targetLayer.id] || targetLayer.canvas;
    const activeCanvas = layerCanvasesRef.current[activeLayer.id] || activeLayer.canvas;

    if (targetCanvas && activeCanvas) {
      const ctx = targetCanvas.getContext('2d');
      const tx = targetLayer.x ?? 0;
      const ty = targetLayer.y ?? 0;
      ctx.save();
      ctx.translate(-tx, -ty);
      drawLayerToContext(ctx, activeLayer, activeCanvas, canvasWidth, canvasHeight);
      ctx.restore();
    }

    delete layerCanvasesRef.current[activeLayer.id];

    const newLayers = layers.filter((l) => l.id !== activeLayer.id);
    setLayers(newLayers);
    setActiveLayerId(targetLayer.id);

    pushSnapshot(
      { layers: newLayers, activeLayerId: targetLayer.id },
      'Merge Down',
      'layer'
    );
  }, [layers, activeLayerId, pushSnapshot]);

  // Layer Operations: Flatten Image
  const handleFlattenImage = useCallback(() => {
    if (layers.length <= 1) return;

    const bgCanvas = document.createElement('canvas');
    bgCanvas.width = canvasWidth;
    bgCanvas.height = canvasHeight;
    const ctx = bgCanvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    layers.forEach((l) => {
      if (!l.visible) return;
      const lCanvas = layerCanvasesRef.current[l.id] || l.canvas;
      drawLayerToContext(ctx, l, lCanvas, canvasWidth, canvasHeight);
    });

    const flattenedBg = createInitialBackgroundLayer();
    Object.keys(layerCanvasesRef.current).forEach((k) => {
      if (k !== flattenedBg.id) delete layerCanvasesRef.current[k];
    });

    const destCanvas = layerCanvasesRef.current[flattenedBg.id] || document.createElement('canvas');
    destCanvas.width = canvasWidth;
    destCanvas.height = canvasHeight;
    const dCtx = destCanvas.getContext('2d');
    dCtx.drawImage(bgCanvas, 0, 0);
    layerCanvasesRef.current[flattenedBg.id] = destCanvas;

    const newLayers = [flattenedBg];
    setLayers(newLayers);
    setActiveLayerId(flattenedBg.id);

    pushSnapshot(
      { layers: newLayers, activeLayerId: flattenedBg.id },
      'Flatten Image',
      'layer'
    );
  }, [layers, canvasWidth, canvasHeight, pushSnapshot]);

  // Layer Operations: Merge Visible (Shift+Ctrl+E)
  const handleMergeVisible = useCallback(() => {
    const visibleLayers = layers.filter((l) => l.visible);
    if (visibleLayers.length <= 1) return;

    const compCanvas = compositeAllVisibleLayers(layers, layerCanvasesRef, canvasWidth, canvasHeight);

    const mergedLayer = createNewLayer('Merged Visible');
    mergedLayer.blendMode = 'normal';
    mergedLayer.opacity = 100;

    let highestVisibleIndex = -1;
    layers.forEach((l, idx) => {
      if (l.visible) highestVisibleIndex = idx;
    });

    const newLayers = [];
    layers.forEach((l, idx) => {
      if (idx === highestVisibleIndex) {
        newLayers.push(mergedLayer);
      } else if (!l.visible) {
        newLayers.push(l);
      } else {
        delete layerCanvasesRef.current[l.id];
      }
    });

    layerCanvasesRef.current[mergedLayer.id] = compCanvas;

    setLayers(newLayers);
    setActiveLayerId(mergedLayer.id);

    pushSnapshot(
      { layers: newLayers, activeLayerId: mergedLayer.id },
      'Merge Visible',
      'layer'
    );
  }, [layers, canvasWidth, canvasHeight, pushSnapshot]);

  // Advanced Clipboard Engine: Copy (Ctrl+C) and Copy Merged (Shift+Ctrl+C)
  const handleCopy = useCallback((isMerged = false) => {
    let sourceCanvas;
    if (isMerged) {
      sourceCanvas = compositeAllVisibleLayers(layers, layerCanvasesRef, canvasWidth, canvasHeight);
    } else {
      sourceCanvas = layerCanvasesRef.current[activeLayerId];
    }
    if (!sourceCanvas) return;

    if (marqueeSelection && marqueeSelection.width > 0 && marqueeSelection.height > 0) {
      const extracted = extractSelectionPixels(sourceCanvas, marqueeSelection, canvasWidth, canvasHeight);
      clipboardRef.current = {
        canvas: extracted,
        x: marqueeSelection.x,
        y: marqueeSelection.y,
        width: canvasWidth,
        height: canvasHeight,
        hasCoordinates: true,
        isMerged
      };
    } else {
      clipboardRef.current = {
        canvas: cloneCanvas(sourceCanvas),
        x: 0,
        y: 0,
        width: canvasWidth,
        height: canvasHeight,
        hasCoordinates: false,
        isMerged
      };
    }
  }, [layers, activeLayerId, marqueeSelection, canvasWidth, canvasHeight]);

  // Advanced Clipboard Engine: Paste (Ctrl+V) and Paste in Place (Shift+Ctrl+V)
  const handlePaste = useCallback((inPlace = false) => {
    if (!clipboardRef.current?.canvas) return;

    const clip = clipboardRef.current;
    const newLayer = createNewLayer(inPlace ? 'Pasted in Place' : 'Pasted Layer');
    const activeIndex = layers.findIndex((l) => l.id === activeLayerId);
    const insertIndex = activeIndex >= 0 ? activeIndex + 1 : layers.length;

    const newLayers = [...layers];
    newLayers.splice(insertIndex, 0, newLayer);

    const pastedCanvas = document.createElement('canvas');
    pastedCanvas.width = canvasWidth;
    pastedCanvas.height = canvasHeight;
    const ctx = pastedCanvas.getContext('2d');
    ctx.drawImage(clip.canvas, 0, 0);

    setLayers(newLayers);
    setActiveLayerId(newLayer.id);

    setTimeout(() => {
      layerCanvasesRef.current[newLayer.id] = pastedCanvas;
      pushSnapshot(
        { layers: newLayers, activeLayerId: newLayer.id },
        inPlace ? 'Paste in Place' : 'Paste Layer',
        'layer'
      );
    }, 40);
  }, [layers, activeLayerId, canvasWidth, canvasHeight, pushSnapshot]);

  // Advanced Clipboard Engine: Cut (Ctrl+X / F2)
  const handleCut = useCallback(() => {
    const activeLayer = layers.find((l) => l.id === activeLayerId);
    if (!activeLayer) return;

    if (marqueeSelection && marqueeSelection.width > 0 && marqueeSelection.height > 0) {
      handleCopy(false);
      const sourceCanvas = layerCanvasesRef.current[activeLayerId];
      if (sourceCanvas) {
        clearSelectionPixels(sourceCanvas, marqueeSelection, canvasWidth, canvasHeight);
        renderCompositeRef.current?.();
        pushSnapshot({}, 'Cut Selection', 'edit');
      }
    } else {
      handleLayerViaCut();
    }
  }, [layers, activeLayerId, marqueeSelection, handleCopy, canvasWidth, canvasHeight, pushSnapshot, handleLayerViaCut]);

  // File > New Project (Ctrl+N)
  const handleNewProject = useCallback(() => {
    if (window.confirm('Create a new project? All unsaved changes will be lost.')) {
      const bg = createInitialBackgroundLayer();
      const newLayers = [bg];
      setLayers(newLayers);
      setActiveLayerId(bg.id);
      setActiveTool('select');
      setMarqueeSelection(null);
      setCanvasWidth(800);
      setCanvasHeight(500);
      setZoom(100);
      setPan({ x: 0, y: 0 });
      setTimeout(() => {
        const bgCanvas = layerCanvasesRef.current[bg.id];
        if (bgCanvas) {
          const ctx = bgCanvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, 800, 500);
        }
        initHistory(newLayers, bg.id, 800, 500);
      }, 50);
    }
  }, [initHistory]);

  // File > Print (Ctrl+P)
  const handlePrint = useCallback(() => {
    const compCanvas = compositeAllVisibleLayers(layers, layerCanvasesRef, canvasWidth, canvasHeight);
    const dataUrl = compCanvas.toDataURL('image/png');
    const printWin = window.open('', '_blank');
    if (printWin) {
      printWin.document.write(`<!DOCTYPE html><html><head><title>Print - VeloceEdit</title><style>body{margin:0;display:flex;justify-content:center;align-items:center;min-height:100vh;background:#fff;}img{max-width:100%;max-height:100vh;object-fit:contain;}</style></head><body><img src="${dataUrl}" onload="window.print();window.close();"/></body></html>`);
      printWin.document.close();
    } else {
      window.print();
    }
  }, [layers, canvasWidth, canvasHeight]);

  // Edit > Free Transform (Ctrl+T)
  const handleToggleFreeTransform = useCallback(() => {
    if (activeTool !== 'select') {
      setActiveTool('select');
      setShowTransformControls(true);
    } else {
      setShowTransformControls((prev) => !prev);
    }
  }, [activeTool]);

  // Select > Deselect (Ctrl+D)
  const handleDeselect = useCallback(() => {
    if (marqueeSelection) lastSelectionRef.current = marqueeSelection;
    setMarqueeSelection(null);
  }, [marqueeSelection]);

  // View > Zoom In (Ctrl++)
  const handleZoomIn = useCallback(() => {
    setZoom((z) => Math.min(500, Math.round(z * 1.25)));
  }, []);

  // View > Zoom Out (Ctrl+-)
  const handleZoomOut = useCallback(() => {
    setZoom((z) => Math.max(10, Math.round(z / 1.25)));
  }, []);

  // Image Size Dialog Commit (Alt+Ctrl+I)
  const handleCommitImageSize = useCallback(({ width, height }) => {
    const newW = Math.round(width);
    const newH = Math.round(height);
    if (newW <= 0 || newH <= 0) return;

    const scaleX = newW / canvasWidth;
    const scaleY = newH / canvasHeight;

    const resampledCanvases = {};
    const updatedLayers = layers.map((l) => {
      if (l.width != null && l.height != null) {
        return {
          ...l,
          x: Math.round((l.x ?? 0) * scaleX),
          y: Math.round((l.y ?? 0) * scaleY),
          width: Math.max(1, Math.round(l.width * scaleX)),
          height: Math.max(1, Math.round(l.height * scaleY))
        };
      }
      const src = layerCanvasesRef.current[l.id];
      if (src) {
        resampledCanvases[l.id] = resampleCanvas(src, newW, newH);
      }
      return l;
    });

    setLayers(updatedLayers);
    setCanvasWidth(newW);
    setCanvasHeight(newH);

    setTimeout(() => {
      updatedLayers.forEach((l) => {
        if (resampledCanvases[l.id]) {
          layerCanvasesRef.current[l.id] = resampledCanvases[l.id];
        }
      });

      renderCompositeRef.current?.();
      pushSnapshot(
        { layers: updatedLayers, canvasWidth: newW, canvasHeight: newH },
        `Image Size: ${newW}×${newH}`,
        'transform'
      );
    }, 40);
  }, [layers, canvasWidth, canvasHeight, pushSnapshot]);

  // Canvas Size Dialog Commit (Alt+Ctrl+C)
  const handleCommitCanvasSize = useCallback(({ width, height, anchor, extensionColor }) => {
    const newW = Math.round(width);
    const newH = Math.round(height);
    if (newW <= 0 || newH <= 0) return;

    const anchoredCanvases = {};
    let anchorDx = 0;
    let anchorDy = 0;

    layers.forEach((l) => {
      if (l.width != null && l.height != null) return;
      const src = layerCanvasesRef.current[l.id];
      const res = anchorCanvas(
        src,
        canvasWidth,
        canvasHeight,
        newW,
        newH,
        anchor,
        l.isBackground,
        extensionColor
      );
      anchoredCanvases[l.id] = res.canvas;
      anchorDx = res.dx;
      anchorDy = res.dy;
    });

    const updatedLayers = layers.map((l) => {
      if (l.width != null && l.height != null) {
        return {
          ...l,
          x: (l.x ?? 0) + anchorDx,
          y: (l.y ?? 0) + anchorDy
        };
      }
      return l;
    });

    setLayers(updatedLayers);
    setCanvasWidth(newW);
    setCanvasHeight(newH);

    setTimeout(() => {
      updatedLayers.forEach((l) => {
        if (anchoredCanvases[l.id]) {
          layerCanvasesRef.current[l.id] = anchoredCanvases[l.id];
        }
      });

      renderCompositeRef.current?.();
      pushSnapshot(
        { layers: updatedLayers, canvasWidth: newW, canvasHeight: newH },
        `Canvas Size: ${newW}×${newH}`,
        'crop'
      );
    }, 40);
  }, [layers, canvasWidth, canvasHeight, pushSnapshot]);

  // Layer Mask Operations (Phase 7A)
  const handleAddLayerMask = useCallback(() => {
    const activeLayer = layers.find((l) => l.id === activeLayerId);
    if (!activeLayer) return;

    if (activeLayer.maskCanvas) {
      const updated = layers.map((l) =>
        l.id === activeLayer.id ? { ...l, editingMask: true } : { ...l, editingMask: false }
      );
      setLayers(updated);
      setForegroundColor('#ffffff');
      setBackgroundColor('#000000');
      return;
    }

    const layerCanvas = layerCanvasesRef.current[activeLayer.id] || activeLayer.canvas;
    const maskW = layerCanvas?.width || canvasWidth;
    const maskH = layerCanvas?.height || canvasHeight;

    let maskCanvas;
    if (marqueeSelection && marqueeSelection.width > 0 && marqueeSelection.height > 0) {
      maskCanvas = createMaskCanvas(maskW, maskH, '#000000');
      const mCtx = maskCanvas.getContext('2d', { willReadFrequently: true });
      if (mCtx) {
        mCtx.save();
        const lx = activeLayer.x ?? 0;
        const ly = activeLayer.y ?? 0;
        const lw = activeLayer.width ?? maskW;
        const lh = activeLayer.height ?? maskH;
        const rot = activeLayer.rotation || 0;
        if (lw > 0 && lh > 0) {
          mCtx.scale(maskW / lw, maskH / lh);
          mCtx.translate(lw / 2, lh / 2);
          mCtx.rotate((-rot * Math.PI) / 180);
          mCtx.translate(-(lx + lw / 2), -(ly + lh / 2));
        }
        applySelectionPathToContext(mCtx, marqueeSelection, canvasWidth, canvasHeight);
        mCtx.fillStyle = '#ffffff';
        mCtx.fillRect(0, 0, canvasWidth, canvasHeight);
        mCtx.restore();
      }
    } else {
      maskCanvas = createMaskCanvas(maskW, maskH, '#ffffff');
    }

    const updatedLayers = layers.map((l) =>
      l.id === activeLayer.id
        ? { ...l, maskCanvas, maskEnabled: true, editingMask: true }
        : { ...l, editingMask: false }
    );
    setLayers(updatedLayers);
    setForegroundColor('#ffffff');
    setBackgroundColor('#000000');
    setTimeout(() => {
      renderCompositeRef.current?.();
      pushSnapshot({ layers: updatedLayers }, 'Add Layer Mask', 'layer');
    }, 20);
  }, [layers, activeLayerId, canvasWidth, canvasHeight, marqueeSelection, pushSnapshot]);

  const handleSelectLayerMaskMode = useCallback((layerId, editingMask) => {
    setActiveLayerId(layerId);
    setLayers((prev) =>
      prev.map((l) =>
        l.id === layerId
          ? { ...l, editingMask: Boolean(editingMask && l.maskCanvas) }
          : { ...l, editingMask: false }
      )
    );
    if (editingMask) {
      setForegroundColor('#ffffff');
      setBackgroundColor('#000000');
    }
  }, []);

  const handleToggleMaskEnabled = useCallback((layerId) => {
    const updatedLayers = layers.map((l) =>
      l.id === layerId && l.maskCanvas
        ? { ...l, maskEnabled: l.maskEnabled === false ? true : false }
        : l
    );
    setLayers(updatedLayers);
    setTimeout(() => {
      renderCompositeRef.current?.();
      pushSnapshot({ layers: updatedLayers }, 'Toggle Layer Mask', 'layer');
    }, 20);
  }, [layers, pushSnapshot]);

  const handleDeleteLayerMask = useCallback((layerId) => {
    const updatedLayers = layers.map((l) =>
      l.id === layerId
        ? { ...l, maskCanvas: null, maskEnabled: true, editingMask: false }
        : l
    );
    setLayers(updatedLayers);
    setTimeout(() => {
      renderCompositeRef.current?.();
      pushSnapshot({ layers: updatedLayers }, 'Delete Layer Mask', 'layer');
    }, 20);
  }, [layers, pushSnapshot]);

  const handleApplyLayerMask = useCallback((layerId) => {
    const targetLayer = layers.find((l) => l.id === layerId);
    if (!targetLayer || !targetLayer.maskCanvas) return;

    const srcCanvas = layerCanvasesRef.current[layerId] || targetLayer.canvas;
    if (srcCanvas) {
      const baked = applyMaskLuminanceToCanvas(srcCanvas, targetLayer.maskCanvas);
      const ctx = srcCanvas.getContext('2d');
      if (ctx && baked) {
        ctx.clearRect(0, 0, srcCanvas.width, srcCanvas.height);
        ctx.drawImage(baked, 0, 0);
      }
    }

    const updatedLayers = layers.map((l) =>
      l.id === layerId
        ? { ...l, maskCanvas: null, maskEnabled: true, editingMask: false }
        : l
    );
    setLayers(updatedLayers);
    setTimeout(() => {
      renderCompositeRef.current?.();
      pushSnapshot({ layers: updatedLayers }, 'Apply Layer Mask', 'layer');
    }, 20);
  }, [layers, pushSnapshot]);

  // Fill Dialog Commit (Shift+F5)
  const handleCommitFill = useCallback(({ color, blendMode, opacity, preserveTransparency }) => {
    const canvas = getActiveCanvas();
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    ctx.save();

    if (marqueeSelection && marqueeSelection.width > 0 && marqueeSelection.height > 0) {
      applySelectionPathToContext(ctx, marqueeSelection, canvasWidth, canvasHeight);
    }

    ctx.globalAlpha = opacity / 100;
    if (preserveTransparency) {
      ctx.globalCompositeOperation = 'source-atop';
    } else {
      ctx.globalCompositeOperation = getCompositeOperation(blendMode);
    }

    ctx.fillStyle = color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();

    renderCompositeRef.current?.();
    pushSnapshot({}, 'Fill Selection', 'bucket');
  }, [getActiveCanvas, marqueeSelection, canvasWidth, canvasHeight, pushSnapshot]);

  // Save Project as JSON (Ctrl+S)
  const handleSaveProject = useCallback(() => {
    const projectData = {
      version: '6.0.0',
      canvasWidth,
      canvasHeight,
      layers: layers.map((l) => ({
        id: l.id,
        name: l.name,
        visible: l.visible,
        opacity: l.opacity,
        blendMode: l.blendMode,
        type: l.type,
        textData: l.textData,
        isBackground: l.isBackground,
        isClippingMask: l.isClippingMask,
        locks: l.locks,
        dataUrl: layerCanvasesRef.current[l.id]?.toDataURL('image/png')
      }))
    };

    const blob = new Blob([JSON.stringify(projectData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'project.veloce.json';
    a.click();
    URL.revokeObjectURL(url);
  }, [canvasWidth, canvasHeight, layers]);

  // Clear Active Layer
  const handleClearActiveLayer = useCallback(() => {
    const canvas = layerCanvasesRef.current[activeLayerId];
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const isBackground = layers.find((l) => l.id === activeLayerId)?.isBackground;

    if (isBackground) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    pushSnapshot({}, 'Clear Layer', 'eraser');
  }, [activeLayerId, layers, pushSnapshot]);

  // Fill Active Layer
  const handleFillActiveLayer = useCallback((color) => {
    const canvas = layerCanvasesRef.current[activeLayerId];
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    pushSnapshot({}, 'Fill Layer', 'bucket');
  }, [activeLayerId, pushSnapshot]);

  // Image Import: Open Modal
  const handleOpenImportModal = useCallback((meta) => {
    setPendingImageMeta(meta);
    setIsImportModalOpen(true);
  }, []);

  // Image Import: Open as Project with Auto-Fit Zoom
  const handleOpenAsProject = useCallback((canvas, imgWidth, imgHeight, fileName) => {
    const src = canvas || pendingImageMeta?.canvas || pendingImageMeta?.imgElement;
    const w = imgWidth || pendingImageMeta?.width || src?.naturalWidth || src?.width || 800;
    const h = imgHeight || pendingImageMeta?.height || src?.naturalHeight || src?.height || 500;
    const rawName = fileName || pendingImageMeta?.name || 'Untitled-1.psd';
    const cleanName = rawName.replace(/\.[^/.]+$/, '');

    // 1. Set canvasWidth = imgWidth and canvasHeight = imgHeight
    setCanvasWidth(w);
    setCanvasHeight(h);

    // 2. Reset pan to center: setPan({ x: 0, y: 0 })
    setPan({ x: 0, y: 0 });

    // 3. Automatically calculate and set the zoom level to fit the viewport:
    const availableWidth = window.innerWidth - 340; // account for sidebar & toolbar
    const availableHeight = window.innerHeight - 120; // account for header & bars
    const scaleX = availableWidth / w;
    const scaleY = availableHeight / h;
    const fitZoom = Math.min(scaleX, scaleY, 1.0); // fit within viewport
    setZoom(Math.max(10, Math.round(fitZoom * 100)));

    // 4. Create initial background layer
    const bgLayer = createInitialBackgroundLayer();
    bgLayer.name = cleanName;
    const newLayers = [bgLayer];

    setLayers(newLayers);
    setActiveLayerId(bgLayer.id);
    setActiveTool('select');
    setMarqueeSelection(null);
    setIsImportModalOpen(false);

    setTimeout(() => {
      const destCanvas = layerCanvasesRef.current[bgLayer.id];
      if (destCanvas) {
        destCanvas.width = w;
        destCanvas.height = h;
        const ctx = destCanvas.getContext('2d');
        if (src) {
          ctx.drawImage(src, 0, 0, w, h);
        }
      }
      renderCompositeRef.current?.();
      pushSnapshot(
        {
          layers: newLayers,
          activeLayerId: bgLayer.id,
          canvasWidth: w,
          canvasHeight: h
        },
        'Open Image Project',
        'image'
      );
      if (pendingImageMeta?.objectUrl) {
        URL.revokeObjectURL(pendingImageMeta.objectUrl);
      }
      setPendingImageMeta(null);
    }, 50);
  }, [pendingImageMeta, pushSnapshot]);

  // Image Import: Insert as New Layer (Non-destructive full-resolution buffer + centered independent bounds)
  const handleInsertAsLayer = useCallback((canvas, imgWidth, imgHeight, fileName) => {
    const src = canvas || pendingImageMeta?.canvas || pendingImageMeta?.imgElement;
    const rawName = fileName || pendingImageMeta?.name || 'Imported Layer';
    const cleanName = rawName.replace(/\.[^/.]+$/, '');

    const w = imgWidth || src?.naturalWidth || src?.width || pendingImageMeta?.width || canvasWidth;
    const h = imgHeight || src?.naturalHeight || src?.height || pendingImageMeta?.height || canvasHeight;

    // Store full native resolution uncropped buffer
    let fullResCanvas;
    if (src instanceof HTMLCanvasElement && src.width === w && src.height === h) {
      fullResCanvas = src;
    } else {
      fullResCanvas = document.createElement('canvas');
      fullResCanvas.width = w;
      fullResCanvas.height = h;
      const ctx = fullResCanvas.getContext('2d');
      if (src) {
        ctx.drawImage(src, 0, 0, w, h);
      }
    }

    const newLayer = createImageLayer({
      name: cleanName,
      canvas: fullResCanvas,
      canvasWidth,
      canvasHeight
    });

    layerCanvasesRef.current[newLayer.id] = fullResCanvas;
    const newLayers = [...layers, newLayer];

    setLayers(newLayers);
    setActiveLayerId(newLayer.id);
    setIsImportModalOpen(false);

    setTimeout(() => {
      renderCompositeRef.current?.();
      pushSnapshot(
        { layers: newLayers, activeLayerId: newLayer.id },
        'Import Image Layer',
        'image'
      );
      if (pendingImageMeta?.objectUrl) {
        URL.revokeObjectURL(pendingImageMeta.objectUrl);
      }
      setPendingImageMeta(null);
    }, 40);
  }, [pendingImageMeta, layers, canvasWidth, canvasHeight, pushSnapshot]);

  const handleOpenAsNewProject = handleOpenAsProject;
  const handleInsertAsNewLayer = handleInsertAsLayer;

  // Apply Adjustments to Active Layer
  const handleApplyAdjustments = useCallback(() => {
    const canvas = layerCanvasesRef.current[activeLayerId];
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const currentFilter = getFilterCSSString(adjustments);
    if (currentFilter === 'none') return;

    const offscreen = document.createElement('canvas');
    offscreen.width = canvas.width;
    offscreen.height = canvas.height;
    const offCtx = offscreen.getContext('2d');
    offCtx.drawImage(canvas, 0, 0);

    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.filter = currentFilter;
    ctx.drawImage(offscreen, 0, 0);
    ctx.restore();

    setAdjustments(DEFAULT_ADJUSTMENTS);
    renderCompositeRef.current?.();
    pushSnapshot({}, 'Bake Adjustments', 'filter');
  }, [activeLayerId, adjustments, pushSnapshot]);

  const handleResetAdjustments = useCallback(() => {
    setAdjustments(DEFAULT_ADJUSTMENTS);
  }, []);

  // ----------------------------------------------------
  // PHASE 6B: TONAL ADJUSTMENT DIALOG HANDLERS
  // ----------------------------------------------------

  // 1. Levels (Ctrl+L)
  const handleOpenLevels = useCallback(() => {
    const canvas = getActiveCanvas();
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    setLevelsHistogram(computeHistogram(imgData));
    originalLayerBufferRef.current = cloneCanvas(canvas);
    setIsLevelsModalOpen(true);
  }, [getActiveCanvas]);

  const handlePreviewLevels = useCallback((params) => {
    const canvas = getActiveCanvas();
    if (!canvas || !originalLayerBufferRef.current) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(originalLayerBufferRef.current, 0, 0);
    if (params.preview) {
      applyLevels(canvas, params.inBlack, params.inGamma, params.inWhite, params.outBlack, params.outWhite);
    }
    renderCompositeRef.current?.();
  }, [getActiveCanvas]);

  const handleApplyLevels = useCallback((params) => {
    const canvas = getActiveCanvas();
    if (canvas && originalLayerBufferRef.current) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(originalLayerBufferRef.current, 0, 0);
      applyLevels(canvas, params.inBlack, params.inGamma, params.inWhite, params.outBlack, params.outWhite);
      renderCompositeRef.current?.();
      pushSnapshot({}, 'Levels Adjustment', 'levels');
    }
    originalLayerBufferRef.current = null;
    setIsLevelsModalOpen(false);
  }, [getActiveCanvas, pushSnapshot]);

  const handleCancelLevels = useCallback(() => {
    const canvas = getActiveCanvas();
    if (canvas && originalLayerBufferRef.current) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(originalLayerBufferRef.current, 0, 0);
      renderCompositeRef.current?.();
    }
    originalLayerBufferRef.current = null;
    setIsLevelsModalOpen(false);
  }, [getActiveCanvas]);

  // 2. Curves (Ctrl+M)
  const handleOpenCurves = useCallback(() => {
    const canvas = getActiveCanvas();
    if (!canvas) return;
    originalLayerBufferRef.current = cloneCanvas(canvas);
    setIsCurvesModalOpen(true);
  }, [getActiveCanvas]);

  const handlePreviewCurves = useCallback((params) => {
    const canvas = getActiveCanvas();
    if (!canvas || !originalLayerBufferRef.current) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(originalLayerBufferRef.current, 0, 0);
    if (params.preview) {
      applyCurves(canvas, params.points);
    }
    renderCompositeRef.current?.();
  }, [getActiveCanvas]);

  const handleApplyCurves = useCallback((params) => {
    const canvas = getActiveCanvas();
    if (canvas && originalLayerBufferRef.current) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(originalLayerBufferRef.current, 0, 0);
      applyCurves(canvas, params.points);
      renderCompositeRef.current?.();
      pushSnapshot({}, 'Curves Adjustment', 'curves');
    }
    originalLayerBufferRef.current = null;
    setIsCurvesModalOpen(false);
  }, [getActiveCanvas, pushSnapshot]);

  const handleCancelCurves = useCallback(() => {
    const canvas = getActiveCanvas();
    if (canvas && originalLayerBufferRef.current) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(originalLayerBufferRef.current, 0, 0);
      renderCompositeRef.current?.();
    }
    originalLayerBufferRef.current = null;
    setIsCurvesModalOpen(false);
  }, [getActiveCanvas]);

  // 3. Hue / Saturation (Ctrl+U)
  const handleOpenHueSat = useCallback(() => {
    const canvas = getActiveCanvas();
    if (!canvas) return;
    originalLayerBufferRef.current = cloneCanvas(canvas);
    setIsHueSatModalOpen(true);
  }, [getActiveCanvas]);

  const handlePreviewHueSat = useCallback((params) => {
    const canvas = getActiveCanvas();
    if (!canvas || !originalLayerBufferRef.current) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(originalLayerBufferRef.current, 0, 0);
    if (params.preview) {
      applyHueSaturation(canvas, params.hue, params.saturation, params.lightness, params.colorize);
    }
    renderCompositeRef.current?.();
  }, [getActiveCanvas]);

  const handleApplyHueSat = useCallback((params) => {
    const canvas = getActiveCanvas();
    if (canvas && originalLayerBufferRef.current) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(originalLayerBufferRef.current, 0, 0);
      applyHueSaturation(canvas, params.hue, params.saturation, params.lightness, params.colorize);
      renderCompositeRef.current?.();
      pushSnapshot({}, 'Hue/Saturation Adjustment', 'huesat');
    }
    originalLayerBufferRef.current = null;
    setIsHueSatModalOpen(false);
  }, [getActiveCanvas, pushSnapshot]);

  const handleCancelHueSat = useCallback(() => {
    const canvas = getActiveCanvas();
    if (canvas && originalLayerBufferRef.current) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(originalLayerBufferRef.current, 0, 0);
      renderCompositeRef.current?.();
    }
    originalLayerBufferRef.current = null;
    setIsHueSatModalOpen(false);
  }, [getActiveCanvas]);

  // 4. Color Balance (Ctrl+B)
  const handleOpenColorBalance = useCallback(() => {
    const canvas = getActiveCanvas();
    if (!canvas) return;
    originalLayerBufferRef.current = cloneCanvas(canvas);
    setIsColorBalanceModalOpen(true);
  }, [getActiveCanvas]);

  const handlePreviewColorBalance = useCallback((params) => {
    const canvas = getActiveCanvas();
    if (!canvas || !originalLayerBufferRef.current) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(originalLayerBufferRef.current, 0, 0);
    if (params.preview) {
      applyColorBalance(canvas, params.shadows, params.midtones, params.highlights, params.preserveLuminosity);
    }
    renderCompositeRef.current?.();
  }, [getActiveCanvas]);

  const handleApplyColorBalance = useCallback((params) => {
    const canvas = getActiveCanvas();
    if (canvas && originalLayerBufferRef.current) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(originalLayerBufferRef.current, 0, 0);
      applyColorBalance(canvas, params.shadows, params.midtones, params.highlights, params.preserveLuminosity);
      renderCompositeRef.current?.();
      pushSnapshot({}, 'Color Balance Adjustment', 'colorbalance');
    }
    originalLayerBufferRef.current = null;
    setIsColorBalanceModalOpen(false);
  }, [getActiveCanvas, pushSnapshot]);

  const handleCancelColorBalance = useCallback(() => {
    const canvas = getActiveCanvas();
    if (canvas && originalLayerBufferRef.current) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(originalLayerBufferRef.current, 0, 0);
      renderCompositeRef.current?.();
    }
    originalLayerBufferRef.current = null;
    setIsColorBalanceModalOpen(false);
  }, [getActiveCanvas]);

  // 5. Instant Desaturate (Ctrl+Shift+U)
  const handleDesaturate = useCallback(() => {
    const canvas = getActiveCanvas();
    if (!canvas) return;
    applyDesaturate(canvas);
    renderCompositeRef.current?.();
    pushSnapshot({}, 'Desaturate', 'desaturate');
  }, [getActiveCanvas, pushSnapshot]);

  // Image > Adjustments > Invert Colors (Ctrl+I)
  const handleInvertColors = useCallback(() => {
    const canvas = getActiveCanvas();
    if (!canvas) return;
    applyInvertColors(canvas);
    renderCompositeRef.current?.();
    pushSnapshot({}, 'Invert Colors', 'adjustments');
  }, [getActiveCanvas, pushSnapshot]);

  // Image > Adjustments > Auto Tone (Ctrl+Shift+L)
  const handleAutoTone = useCallback(() => {
    const canvas = getActiveCanvas();
    if (!canvas) return;
    applyAutoTone(canvas);
    renderCompositeRef.current?.();
    pushSnapshot({}, 'Auto Tone', 'adjustments');
  }, [getActiveCanvas, pushSnapshot]);

  // Phase 6C: Quick Mask Toggle ('Q')
  const handleToggleQuickMask = useCallback(() => {
    setIsQuickMaskMode((prev) => {
      const next = !prev;
      const qCanvas = quickMaskCanvasRef.current;
      if (next) {
        // Entering Quick Mask: convert active selection to mask
        if (qCanvas) {
          const qCtx = qCanvas.getContext('2d');
          qCtx.clearRect(0, 0, canvasWidth, canvasHeight);
          if (marqueeSelection && marqueeSelection.width > 0 && marqueeSelection.height > 0) {
            lastSelectionRef.current = marqueeSelection;
            // Fill unselected area with 50% opacity red (#ff0000)
            qCtx.fillStyle = 'rgba(255, 0, 0, 0.5)';
            qCtx.fillRect(0, 0, canvasWidth, canvasHeight);
            qCtx.globalCompositeOperation = 'destination-out';
            if (marqueeSelection.type === 'path' && marqueeSelection.pathString) {
              try {
                const p2d = new Path2D(marqueeSelection.pathString);
                qCtx.fill(p2d);
              } catch (e) {
                qCtx.fillRect(marqueeSelection.x, marqueeSelection.y, marqueeSelection.width, marqueeSelection.height);
              }
            } else if (marqueeSelection.type === 'ellipse') {
              const rx = marqueeSelection.x;
              const ry = marqueeSelection.y;
              const rw = marqueeSelection.width;
              const rh = marqueeSelection.height;
              qCtx.beginPath();
              qCtx.ellipse(rx + rw / 2, ry + rh / 2, Math.abs(rw / 2), Math.abs(rh / 2), 0, 0, Math.PI * 2);
              qCtx.fill();
            } else {
              qCtx.fillRect(marqueeSelection.x, marqueeSelection.y, marqueeSelection.width, marqueeSelection.height);
            }
            qCtx.globalCompositeOperation = 'source-over';
          }
        }
        setMarqueeSelection(null);
      } else {
        // Exiting Quick Mask: convert mask alpha to marching ants selection
        if (qCanvas) {
          const newSelection = convertQuickMaskToSelection(qCanvas);
          if (newSelection) {
            setMarqueeSelection(newSelection);
            lastSelectionRef.current = newSelection;
          }
          const qCtx = qCanvas.getContext('2d');
          qCtx.clearRect(0, 0, canvasWidth, canvasHeight);
        }
      }
      return next;
    });
  }, [canvasWidth, canvasHeight, marqueeSelection]);

  // Phase 6C: Reselect (Shift+Ctrl+D)
  const handleReselect = useCallback(() => {
    if (lastSelectionRef.current) {
      setMarqueeSelection(lastSelectionRef.current);
    }
  }, []);

  // Phase 6C: Select All (Ctrl+A)
  const handleSelectAll = useCallback(() => {
    const fullSel = {
      type: 'rect',
      x: 0,
      y: 0,
      width: canvasWidth,
      height: canvasHeight,
      inverted: false
    };
    setMarqueeSelection(fullSel);
    lastSelectionRef.current = fullSel;
  }, [canvasWidth, canvasHeight]);

  // Phase 6C: Feather Selection (Shift+F6)
  const handleCommitFeather = useCallback((radius) => {
    if (marqueeSelection) {
      const feathered = featherSelection(marqueeSelection, radius, canvasWidth, canvasHeight);
      setMarqueeSelection(feathered);
      lastSelectionRef.current = feathered;
    }
    setIsFeatherModalOpen(false);
  }, [marqueeSelection, canvasWidth, canvasHeight]);

  // Phase 6C: Revert to Initial State (F12)
  const handleRevert = useCallback(() => {
    if (window.confirm('Revert to the original saved version? This will discard all changes since opening.')) {
      jumpToIndex(0);
      setMarqueeSelection(null);
    }
  }, [jumpToIndex]);

  // Phase 6C: Screen Mode Cycler ('F')
  const handleCycleScreenMode = useCallback(() => {
    setScreenMode((prev) => {
      if (prev === 'standard') return 'menu_fullscreen';
      if (prev === 'menu_fullscreen') return 'pure_canvas';
      return 'standard';
    });
  }, []);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleGlobalShortcuts = (e) => {
      // 1. Strict input guarding: allow standard typing in input/textarea/select/isContentEditable
      const target = e.target;
      const tag = target?.tagName?.toLowerCase();
      const isInput = tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable;
      if (isInput) {
        if (e.key === 'Escape' || e.key === 'Enter') {
          target.blur();
        }
        return;
      }

      // Pure Canvas Mode escape via Esc or Tab
      if (screenMode === 'pure_canvas' && (e.key === 'Escape' || e.key === 'Tab')) {
        e.preventDefault();
        setScreenMode('standard');
        return;
      }

      const isCmd = e.ctrlKey || e.metaKey;
      const isShift = e.shiftKey;
      const isAlt = e.altKey;
      const key = e.key;
      const keyLower = key ? key.toLowerCase() : '';
      const code = e.code;

      // --- Function Keys (F1 - F12) ---
      if (!isCmd && !isAlt) {
        if (!isShift && (key === 'F1' || code === 'F1')) {
          e.preventDefault();
          undo();
          return;
        }
        if (!isShift && (key === 'F2' || code === 'F2')) {
          e.preventDefault();
          handleCut();
          return;
        }
        if (!isShift && (key === 'F3' || code === 'F3')) {
          e.preventDefault();
          handleCopy(false);
          return;
        }
        if (!isShift && (key === 'F4' || code === 'F4')) {
          e.preventDefault();
          handlePaste(false);
          return;
        }
        if (isShift && (key === 'F5' || code === 'F5')) {
          e.preventDefault();
          setIsFillModalOpen(true);
          return;
        }
        if (isShift && (key === 'F6' || code === 'F6')) {
          e.preventDefault();
          setIsFeatherModalOpen(true);
          return;
        }
        if (!isShift && (key === 'F12' || code === 'F12')) {
          e.preventDefault();
          handleRevert();
          return;
        }
      }

      // --- 1. Ctrl + Alt + Shift Shortcuts (Save for Web: Alt+Shift+Ctrl+S) ---
      if (isCmd && isAlt && isShift) {
        if (keyLower === 's') {
          e.preventDefault();
          setIsSaveForWebOpen(true);
          return;
        }
      }

      // --- 2. Ctrl + Alt Shortcuts ---
      if (isCmd && isAlt && !isShift) {
        if (key === ';' || code === 'Semicolon') {
          e.preventDefault();
          setLockGuides((l) => !l);
          return;
        }
        if (key === '0' || code === 'Digit0' || code === 'Numpad0') {
          e.preventDefault();
          setZoom(100);
          setPan({ x: 0, y: 0 });
          return;
        }
        if (keyLower === 'g') {
          e.preventDefault();
          handleToggleClippingMask();
          return;
        }
        if (keyLower === 'i') {
          e.preventDefault();
          setIsImageSizeModalOpen(true);
          return;
        }
        if (keyLower === 'c') {
          e.preventDefault();
          setIsCanvasSizeModalOpen(true);
          return;
        }
        return;
      }

      // --- 3. Ctrl + Shift Shortcuts ---
      if (isCmd && isShift && !isAlt) {
        if (keyLower === 's') {
          // Ctrl + Shift + S: Save As... (Open Export Modal)
          e.preventDefault();
          setIsExportModalOpen(true);
          return;
        }
        if (keyLower === 'z') {
          // Ctrl + Shift + Z: Redo
          e.preventDefault();
          redo();
          return;
        }
        if (keyLower === 'c') {
          // Ctrl + Shift + C: Copy Merged
          e.preventDefault();
          handleCopy(true);
          return;
        }
        if (keyLower === 'v') {
          // Ctrl + Shift + V: Paste in Place
          e.preventDefault();
          handlePaste(true);
          return;
        }
        if (keyLower === 'n') {
          // Ctrl + Shift + N: New Layer
          e.preventDefault();
          handleAddLayer();
          return;
        }
        if (keyLower === 'j') {
          // Ctrl + Shift + J: Layer via Cut
          e.preventDefault();
          handleLayerViaCut();
          return;
        }
        if (key === ']' || key === '}' || code === 'BracketRight') {
          // Ctrl + Shift + ]: Bring to Front
          e.preventDefault();
          handleArrangeLayer('front');
          return;
        }
        if (key === '[' || key === '{' || code === 'BracketLeft') {
          // Ctrl + Shift + [: Send to Back
          e.preventDefault();
          handleArrangeLayer('back');
          return;
        }
        if (keyLower === 'e') {
          // Ctrl + Shift + E: Merge Visible
          e.preventDefault();
          handleMergeVisible();
          return;
        }
        if (keyLower === 'd') {
          // Ctrl + Shift + D: Reselect
          e.preventDefault();
          handleReselect();
          return;
        }
        if (keyLower === 'i') {
          // Ctrl + Shift + I: Inverse Selection
          e.preventDefault();
          handleInvertMarquee();
          return;
        }
        if (keyLower === 'u') {
          // Ctrl + Shift + U: Desaturate
          e.preventDefault();
          handleDesaturate();
          return;
        }
        if (keyLower === 'l') {
          // Ctrl + Shift + L: Auto Tone
          e.preventDefault();
          handleAutoTone();
          return;
        }
        if (key === ';' || key === ':' || code === 'Semicolon') {
          // Ctrl + Shift + ;: Toggle Snap to Guides
          e.preventDefault();
          setSnapEnabled((s) => !s);
          return;
        }
        return;
      }

      // --- 4. Ctrl / Cmd Shortcuts (without Shift or Alt) ---
      if (isCmd && !isShift && !isAlt) {
        if (keyLower === 'n') {
          // Ctrl + N: New Project Dialog / Reset
          e.preventDefault();
          handleNewProject();
          return;
        }
        if (keyLower === 'o') {
          // Ctrl + O: Open / Import Image Modal
          e.preventDefault();
          fileInputRef.current?.click();
          return;
        }
        if (keyLower === 's') {
          // Ctrl + S: Export / Save Modal
          e.preventDefault();
          handleSaveProject();
          return;
        }
        if (keyLower === 'p') {
          // Ctrl + P: Canvas Print
          e.preventDefault();
          handlePrint();
          return;
        }
        if (keyLower === 'z') {
          // Ctrl + Z: Undo
          e.preventDefault();
          undo();
          return;
        }
        if (keyLower === 'y') {
          // Ctrl + Y: Redo
          e.preventDefault();
          redo();
          return;
        }
        if (keyLower === 'x') {
          // Ctrl + X: Cut Selection
          e.preventDefault();
          handleCut();
          return;
        }
        if (keyLower === 'c') {
          // Ctrl + C: Copy Selection
          e.preventDefault();
          handleCopy(false);
          return;
        }
        if (keyLower === 'v') {
          // Ctrl + V: Paste
          e.preventDefault();
          handlePaste(false);
          return;
        }
        if (keyLower === 't') {
          // Ctrl + T: Free Transform Toggle
          e.preventDefault();
          handleToggleFreeTransform();
          return;
        }
        if (keyLower === 'j') {
          // Ctrl + J: Layer via Copy
          e.preventDefault();
          handleLayerViaCopy();
          return;
        }
        if (key === ']' || code === 'BracketRight') {
          // Ctrl + ]: Bring Forward
          e.preventDefault();
          handleArrangeLayer('forward');
          return;
        }
        if (key === '[' || code === 'BracketLeft') {
          // Ctrl + [: Send Backward
          e.preventDefault();
          handleArrangeLayer('backward');
          return;
        }
        if (keyLower === 'e') {
          // Ctrl + E: Merge Down
          e.preventDefault();
          handleMergeDown();
          return;
        }
        if (keyLower === 'a') {
          // Ctrl + A: Select All
          e.preventDefault();
          handleSelectAll();
          return;
        }
        if (keyLower === 'd') {
          // Ctrl + D: Deselect
          e.preventDefault();
          handleDeselect();
          return;
        }
        if (keyLower === 'l') {
          // Ctrl + L: Levels Modal
          e.preventDefault();
          handleOpenLevels();
          return;
        }
        if (keyLower === 'm') {
          // Ctrl + M: Curves Modal
          e.preventDefault();
          handleOpenCurves();
          return;
        }
        if (keyLower === 'u') {
          // Ctrl + U: Hue/Saturation Modal
          e.preventDefault();
          handleOpenHueSat();
          return;
        }
        if (keyLower === 'b') {
          // Ctrl + B: Color Balance Modal
          e.preventDefault();
          handleOpenColorBalance();
          return;
        }
        if (keyLower === 'i') {
          // Ctrl + I: Invert Colors
          e.preventDefault();
          handleInvertColors();
          return;
        }
        if (key === '=' || key === '+' || code === 'Equal' || code === 'NumpadAdd') {
          // Ctrl + + / Ctrl + =: Zoom In
          e.preventDefault();
          handleZoomIn();
          return;
        }
        if (key === '-' || key === '_' || code === 'Minus' || code === 'NumpadSubtract') {
          // Ctrl + -: Zoom Out
          e.preventDefault();
          handleZoomOut();
          return;
        }
        if (key === '0' || code === 'Digit0' || code === 'Numpad0') {
          // Ctrl + 0: Fit on Screen
          e.preventDefault();
          handleFitToScreen();
          return;
        }
        if (key === '1' || code === 'Digit1' || code === 'Numpad1') {
          // Ctrl + 1: Actual Pixels (100% Zoom)
          e.preventDefault();
          setZoom(100);
          setPan({ x: 0, y: 0 });
          return;
        }
        if (key === "'" || code === 'Quote') {
          // Ctrl + ': Toggle Pixel Grid
          e.preventDefault();
          setShowPixelGrid((g) => !g);
          return;
        }
        if (key === ';' || code === 'Semicolon') {
          // Ctrl + ;: Toggle Guides
          e.preventDefault();
          setShowGuides((g) => !g);
          return;
        }
        if (keyLower === 'r') {
          // Ctrl + R: Toggle Pixel Rulers
          e.preventDefault();
          setShowRulers((r) => !r);
          return;
        }
        return;
      }

      // --- 5. Non-Cmd Modifiers and Keys ---
      if (!isCmd && !isAlt) {
        // Brush Modifiers:
        // { / } (Shift + [ / Shift + ]): Decrease / Increase Brush Hardness by 25%
        if (key === '{' || (isShift && (key === '[' || code === 'BracketLeft'))) {
          e.preventDefault();
          setBrushHardness((h) => Math.max(0, h - 25));
          return;
        }
        if (key === '}' || (isShift && (key === ']' || code === 'BracketRight'))) {
          e.preventDefault();
          setBrushHardness((h) => Math.min(100, h + 25));
          return;
        }

        // [ / ]: Decrease / Increase Brush Size by 2px (or 5px when size > 20)
        if (!isShift && (key === '[' || code === 'BracketLeft')) {
          e.preventDefault();
          setBrushSize((s) => Math.max(1, s > 20 ? s - 5 : s - 2));
          return;
        }
        if (!isShift && (key === ']' || code === 'BracketRight')) {
          e.preventDefault();
          setBrushSize((s) => Math.min(250, s >= 20 ? s + 5 : s + 2));
          return;
        }

        // Toggle Lock Transparency (/)
        if (key === '/' || code === 'Slash') {
          e.preventDefault();
          handleToggleLockTransparency();
          return;
        }

        // Delete / Backspace: Fill Modal when selection exists, or clear layer
        if ((key === 'Backspace' || key === 'Delete') && marqueeSelection && marqueeSelection.width > 0 && marqueeSelection.height > 0) {
          e.preventDefault();
          setIsFillModalOpen(true);
          return;
        }
        if (!isShift && key === 'Delete') {
          e.preventDefault();
          handleClearActiveLayer();
          return;
        }

        // Tool switching & cycling (Direct or Shift + Key)
        // Sequential / Shift + Key tool toggling:
        if (keyLower === 'm') {
          e.preventDefault();
          setActiveTool((prev) => (prev === 'marquee-rect' ? 'marquee-ellipse' : 'marquee-rect'));
          return;
        }
        if (keyLower === 'l') {
          e.preventDefault();
          setActiveTool((prev) => (prev === 'lasso' ? 'polygonal_lasso' : 'lasso'));
          return;
        }
        if (keyLower === 'b') {
          e.preventDefault();
          setActiveTool('brush');
          return;
        }
        if (keyLower === 's') {
          e.preventDefault();
          setActiveTool('clone');
          return;
        }
        if (keyLower === 'e') {
          e.preventDefault();
          setActiveTool((prev) => (prev === 'eraser' ? 'magic_eraser' : 'eraser'));
          return;
        }
        if (keyLower === 'g') {
          e.preventDefault();
          setActiveTool((prev) => (prev === 'bucket' ? 'gradient' : 'bucket'));
          return;
        }
        if (keyLower === 'o') {
          e.preventDefault();
          setActiveTool((prev) => (prev === 'dodge' ? 'burn' : prev === 'burn' ? 'sponge' : 'dodge'));
          return;
        }
        if (keyLower === 'u') {
          e.preventDefault();
          setActiveTool((prev) => (prev === 'rectangle' ? 'circle' : prev === 'circle' ? 'line' : 'rectangle'));
          return;
        }

        // Direct single-key switches
        if (keyLower === 'v') {
          e.preventDefault();
          setActiveTool('select');
          return;
        }
        if (keyLower === 'c') {
          e.preventDefault();
          setActiveTool('crop');
          return;
        }
        if (keyLower === 'i') {
          e.preventDefault();
          setActiveTool('eyedropper');
          return;
        }
        if (keyLower === 'j') {
          e.preventDefault();
          setActiveTool('spot_healing');
          return;
        }
        if (keyLower === 't') {
          e.preventDefault();
          setActiveTool('text');
          return;
        }
        if (keyLower === 'h') {
          e.preventDefault();
          setActiveTool('hand');
          return;
        }
        if (keyLower === 'z') {
          e.preventDefault();
          setActiveTool('zoom');
          return;
        }
        if (keyLower === 'w') {
          e.preventDefault();
          setActiveTool('magic_wand');
          return;
        }
        if (keyLower === 'd') {
          e.preventDefault();
          handleResetDefaultColors();
          return;
        }
        if (keyLower === 'x') {
          e.preventDefault();
          handleSwapColors();
          return;
        }
        if (keyLower === 'q') {
          e.preventDefault();
          handleToggleQuickMask();
          return;
        }
        if (keyLower === 'f') {
          e.preventDefault();
          handleCycleScreenMode();
          return;
        }
      }
    };

    window.addEventListener('keydown', handleGlobalShortcuts);
    return () => window.removeEventListener('keydown', handleGlobalShortcuts);
  }, [
    handleInvertMarquee,
    handleResetDefaultColors,
    handleSwapColors,
    handleToggleClippingMask,
    handleMergeDown,
    handleMergeVisible,
    handleLayerViaCopy,
    handleLayerViaCut,
    handleArrangeLayer,
    handleToggleLockTransparency,
    handleCopy,
    handlePaste,
    handleCut,
    handleNewProject,
    handlePrint,
    handleToggleFreeTransform,
    handleDeselect,
    handleZoomIn,
    handleZoomOut,
    handleClearActiveLayer,
    handleSaveProject,
    handleAddLayer,
    handleOpenLevels,
    handleOpenCurves,
    handleOpenHueSat,
    handleOpenColorBalance,
    handleDesaturate,
    handleInvertColors,
    handleAutoTone,
    handleToggleQuickMask,
    handleCycleScreenMode,
    handleReselect,
    handleSelectAll,
    handleRevert,
    handleFitToScreen,
    marqueeSelection,
    canvasWidth,
    canvasHeight,
    screenMode,
    undo,
    redo
  ]);

  return (
    <div className="flex flex-col h-screen w-screen bg-[#1e1e1e] text-zinc-200 select-none overflow-hidden font-sans">
      {/* Studio Header Bar (Photoshop Native Menu Bar, Height 28px) */}
      {screenMode !== 'pure_canvas' && (
        <Header
          zoom={zoom}
          setZoom={setZoom}
          onFitToScreen={handleFitToScreen}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={undo}
          onRedo={redo}
          onClearCanvas={handleClearActiveLayer}
          onOpenImportModal={handleOpenImportModal}
          onOpenExportModal={() => setIsExportModalOpen(true)}
          onAddLayer={handleAddLayer}
          onDeleteLayer={handleDeleteLayer}
          onDuplicateLayer={handleDuplicateLayer}
          onLayerViaCopy={handleLayerViaCopy}
          onLayerViaCut={handleLayerViaCut}
          onArrangeLayer={handleArrangeLayer}
          onToggleClippingMask={handleToggleClippingMask}
          onMergeDown={handleMergeDown}
          onMergeVisible={handleMergeVisible}
          onFlattenImage={handleFlattenImage}
          onToggleLockTransparency={handleToggleLockTransparency}
          isTransparencyLocked={Boolean(layers.find((l) => l.id === activeLayerId)?.locks?.transparent)}
          onCopy={handleCopy}
          onCopyMerged={() => handleCopy(true)}
          onPaste={handlePaste}
          onPasteInPlace={() => handlePaste(true)}
          onCut={handleCut}
          onNewProject={handleNewProject}
          onPrint={handlePrint}
          onInvertColors={handleInvertColors}
          onAutoTone={handleAutoTone}
          onZoomIn={handleZoomIn}
          onZoomOut={handleZoomOut}
          onOpenFillModal={() => setIsFillModalOpen(true)}
          onOpenImageSize={() => setIsImageSizeModalOpen(true)}
          onOpenCanvasSize={() => setIsCanvasSizeModalOpen(true)}
          onSaveProject={handleSaveProject}
          layersCount={layers.length}
          showRulers={showRulers}
          onToggleRulers={() => setShowRulers((r) => !r)}
          showGuides={showGuides}
          onToggleGuides={() => setShowGuides((g) => !g)}
          onSelectAll={handleSelectAll}
          onDeselect={handleDeselect}
          onInvertMarquee={handleInvertMarquee}
          onFreeTransform={handleToggleFreeTransform}
          documentName="Untitled-1.psd"
          onOpenLevels={handleOpenLevels}
          onOpenCurves={handleOpenCurves}
          onOpenHueSat={handleOpenHueSat}
          onOpenColorBalance={handleOpenColorBalance}
          onDesaturate={handleDesaturate}
          onSaveForWeb={() => setIsSaveForWebOpen(true)}
          onRevert={handleRevert}
          onReselect={handleReselect}
          onOpenFeather={() => setIsFeatherModalOpen(true)}
          hasSelection={Boolean(marqueeSelection && marqueeSelection.width > 0 && marqueeSelection.height > 0)}
          hasCachedSelection={Boolean(lastSelectionRef.current)}
          screenMode={screenMode}
          onSetScreenMode={setScreenMode}
          showPixelGrid={showPixelGrid}
          onTogglePixelGrid={() => setShowPixelGrid((g) => !g)}
          snapEnabled={snapEnabled}
          onToggleSnap={() => setSnapEnabled((s) => !s)}
          lockGuides={lockGuides}
          onToggleLockGuides={() => setLockGuides((l) => !l)}
          onActualPixels={() => {
            setZoom(100);
            setPan({ x: 0, y: 0 });
          }}
        />
      )}

      {/* Contextual Tool Options Bar (Height 30px) */}
      {screenMode !== 'pure_canvas' && (
        <ToolOptionsBar
          activeTool={activeTool}
          setActiveTool={setActiveTool}
          brushColor={foregroundColor}
          setBrushColor={setForegroundColor}
          brushSize={brushSize}
          setBrushSize={setBrushSize}
          shapeFillEnabled={shapeFillEnabled}
          setShapeFillEnabled={setShapeFillEnabled}
          shapeFillColor={shapeFillColor}
          setShapeFillColor={setShapeFillColor}
          onFitToScreen={handleFitToScreen}
          marqueeSelection={marqueeSelection}
          onDeselectMarquee={() => {
            if (marqueeSelection) lastSelectionRef.current = marqueeSelection;
            setMarqueeSelection(null);
          }}
          onInvertMarquee={handleInvertMarquee}
          showRulers={showRulers}
          onToggleRulers={() => setShowRulers((r) => !r)}
          showGuides={showGuides}
          onToggleGuides={() => setShowGuides((g) => !g)}
          onCommitCrop={handleCommitCrop}
          onCancelCrop={() => setActiveTool('select')}
          autoSelectLayer={autoSelectLayer}
          setAutoSelectLayer={setAutoSelectLayer}
          showTransformControls={showTransformControls}
          setShowTransformControls={setShowTransformControls}
          brushHardness={brushHardness}
          setBrushHardness={setBrushHardness}
          brushOpacity={brushOpacity}
          setBrushOpacity={setBrushOpacity}
          brushFlow={brushFlow}
          setBrushFlow={setBrushFlow}
          cloneSampleMode={cloneSampleMode}
          setCloneSampleMode={setCloneSampleMode}
          wandTolerance={wandTolerance}
          setWandTolerance={setWandTolerance}
          wandContiguous={wandContiguous}
          setWandContiguous={setWandContiguous}
          fontFamily={fontFamily}
          setFontFamily={setFontFamily}
          fontSize={fontSize}
          setFontSize={setFontSize}
          fontStyle={fontStyle}
          setFontStyle={setFontStyle}
          textAlign={textAlign}
          setTextAlign={setTextAlign}
          gradientStyle={gradientStyle}
          setGradientStyle={setGradientStyle}
          gradientBlendMode={gradientBlendMode}
          setGradientBlendMode={setGradientBlendMode}
          gradientOpacity={gradientOpacity}
          setGradientOpacity={setGradientOpacity}
          gradientReverse={gradientReverse}
          setGradientReverse={setGradientReverse}
          foregroundColor={foregroundColor}
          backgroundColor={backgroundColor}
          dodgeBurnRange={dodgeBurnRange}
          setDodgeBurnRange={setDodgeBurnRange}
          dodgeBurnExposure={dodgeBurnExposure}
          setDodgeBurnExposure={setDodgeBurnExposure}
          spongeMode={spongeMode}
          setSpongeMode={setSpongeMode}
          spongeFlow={spongeFlow}
          setBrushFlow={setBrushFlow}
          polyPointsCount={polyPointsCount}
          onClosePolygonalLasso={() => closePolygonalLassoRef.current && closePolygonalLassoRef.current()}
          onCancelPolygonalLasso={() => cancelPolygonalLassoRef.current && cancelPolygonalLassoRef.current()}
          snapEnabled={snapEnabled}
          onToggleSnap={() => setSnapEnabled((s) => !s)}
          showPixelGrid={showPixelGrid}
          onTogglePixelGrid={() => setShowPixelGrid((g) => !g)}
          lockGuides={lockGuides}
          onToggleLockGuides={() => setLockGuides((l) => !l)}
        />
      )}

      {/* Main Studio Workspace */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Left Toolbar (Width 36px) with Dual Color Swatch */}
        {screenMode !== 'pure_canvas' && (
          <Toolbar
            activeTool={activeTool}
            setActiveTool={setActiveTool}
            foregroundColor={foregroundColor}
            backgroundColor={backgroundColor}
            onSwapColors={handleSwapColors}
            onResetDefaultColors={handleResetDefaultColors}
            onOpenColorPicker={(target) => setColorPickerTarget(target)}
            brushSize={brushSize}
            isQuickMaskMode={isQuickMaskMode}
            onToggleQuickMask={handleToggleQuickMask}
          />
        )}

        {/* Center Multi-Layer Canvas Viewport with 1:1 Photoshop Presentation */}
        <CanvasViewport
          activeTool={activeTool}
          setActiveTool={setActiveTool}
          brushColor={foregroundColor}
          setBrushColor={setForegroundColor}
          brushSize={brushSize}
          shapeFillEnabled={shapeFillEnabled}
          shapeFillColor={shapeFillColor}
          zoom={zoom}
          setZoom={setZoom}
          pan={pan}
          setPan={setPan}
          onFitToScreen={handleFitToScreen}
          filterString={filterString}
          layers={layers}
          setLayers={setLayers}
          activeLayerId={activeLayerId}
          setActiveLayerId={setActiveLayerId}
          layerCanvasesRef={layerCanvasesRef}
          pushSnapshot={pushSnapshot}
          initHistory={initHistory}
          onCommitCrop={handleCommitCrop}
          canvasWidth={canvasWidth}
          canvasHeight={canvasHeight}
          showRulers={showRulers}
          showGuides={showGuides}
          guides={guides}
          setGuides={setGuides}
          marqueeSelection={marqueeSelection}
          setMarqueeSelection={setMarqueeSelection}
          documentName="Untitled-1.psd"
          autoSelectLayer={autoSelectLayer}
          showTransformControls={showTransformControls}
          brushHardness={brushHardness}
          brushOpacity={brushOpacity}
          brushFlow={brushFlow}
          cloneSampleMode={cloneSampleMode}
          wandTolerance={wandTolerance}
          wandContiguous={wandContiguous}
          fontFamily={fontFamily}
          fontSize={fontSize}
          fontStyle={fontStyle}
          textAlign={textAlign}
          foregroundColor={foregroundColor}
          backgroundColor={backgroundColor}
          gradientStyle={gradientStyle}
          gradientBlendMode={gradientBlendMode}
          gradientOpacity={gradientOpacity}
          gradientReverse={gradientReverse}
          dodgeBurnRange={dodgeBurnRange}
          dodgeBurnExposure={dodgeBurnExposure}
          spongeMode={spongeMode}
          spongeFlow={spongeFlow}
          polyPointsCount={polyPointsCount}
          setPolyPointsCount={setPolyPointsCount}
          onClosePolygonalLassoRef={closePolygonalLassoRef}
          onCancelPolygonalLassoRef={cancelPolygonalLassoRef}
          isQuickMaskMode={isQuickMaskMode}
          quickMaskCanvasRef={quickMaskCanvasRef}
          showPixelGrid={showPixelGrid}
          snapEnabled={snapEnabled}
          lockGuides={lockGuides}
          onOpenImportModal={handleOpenImportModal}
          renderCompositeRef={renderCompositeRef}
        />

        {/* Pure Canvas Mode Escape Pill Banner */}
        {screenMode === 'pure_canvas' && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-50 bg-[#1e1e1e]/90 border border-zinc-700 text-zinc-300 text-xs px-3 py-1 rounded shadow-lg backdrop-blur flex items-center gap-2">
            <span>Pure Canvas Mode</span>
            <span className="text-zinc-500">|</span>
            <button
              onClick={() => setScreenMode('standard')}
              className="text-[#31a8ff] hover:underline cursor-pointer"
            >
              Exit (Esc / Tab / F)
            </button>
          </div>
        )}

        {/* Right Dock Panels (Width 280px) */}
        {screenMode !== 'pure_canvas' && (
          <RightSidebar
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            activeTool={activeTool}
            brushSize={brushSize}
            setBrushSize={setBrushSize}
            brushColor={foregroundColor}
            setBrushColor={setForegroundColor}
            shapeFillEnabled={shapeFillEnabled}
            setShapeFillEnabled={setShapeFillEnabled}
            shapeFillColor={shapeFillColor}
            setShapeFillColor={setShapeFillColor}
            adjustments={adjustments}
            setAdjustments={setAdjustments}
            onApplyAdjustments={handleApplyAdjustments}
            onResetAdjustments={handleResetAdjustments}
            onClearCanvas={handleClearActiveLayer}
            onFillCanvas={handleFillActiveLayer}
            layers={layers}
            activeLayerId={activeLayerId}
            onSelectLayer={setActiveLayerId}
            onAddLayer={handleAddLayer}
            onDeleteLayer={handleDeleteLayer}
            onDuplicateLayer={handleDuplicateLayer}
            onMoveLayerUp={handleMoveLayerUp}
            onMoveLayerDown={handleMoveLayerDown}
            onToggleVisibility={handleToggleVisibility}
            onChangeOpacity={handleChangeOpacity}
            onChangeBlendMode={handleChangeBlendMode}
            onChangeLayerName={handleChangeLayerName}
            onToggleClippingMask={handleToggleClippingMask}
            onMergeDown={handleMergeDown}
            onMergeVisible={handleMergeVisible}
            onToggleLockTransparency={handleToggleLockTransparency}
            onLayerViaCopy={handleLayerViaCopy}
            onLayerViaCut={handleLayerViaCut}
            onAddLayerMask={handleAddLayerMask}
            onSelectLayerMaskMode={handleSelectLayerMaskMode}
            onToggleMaskEnabled={handleToggleMaskEnabled}
            onDeleteLayerMask={handleDeleteLayerMask}
            onApplyLayerMask={handleApplyLayerMask}
            historyList={historyList}
            currentIndex={currentIndex}
            onJumpToIndex={jumpToIndex}
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={undo}
            onRedo={redo}
          />
        )}
      </div>

      {/* Photoshop Color Picker Modal */}
      <ColorPickerModal
        isOpen={colorPickerTarget !== null}
        onClose={() => setColorPickerTarget(null)}
        initialColor={colorPickerTarget === 'background' ? backgroundColor : foregroundColor}
        title={`Color Picker (${colorPickerTarget === 'background' ? 'Background Color' : 'Foreground Color'})`}
        onSelectColor={(chosenColor) => {
          if (colorPickerTarget === 'background') {
            setBackgroundColor(chosenColor);
          } else {
            setForegroundColor(chosenColor);
          }
        }}
      />

      {/* Local Image Import Modal */}
      <ImportImageModal
        isOpen={isImportModalOpen}
        imageMeta={pendingImageMeta}
        canvasWidth={canvasWidth}
        canvasHeight={canvasHeight}
        onInsertAsLayer={handleInsertAsLayer}
        onOpenAsProject={handleOpenAsProject}
        onInsertAsNewLayer={handleInsertAsLayer}
        onOpenAsNewProject={handleOpenAsProject}
        onCancel={() => {
          if (pendingImageMeta?.objectUrl) {
            URL.revokeObjectURL(pendingImageMeta.objectUrl);
          }
          setIsImportModalOpen(false);
          setPendingImageMeta(null);
        }}
      />

      {/* High-Resolution Multi-Format Export Modal */}
      <ExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        layers={layers}
        canvasWidth={canvasWidth}
        canvasHeight={canvasHeight}
        layerCanvasesRef={layerCanvasesRef}
        filterString={filterString}
      />

      {/* Phase 6A: Image Size Dialog (Alt+Ctrl+I) */}
      <ImageSizeModal
        isOpen={isImageSizeModalOpen}
        onClose={() => setIsImageSizeModalOpen(false)}
        currentWidth={canvasWidth}
        currentHeight={canvasHeight}
        onCommitImageSize={handleCommitImageSize}
      />

      {/* Phase 6A: Canvas Size Dialog (Alt+Ctrl+C) */}
      <CanvasSizeModal
        isOpen={isCanvasSizeModalOpen}
        onClose={() => setIsCanvasSizeModalOpen(false)}
        currentWidth={canvasWidth}
        currentHeight={canvasHeight}
        foregroundColor={foregroundColor}
        backgroundColor={backgroundColor}
        onCommitCanvasSize={handleCommitCanvasSize}
      />

      {/* Phase 6A: Fill Dialog (Shift+F5) */}
      <FillModal
        isOpen={isFillModalOpen}
        onClose={() => setIsFillModalOpen(false)}
        foregroundColor={foregroundColor}
        backgroundColor={backgroundColor}
        isTransparencyLocked={Boolean(layers.find((l) => l.id === activeLayerId)?.locks?.transparent)}
        hasSelection={Boolean(marqueeSelection && marqueeSelection.width > 0 && marqueeSelection.height > 0)}
        onCommitFill={handleCommitFill}
      />

      {/* Phase 6B: Levels Dialog (Ctrl+L) */}
      <LevelsModal
        isOpen={isLevelsModalOpen}
        histogram={levelsHistogram}
        onClose={handleCancelLevels}
        onApply={handleApplyLevels}
        onPreview={handlePreviewLevels}
      />

      {/* Phase 6B: Curves Dialog (Ctrl+M) */}
      <CurvesModal
        isOpen={isCurvesModalOpen}
        onClose={handleCancelCurves}
        onApply={handleApplyCurves}
        onPreview={handlePreviewCurves}
      />

      {/* Phase 6B: Hue / Saturation Dialog (Ctrl+U) */}
      <HueSaturationModal
        isOpen={isHueSatModalOpen}
        onClose={handleCancelHueSat}
        onApply={handleApplyHueSat}
        onPreview={handlePreviewHueSat}
      />

      {/* Phase 6B: Color Balance Dialog (Ctrl+B) */}
      <ColorBalanceModal
        isOpen={isColorBalanceModalOpen}
        onClose={handleCancelColorBalance}
        onApply={handleApplyColorBalance}
        onPreview={handlePreviewColorBalance}
      />

      {/* Phase 6C: Save for Web Modal (Alt+Shift+Ctrl+S) */}
      <SaveForWebModal
        isOpen={isSaveForWebOpen}
        onClose={() => setIsSaveForWebOpen(false)}
        layerCanvasesRef={layerCanvasesRef}
        layers={layers}
        canvasWidth={canvasWidth}
        canvasHeight={canvasHeight}
        documentName="Untitled-1"
      />

      {/* Phase 6C: Feather Selection Modal (Shift+F6) */}
      <FeatherModal
        isOpen={isFeatherModalOpen}
        onClose={() => setIsFeatherModalOpen(false)}
        onApply={handleCommitFeather}
        initialRadius={5}
      />
    </div>
  );
}