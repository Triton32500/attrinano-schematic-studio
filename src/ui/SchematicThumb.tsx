import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "../theme/ThemeContext";
import { renderSchematicToDataURL } from "../render/draw";
import type { CompType, Schematic } from "../model/types";

/**
 * Live schematic thumbnail. Renders the schematic off-screen through the same
 * canvas renderer as the editor, so cards always reflect real geometry.
 */
export const SchematicThumb: React.FC<{
  schematic: Schematic;
  height?: number;
  margin?: number;
  alt?: string;
  className?: string;
}> = ({ schematic, height = 150, margin = 16, alt = "", className }) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const { palette } = useTheme();
  const [width, setWidth] = useState(0);
  const [src, setSrc] = useState("");

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setWidth(Math.round(el.getBoundingClientRect().width));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (width < 12 || height < 12) return;
    let cancelled = false;
    const raf = requestAnimationFrame(() => {
      if (cancelled) return;
      try {
        setSrc(renderSchematicToDataURL(schematic, palette, width, height, margin));
      } catch {
        setSrc("");
      }
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [schematic, palette, width, height, margin]);

  return (
    <div ref={wrapRef} className={`thumb${className ? ` ${className}` : ""}`} style={{ height }}>
      {src ? <img src={src} alt={alt} width={width} height={height} draggable={false} /> : null}
    </div>
  );
};

const glyphCache = new Map<string, string>();

/** Small symbol tile for the component library, rendered through the schematic renderer. */
export const ComponentGlyph: React.FC<{ type: CompType; width?: number; height?: number }> = ({
  type,
  width = 74,
  height = 44,
}) => {
  const { palette } = useTheme();
  const src = useMemo(() => {
    const key = `${type}|${palette.canvasBg}|${palette.deviceStroke}|${palette.deviceFill}|${palette.wire}|${palette.pin}|${width}x${height}`;
    const cached = glyphCache.get(key);
    if (cached) return cached;
    const schematic: Schematic = {
      components: [{ id: "glyph", type, x: 0, y: 0, rotation: 0, value: "", name: "" }],
      wires: [],
      texts: [],
    };
    let url = "";
    try {
      url = renderSchematicToDataURL(schematic, palette, width, height, 2);
    } catch {
      url = "";
    }
    glyphCache.set(key, url);
    return url;
  }, [type, palette, width, height]);

  return src ? (
    <img className="glyph" src={src} alt="" width={width} height={height} draggable={false} />
  ) : (
    <span className="glyph-fallback">{type}</span>
  );
};
