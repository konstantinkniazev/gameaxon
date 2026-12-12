"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { Scene, type SceneEvents, type SceneOptions } from "@/client/engine/scene";

export type SceneHandle = { scene: () => Scene | null };

type Props = {
  events?: SceneEvents;
  options: SceneOptions;
  onReady?: (scene: Scene) => void;
};

/** Owns the canvas and the Scene lifetime. Events are read through a ref so they can change freely. */
export const SceneView = forwardRef<SceneHandle, Props>(function SceneView({ events, options, onReady }, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<Scene | null>(null);
  const eventsRef = useRef<SceneEvents | undefined>(events);
  eventsRef.current = events;
  const readyRef = useRef(onReady);
  readyRef.current = onReady;

  useImperativeHandle(ref, () => ({ scene: () => sceneRef.current }), []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const scene = new Scene(
      canvas,
      {
        onMineClick: (id) => eventsRef.current?.onMineClick?.(id),
        onTileClick: (x, y) => eventsRef.current?.onTileClick?.(x, y),
        onHover: (h) => eventsRef.current?.onHover?.(h),
      },
      options,
    );
    sceneRef.current = scene;
    // Dev-only handle for visual checks (stripped from production builds).
    if (process.env.NODE_ENV !== "production") (window as unknown as { __scene?: Scene }).__scene = scene;
    readyRef.current?.(scene);
    return () => {
      scene.destroy();
      sceneRef.current = null;
    };
    // The scene is created once per mount; options are pushed below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    sceneRef.current?.setOptions(options);
  }, [options]);

  return <canvas ref={canvasRef} className="scene-canvas" aria-label="Игровой мир" />;
});
